import fs from 'node:fs';
import path from 'node:path';
import { validatePosts, validateActivityLog } from '../../../scripts/check.mjs';
import { syncV1ToRepository, nowVietnamIso } from '../services/v1SyncService.js';

export class JobRunner {
  constructor({ workspaceRoot, sandboxesRoot, repository, providers, dispatcher, logService }) {
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.sandboxesRoot = path.resolve(sandboxesRoot);
    this.repository = repository;
    this.providers = providers;
    this.dispatcher = dispatcher;
    this.logService = logService;
  }

  async runJob(jobId) {
    const state = await this.repository.getState();
    const jobIdx = (state.jobs ?? []).findIndex((j) => j.job_id === jobId);
    if (jobIdx < 0) return null;

    const job = { ...state.jobs[jobIdx] };
    const provider = this.providers.get(job.provider_id);
    if (!provider) {
      return await this.updateJob(jobId, {
        status: 'failed',
        error_code: 'UNKNOWN_PROVIDER',
        error: `Không tìm thấy AI Provider "${job.provider_id}"`,
        finished_at: nowVietnamIso()
      });
    }

    const { briefMarkdown, promptText } = this.dispatcher.buildPromptWithMemory({ job, state });
    await this.updateJob(jobId, {
      status: 'running',
      started_at: nowVietnamIso(),
      error: null,
      error_code: null,
      brief_markdown: briefMarkdown,
      prompt_text: promptText
    });
    await this.logService?.appendJobLog(jobId, {
      level: 'info',
      message: `Bắt đầu thực thi qua provider "${provider.name}"`
    });

    if (provider.mode === 'manual') {
      let res;
      try {
        res = await provider.executeJob({
          job,
          prompt: promptText,
          onLog: (entry) => void this.logService?.appendJobLog(jobId, entry)
        });
      } catch (error) {
        await this.syncTaskStatusFromJob(job.task_id, 'failed');
        return await this.updateJob(jobId, {
          status: 'failed',
          error_code: 'PROVIDER_ERROR',
          error: error.message || 'Provider gặp lỗi không xác định.',
          finished_at: nowVietnamIso()
        });
      }
      if (await this.wasCancelled(jobId)) return await this.updateJob(jobId, { status: 'cancelled', finished_at: nowVietnamIso() });
      await this.syncTaskStatusFromJob(job.task_id, res.next_status);
      return await this.updateJob(jobId, {
        status: res.next_status,
        message: res.message
      });
    }

    // CLI / Automated sandboxed execution
    const sandboxDir = this.dispatcher.prepareSandboxWorkspace(job, briefMarkdown);
    let result;
    try {
      result = await provider.executeJob({
        job,
        prompt: promptText,
        sandboxDir,
        sandboxesRoot: this.sandboxesRoot,
        onLog: (entry) => void this.logService?.appendJobLog(jobId, entry)
      });
    } catch (error) {
      await this.syncTaskStatusFromJob(job.task_id, 'failed');
      return await this.updateJob(jobId, {
        status: 'failed',
        error_code: 'PROVIDER_ERROR',
        error: error.message || 'Provider gặp lỗi không xác định.',
        finished_at: nowVietnamIso()
      });
    }

    if (await this.wasCancelled(jobId)) return await this.updateJob(jobId, { status: 'cancelled', finished_at: nowVietnamIso() });

    if (!result.ok) {
      await this.syncTaskStatusFromJob(job.task_id, result.next_status);
      return await this.updateJob(jobId, {
        status: result.next_status,
        error_code: result.error_code ?? null,
        error: result.message,
        finished_at: nowVietnamIso()
      });
    }

    // Validate output strictly inside sandbox BEFORE importing into main workspace!
    const sandboxRunDir = path.join(sandboxDir, 'output', job.run_id);
    const sandboxPostsPath = path.join(sandboxRunDir, 'posts.json');
    const sandboxActivityPath = path.join(sandboxRunDir, 'activity.jsonl');

    if (!fs.existsSync(sandboxPostsPath)) {
      const msg = `Provider chạy xong nhưng chưa tạo output/${job.run_id}/posts.json.`;
      await this.logService?.appendJobLog(jobId, { level: 'error', message: msg });
      await this.syncTaskStatusFromJob(job.task_id, 'failed');
      return await this.updateJob(jobId, {
        status: 'failed',
        error_code: 'MISSING_OUTPUT',
        error: msg,
        finished_at: nowVietnamIso()
      });
    }

    const validationErrors = [];
    try {
      const postsRes = validatePosts(sandboxPostsPath, {
        rootDir: sandboxDir,
        fanpagesDir: path.join(sandboxDir, 'knowledge', 'fanpages'),
        topicsPath: path.join(sandboxDir, 'knowledge', 'topics.json'),
        outputDir: path.join(this.workspaceRoot, 'output'),
        sourcesPath: path.join(sandboxRunDir, 'sources.json')
      });
      if (!postsRes.ok) validationErrors.push(...postsRes.errors);
    } catch (err) {
      validationErrors.push(err.message);
    }

    const sandboxReviewPath = path.join(sandboxRunDir, 'review.md');
    if (!fs.existsSync(sandboxReviewPath)) validationErrors.push('Missing required review.md; independent review must be recorded before synchronization.');
    if (!fs.existsSync(sandboxActivityPath)) {
      validationErrors.push('Missing required activity.jsonl; actual pipeline activity must be logged before synchronization.');
    } else {
      const actRes = validateActivityLog(sandboxActivityPath);
      if (!actRes.ok) validationErrors.push(...actRes.errors);
    }

    if (validationErrors.length > 0) {
      const msg = `Đầu ra chưa đạt validator V1: ${validationErrors.join('; ')}`;
      await this.logService?.appendJobLog(jobId, { level: 'error', message: msg });
      await this.syncTaskStatusFromJob(job.task_id, 'partially_completed');
      return await this.updateJob(jobId, {
        status: 'partially_completed',
        error_code: 'VALIDATOR_FAILED',
        error: msg,
        finished_at: nowVietnamIso()
      });
    }

    if (await this.wasCancelled(jobId)) return await this.updateJob(jobId, { status: 'cancelled', finished_at: nowVietnamIso() });

    // Copy validated run directory to main workspace output/<run-id>/
    const targetRunDir = path.join(this.workspaceRoot, 'output', job.run_id);
    if (fs.existsSync(targetRunDir)) {
      const msg = `output/${job.run_id} đã tồn tại; giữ nguyên dữ liệu cũ và không ghi đè kết quả.`;
      await this.logService?.appendJobLog(jobId, { level: 'error', message: msg });
      await this.syncTaskStatusFromJob(job.task_id, 'partially_completed');
      return await this.updateJob(jobId, {
        status: 'partially_completed',
        error_code: 'RUN_ID_COLLISION',
        error: msg,
        finished_at: nowVietnamIso()
      });
    }
    fs.mkdirSync(path.dirname(targetRunDir), { recursive: true });
    fs.cpSync(sandboxRunDir, targetRunDir, { recursive: true });

    const syncReport = await syncV1ToRepository({
      workspaceRoot: this.workspaceRoot,
      repository: this.repository
    });

    await this.logService?.appendJobLog(jobId, {
      level: 'info',
      message: `Hoàn tất xác thực và đồng bộ ${syncReport.posts_added} bài mới vào V2.`
    });

    return await this.updateJob(jobId, {
      status: 'completed',
      finished_at: nowVietnamIso(),
      error: null,
      error_code: null,
      sync_report: {
        posts_added: syncReport.posts_added,
        imported_runs: syncReport.imported_runs
      }
    });
  }

  async updateJob(jobId, patch) {
    let updated = null;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((job) => job.job_id === jobId);
      if (idx < 0) return;
      state.jobs[idx] = { ...state.jobs[idx], ...patch };
      updated = state.jobs[idx];
    });
    if (updated) this.logService?.emitUpdate('job_updated', updated);
    return updated;
  }

  async syncTaskStatusFromJob(taskId, jobStatus) {
    if (!taskId) return;
    await this.repository.updateState((state) => {
      const idx = (state.tasks ?? []).findIndex((task) => task.task_id === taskId);
      if (idx < 0) return;
      const mapped = jobStatus === 'completed' ? 'completed' : jobStatus === 'partially_completed' ? 'partially_completed' : state.tasks[idx].status;
      state.tasks[idx] = { ...state.tasks[idx], status: mapped, latest_job_status: jobStatus };
    });
  }

  async wasCancelled(jobId) {
    const state = await this.repository.getState();
    return (state.jobs ?? []).some((job) => job.job_id === jobId && job.status === 'cancelled');
  }
}
