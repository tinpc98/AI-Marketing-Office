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
      const res = await provider.executeJob({
        job,
        prompt: promptText,
        onLog: (entry) => void this.logService?.appendJobLog(jobId, entry)
      });
      await this.syncTaskStatusFromJob(job.task_id, res.next_status);
      return await this.updateJob(jobId, {
        status: res.next_status,
        message: res.message
      });
    }

    // CLI / Automated sandboxed execution
    const sandboxDir = this.dispatcher.prepareSandboxWorkspace(job, briefMarkdown);
    const result = await provider.executeJob({
      job,
      prompt: promptText,
      sandboxDir,
      sandboxesRoot: this.sandboxesRoot,
      onLog: (entry) => void this.logService?.appendJobLog(jobId, entry)
    });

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

    if (fs.existsSync(sandboxActivityPath)) {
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

    // Copy validated run directory to main workspace output/<run-id>/
    const targetRunDir = path.join(this.workspaceRoot, 'output', job.run_id);
    fs.mkdirSync(targetRunDir, { recursive: true });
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
    const state = await this.repository.getState();
    const jobs = [...(state.jobs ?? [])];
    const idx = jobs.findIndex((j) => j.job_id === jobId);
    if (idx < 0) return null;
    jobs[idx] = { ...jobs[idx], ...patch };
    await this.repository.saveState({ ...state, jobs });
    this.logService?.emitUpdate('job_updated', jobs[idx]);
    return jobs[idx];
  }

  async syncTaskStatusFromJob(taskId, jobStatus) {
    if (!taskId) return;
    const state = await this.repository.getState();
    const tasks = [...(state.tasks ?? [])];
    const idx = tasks.findIndex((t) => t.task_id === taskId);
    if (idx < 0) return;
    const mapped = jobStatus === 'completed' ? 'completed' : tasks[idx].status;
    tasks[idx] = { ...tasks[idx], status: mapped, latest_job_status: jobStatus };
    await this.repository.saveState({ ...state, tasks });
  }
}
