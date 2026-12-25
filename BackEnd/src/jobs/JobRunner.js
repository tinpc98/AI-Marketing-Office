import fs from 'node:fs';
import path from 'node:path';
import { validatePosts, validateActivityLog } from '../../../scripts/check.mjs';
import { appendActivityEvent } from '../../../scripts/log-activity.mjs';
import { syncV1ToRepository, nowVietnamIso } from '../services/v1SyncService.js';
import { createAgentExecutionPlan, buildAgentStepPrompt, reviewNeedsRevision, extractRevisionRequest } from '../agents/AgentExecutionPlan.js';
import { renderPosterSvg } from '../design/posterTemplateEngine.js';
import { renderSvgToPngBuffer } from '../design/posterPngRenderer.js';

export class JobRunner {
  constructor({ workspaceRoot, sandboxesRoot, repository, providers, dispatcher, logService }) {
    this.workspaceRoot = path.resolve(workspaceRoot);
    this.sandboxesRoot = path.resolve(sandboxesRoot);
    this.repository = repository;
    this.providers = providers;
    this.dispatcher = dispatcher;
    this.logService = logService;
    this.activeAgentJobs = new Set();
    this.pauseRequests = new Set();
    this.pauseWaiters = new Map();
  }

  requestPause(jobId) {
    if (!this.activeAgentJobs.has(jobId)) return false;
    this.pauseRequests.add(jobId);
    return true;
  }

  resumePaused(jobId) {
    this.pauseRequests.delete(jobId);
    const wake = this.pauseWaiters.get(jobId);
    if (wake) {
      this.pauseWaiters.delete(jobId);
      wake();
    }
  }

  cancelPaused(jobId) {
    const wake = this.pauseWaiters.get(jobId);
    if (wake) {
      this.pauseWaiters.delete(jobId);
      wake();
    }
    this.pauseRequests.delete(jobId);
  }

  async waitWhilePaused(jobId) {
    if (!this.pauseRequests.has(jobId)) return true;
    const resumePromise = new Promise((resolve) => this.pauseWaiters.set(jobId, resolve));
    let pauseApplied = false;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((item) => item.job_id === jobId);
      if (idx < 0 || state.jobs[idx].status !== 'running' || !this.pauseRequests.has(jobId)) return;
      state.jobs[idx] = { ...state.jobs[idx], status: 'paused', pause_requested: false, paused_at: nowVietnamIso() };
      pauseApplied = true;
    });
    if (!pauseApplied) {
      this.pauseWaiters.delete(jobId);
      const latest = await this.repository.getState();
      return !(latest.jobs ?? []).some((item) => item.job_id === jobId && item.status === 'cancelled');
    }
    this.logService?.emitUpdate('job_updated', { job_id: jobId, status: 'paused', pause_requested: false });
    await this.logService?.appendJobLog(jobId, { level: 'warn', message: 'Đã tạm dừng an toàn sau khi bước Agent hiện tại kết thúc.' });
    await resumePromise;
    const state = await this.repository.getState();
    const job = (state.jobs ?? []).find((item) => item.job_id === jobId);
    if (!job || job.status === 'cancelled') return false;
    this.pauseRequests.delete(jobId);
    await this.updateJob(jobId, { status: 'running', resumed_at: nowVietnamIso() });
    await this.logService?.appendJobLog(jobId, { level: 'info', message: 'Nhiệm vụ tiếp tục theo yêu cầu người dùng.' });
    return true;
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
      revision_request: null,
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
      result = provider.mode === 'cli'
        ? await this.executeAgentPipeline({ job, promptText, provider, sandboxDir })
        : await provider.executeJob({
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

  async executeAgentPipeline(context) {
    this.activeAgentJobs.add(context.job.job_id);
    try {
      return await this.runAgentPipeline(context);
    } finally {
      this.activeAgentJobs.delete(context.job.job_id);
      this.pauseRequests.delete(context.job.job_id);
      this.pauseWaiters.delete(context.job.job_id);
    }
  }

  async runAgentPipeline({ job, promptText, provider, sandboxDir }) {
    const health = await provider.checkHealth();
    if (!health.ready) {
      return {
        ok: false,
        next_status: 'failed',
        error_code: health.auth_method === 'unauthenticated' ? 'CODEX_NOT_AUTHENTICATED' : 'CODEX_NOT_READY',
        message: health.guidance || 'Codex CLI chưa sẵn sàng.'
      };
    }

    const runDir = path.join(sandboxDir, 'output', job.run_id);
    const agentDir = path.join(runDir, 'agents');
    fs.mkdirSync(agentDir, { recursive: true });
    let recordedSteps = [];
    let ordinal = 0;

    const writeStepRecord = async (step, status, details = {}) => {
      const now = nowVietnamIso();
      let entry = {
        step_id: `${step.agent_id}-${++ordinal}`,
        agent_id: step.agent_id,
        staff: step.staff,
        role: step.role,
        status,
        execution_mode: 'codex_cli_role_step',
        started_at: details.started_at ?? now,
        finished_at: ['completed', 'failed', 'skipped'].includes(status) ? now : null,
        input_files: details.input_files ?? [],
        output_files: details.output_files ?? [],
        summary: details.summary ?? null,
        error_code: details.error_code ?? null
      };
      recordedSteps = [...recordedSteps, entry];
      await this.updateJob(job.job_id, { agent_steps: recordedSteps });
      if (['running', 'completed', 'failed', 'skipped'].includes(status)) {
        appendActivityEvent(runDir, {
          run_id: job.run_id,
          task_id: job.task_id,
          staff: step.staff,
          role: step.role,
          execution_mode: 'codex_cli_role_step',
          summary: details.summary || `${step.staff}: ${status}`,
          status,
          outputs: details.output_files ?? [],
          error: details.error_code ? String(details.error_code) : null
        });
      }
      this.logService?.emitUpdate('job_updated', { job_id: job.job_id, agent_steps: recordedSteps });
      return entry;
    };

    const performStep = async (step, { isRevision = false, revisionRequest = '' } = {}) => {
      const inputFiles = (step.input_files ?? []).filter((file) => fs.existsSync(path.join(runDir, file)));
      if (step.skipped) {
        await writeStepRecord(step, 'skipped', {
          input_files: inputFiles,
          summary: step.skip_reason,
          output_files: []
        });
        return { ok: true, skipped: true };
      }

      const startedAt = nowVietnamIso();
      await writeStepRecord(step, 'running', {
        started_at: startedAt,
        input_files: inputFiles,
        summary: isRevision ? 'Đang chỉnh sửa theo yêu cầu của An.' : `${step.staff} đang làm bước được phân công.`
      });
      await this.logService?.appendJobLog(job.job_id, {
        level: 'info',
        message: `${step.staff} bắt đầu bước thực thi thật qua Codex CLI.`
      });

      const prompt = buildAgentStepPrompt({ job, originalPrompt: promptText, step, isRevision, revisionRequest });
      const result = await provider.executeJob({
        job,
        prompt,
        sandboxDir,
        sandboxesRoot: this.sandboxesRoot,
        preflightHealth: health,
        onLog: (entry) => void this.logService?.appendJobLog(job.job_id, entry)
      });
      if (!result.ok) {
        await writeStepRecord(step, 'failed', {
          started_at: startedAt,
          input_files: inputFiles,
          output_files: [],
          error_code: result.error_code,
          summary: result.message || 'Provider không hoàn thành bước.'
        });
        return result;
      }

      const expected = (step.required_output_files ?? step.output_files ?? []).filter((file) => !file.endsWith('/') && file !== 'poster-specs.json');
      const missing = expected.filter((file) => !fs.existsSync(path.join(runDir, file)));
      const videoRequested = (job.formats ?? []).some((format) => ['video', 'video_script'].includes(format))
        || Boolean(String(job.video_requirement ?? '').trim());
      const videoScriptsDir = path.join(runDir, 'video-scripts');
      const hasVideoScript = fs.existsSync(videoScriptsDir)
        && fs.readdirSync(videoScriptsDir).some((name) => name.toLowerCase().endsWith('.md') && fs.statSync(path.join(videoScriptsDir, name)).isFile());
      if (step.agent_id === 'vy' && videoRequested && !hasVideoScript) missing.push('video-scripts/*.md');
      if (missing.length) {
        const failure = {
          ok: false,
          next_status: 'partially_completed',
          error_code: 'AGENT_OUTPUT_MISSING',
          message: `${step.staff} hoàn tất lệnh nhưng thiếu đầu ra bắt buộc: ${missing.join(', ')}.`
        };
        await writeStepRecord(step, 'failed', {
          started_at: startedAt,
          input_files: inputFiles,
          output_files: (step.output_files ?? []).filter((file) => fs.existsSync(path.join(runDir, file))),
          error_code: failure.error_code,
          summary: failure.message
        });
        return failure;
      }

      if (step.agent_id === 'huy' && !isRevision) {
        try {
          const generated = await this.renderTemplatePosters(runDir, job);
          step.output_files = [...step.output_files, ...generated];
        } catch (error) {
          const failure = {
            ok: false,
            next_status: 'partially_completed',
            error_code: 'POSTER_TEMPLATE_RENDER_FAILED',
            message: error.message || 'Không render được poster từ Poster Template Studio.'
          };
          await writeStepRecord(step, 'failed', {
            started_at: startedAt,
            input_files: inputFiles,
            output_files: ['agents/huy.md', 'poster-specs.json'],
            error_code: failure.error_code,
            summary: failure.message
          });
          return failure;
        }
      }

      await writeStepRecord(step, 'completed', {
        started_at: startedAt,
        input_files: inputFiles,
        output_files: (step.output_files ?? []).filter((file) => fs.existsSync(path.join(runDir, file))),
        summary: isRevision ? 'Mai đã cập nhật nội dung theo yêu cầu của An.' : `${step.staff} đã tạo đầu ra được chuyển cho bước tiếp theo.`
      });
      await this.logService?.appendJobLog(job.job_id, {
        level: 'info',
        message: `${step.staff} hoàn tất; đầu ra: ${(step.output_files ?? []).join(', ')}.`
      });
      return { ok: true, skipped: false };
    };

    const plan = createAgentExecutionPlan(job).map((step) => ({
      ...step,
      input_files: step.agent_id === 'minh' ? ['brief.md']
        : step.agent_id === 'nam' ? ['agents/minh.md', 'brief.md']
          : step.agent_id === 'linh' ? ['agents/minh.md', 'research.md']
            : step.agent_id === 'mai' ? ['agents/minh.md', 'research.md', 'calendar.md']
              : step.agent_id === 'huy' ? ['posts.draft.json', 'calendar.md']
                : step.agent_id === 'vy' ? ['posts.draft.json', 'agents/huy.md']
                  : ['agents/', 'research.md', 'calendar.md', 'posts.draft.json', 'assets/', 'video-scripts/']
    }));

    for (const step of plan.filter((item) => item.agent_id !== 'an')) {
      const result = await performStep(step);
      if (!result.ok) return result;
      if (!await this.waitWhilePaused(job.job_id)) {
        return { ok: false, next_status: 'cancelled', error_code: 'CANCELLED', message: 'Nhiệm vụ đã bị hủy khi đang tạm dừng.' };
      }
    }

    const reviewer = plan.find((step) => step.agent_id === 'an');
    const firstReview = await performStep({
      ...reviewer,
      output_files: ['agents/an.md', 'review.md', 'posts.json'],
      required_output_files: ['agents/an.md', 'review.md']
    });
    if (!firstReview.ok) return firstReview;
    if (!await this.waitWhilePaused(job.job_id)) {
      return { ok: false, next_status: 'cancelled', error_code: 'CANCELLED', message: 'Nhiệm vụ đã bị hủy khi đang tạm dừng.' };
    }
    const reviewPath = path.join(runDir, 'review.md');
    const firstReviewText = fs.readFileSync(reviewPath, 'utf8');
    if (reviewNeedsRevision(firstReviewText)) {
      const revisionRequest = extractRevisionRequest(firstReviewText);
      await this.updateJob(job.job_id, { revision_request: revisionRequest });
      const writer = plan.find((step) => step.agent_id === 'mai');
      const revision = await performStep({
        ...writer,
        output_files: ['agents/mai.md', 'posts.draft.json']
      }, { isRevision: true, revisionRequest });
      if (!revision.ok) return revision;
      if (!await this.waitWhilePaused(job.job_id)) {
        return { ok: false, next_status: 'cancelled', error_code: 'CANCELLED', message: 'Nhiệm vụ đã bị hủy khi đang tạm dừng.' };
      }
      const secondReview = await performStep({
        ...reviewer,
        output_files: ['agents/an.md', 'review.md', 'posts.json']
      }, { isRevision: true, revisionRequest: 'Đọc review.md, posts.draft.json và mọi tài sản; kiểm tra lại bản Mai vừa sửa. Chốt lại review.md và posts.json theo cùng quy tắc.' });
      if (!secondReview.ok) return secondReview;
      const finalReviewText = fs.readFileSync(reviewPath, 'utf8');
      if (reviewNeedsRevision(finalReviewText)) {
        await this.updateJob(job.job_id, { revision_request: extractRevisionRequest(finalReviewText) });
        return {
          ok: false,
          next_status: 'partially_completed',
          error_code: 'AGENT_REVIEW_LIMIT_REACHED',
          message: 'An vẫn yêu cầu sửa sau một vòng chỉnh sửa. Nội dung được giữ lại để người dùng xem xét.'
        };
      }
      if (!await this.waitWhilePaused(job.job_id)) {
        return { ok: false, next_status: 'cancelled', error_code: 'CANCELLED', message: 'Nhiệm vụ đã bị hủy khi đang tạm dừng.' };
      }
    } else if (!fs.existsSync(path.join(runDir, 'posts.json'))) {
      return {
        ok: false,
        next_status: 'partially_completed',
        error_code: 'REVIEW_OUTPUT_MISSING',
        message: 'An chưa tạo posts.json sau khi kết luận review. Nội dung được giữ trong sandbox để xem xét.'
      };
    }

    const reportPath = path.join(runDir, 'report.md');
    if (!fs.existsSync(reportPath)) {
      const active = recordedSteps.filter((step) => step.status === 'completed').map((step) => `- ${step.staff}: ${step.output_files.join(', ')}`);
      const skipped = recordedSteps.filter((step) => step.status === 'skipped').map((step) => `- ${step.staff}: ${step.summary}`);
      fs.writeFileSync(reportPath, [
        `# Báo cáo thực thi ${job.task_id}`,
        '',
        '## Các vai trò đã chạy',
        ...(active.length ? active : ['- Chưa có vai trò hoàn tất.']),
        '',
        '## Các vai trò bỏ qua',
        ...(skipped.length ? skipped : ['- Không có.']),
        '',
        '## Trạng thái xuất bản',
        '- Nội dung chỉ chờ duyệt trong Kho Content; Backend không gửi bài lên Facebook.'
      ].join('\n'), 'utf8');
    }

    return {
      ok: true,
      next_status: 'validating',
      message: 'Các bước Agent đã hoàn tất; đang kiểm tra đầu ra bằng validator V1.'
    };
  }

  async renderTemplatePosters(runDir, job) {
    const specsPath = path.join(runDir, 'poster-specs.json');
    const postsPath = path.join(runDir, 'posts.draft.json');
    if (!fs.existsSync(specsPath) || !fs.existsSync(postsPath)) {
      throw new Error('Huy chưa tạo đủ poster-specs.json và posts.draft.json.');
    }
    const specs = JSON.parse(fs.readFileSync(specsPath, 'utf8'));
    const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
    if (!Array.isArray(specs) || !Array.isArray(posts)) throw new Error('Dữ liệu poster hoặc bài nháp không đúng định dạng mảng.');
    const assetsDir = path.join(runDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const generated = [];

    for (const spec of specs) {
      const post = posts.find((item) => item.id === spec?.post_id);
      if (!post) throw new Error(`Không tìm thấy bài ${String(spec?.post_id ?? '')} tương ứng với poster.`);
      const rendered = renderPosterSvg({
        template_code: spec.template_code,
        size_code: 'square',
        title: String(spec.title ?? post.title ?? '').slice(0, 180),
        body: String(spec.body ?? post.caption ?? '').slice(0, 1200),
        cta: String(spec.cta ?? ''),
        footer: String(spec.footer ?? ''),
        hotline: String(spec.hotline ?? ''),
        primary_color: spec.primary_color,
        secondary_color: spec.secondary_color,
        background_color: spec.background_color
      });
      const png = await renderSvgToPngBuffer(rendered.svg);
      const safeId = String(post.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
      const filename = `poster-${safeId}.png`;
      fs.writeFileSync(path.join(assetsDir, filename), png, { flag: 'wx' });
      post.visual = {
        kind: 'asset',
        asset_path: `assets/${filename}`,
        alt: String(spec.title ?? post.title ?? 'Poster render từ mẫu cục bộ'),
        source_url: null,
        source_id: null,
        generation_method: 'poster_template_studio'
      };
      generated.push(`assets/${filename}`);
    }

    if (!generated.length && ((job.formats ?? []).includes('poster') || String(job.visual_requirement ?? '').trim())) {
      throw new Error('Huy không tạo poster specification nào dù brief yêu cầu poster.');
    }
    fs.writeFileSync(postsPath, JSON.stringify(posts, null, 2), 'utf8');
    return generated;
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
