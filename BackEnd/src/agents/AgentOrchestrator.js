import { nowVietnamIso } from '../services/v1SyncService.js';
import { randomUUID } from 'node:crypto';

export class AgentOrchestrator {
  constructor({ repository, dispatcher, queue, providers }) {
    this.repository = repository;
    this.dispatcher = dispatcher;
    this.queue = queue;
    this.providers = providers;
  }

  async createSingleOrChatTask(payload) {
    const state = await this.repository.getState();
    const existingTasks = state.tasks ?? [];
    const existingJobs = state.jobs ?? [];
    const nowVn = nowVietnamIso();
    const dateCompact = nowVn.slice(0, 10).replace(/-/g, '');
    const seq = String(existingTasks.length + 1).padStart(3, '0');
    const uniqueSuffix = randomUUID().slice(0, 8);
    const taskId = `MKT-${dateCompact}-${seq}-${uniqueSuffix}`;
    const runId = `run-${dateCompact}-${seq.toLowerCase()}-${uniqueSuffix}`;
    const jobId = `JOB-${dateCompact}-${String(existingJobs.length + 1).padStart(3, '0')}-${uniqueSuffix}`;

    const providerId = payload.provider_id || 'manual_antigravity';
    if (!this.providers.has(providerId)) {
      throw new Error(`Provider "${providerId}" không hợp lệ`);
    }
    const topicsByPage = payload.topics_by_page ?? Object.fromEntries((payload.page_ids ?? []).map((pageId) => [pageId, payload.topics ?? []]));
    const topicCodes = [...new Set(Object.values(topicsByPage).flat())];

    const task = {
      task_id: taskId,
      run_id: runId,
      linked_run_id: null,
      title: payload.title,
      page_ids: payload.page_ids,
      goal: payload.goal,
      topics: topicCodes,
      topics_by_page: topicsByPage,
      content_category_codes: payload.content_category_codes ?? [],
      post_count: Number(payload.post_count),
      date_from: payload.date_from || nowVn.slice(0, 10),
      date_to: payload.date_to || nowVn.slice(0, 10),
      formats: payload.formats?.length ? payload.formats : ['caption', 'poster'],
      visual_requirement: payload.visual_requirement || '',
      video_requirement: payload.video_requirement || '',
      writing_style: payload.writing_style || '',
      extra_notes: payload.extra_notes || '',
      attachments: payload.attachments ?? [],
      provider_id: providerId,
      status: 'created',
      latest_job_id: jobId,
      latest_job_status: 'pending',
      created_at: nowVn,
      prompt_copied_at: null,
      completed_at: null,
      validated_post_count: 0,
      brief_markdown: '',
      prompt_text: ''
    };

    const job = {
      job_id: jobId,
      task_id: taskId,
      run_id: runId,
      title: task.title,
      page_ids: task.page_ids,
      goal: task.goal,
      topics: task.topics,
      topics_by_page: task.topics_by_page,
      content_category_codes: task.content_category_codes,
      post_count: task.post_count,
      date_from: task.date_from,
      date_to: task.date_to,
      formats: task.formats,
      visual_requirement: task.visual_requirement,
      video_requirement: task.video_requirement,
      writing_style: task.writing_style,
      extra_notes: task.extra_notes,
      attachments: task.attachments,
      provider_id: providerId,
      status: 'pending',
      created_at: nowVn,
      confirmed_at: null,
      started_at: null,
      finished_at: null,
      error: null,
      error_code: null
    };

    const { briefMarkdown, promptText } = this.dispatcher.buildPromptWithMemory({ job, state });
    task.brief_markdown = briefMarkdown;
    task.prompt_text = promptText;
    job.brief_markdown = briefMarkdown;
    job.prompt_text = promptText;

    state.tasks = [task, ...existingTasks];
    state.jobs = [job, ...existingJobs];
    await this.repository.saveState(state);

    return { task, job };
  }

  /**
   * Split large multi-fanpage / multi-day requests into safe small batches.
   * Defaults to 1 fanpage, max 3 posts per batch. Never executes 210 posts in one run!
   */
  async createBatchCampaignPlan({
    title,
    page_ids,
    posts_per_day,
    days,
    date_from,
    content_mix,
    visual_requirement,
    video_requirement,
    provider_id = 'manual_antigravity',
    max_posts_per_batch = 3,
    topics_by_page = {},
    content_category_codes = []
  }) {
    const safeBatchCap = Math.min(Math.max(Number(max_posts_per_batch) || 3, 1), 10);
    const totalPosts = page_ids.length * Number(posts_per_day) * Number(days);
    const state = await this.repository.getState();
    const nowVn = nowVietnamIso();
    const dateCompact = nowVn.slice(0, 10).replace(/-/g, '');
    const startMs = Date.parse(`${date_from}T00:00:00+07:00`) || Date.now();

    const mix = {
      news: Number(content_mix?.news ?? 30),
      evergreen: Number(content_mix?.evergreen ?? 40),
      promo: Number(content_mix?.promo ?? 30)
    };

    const createdTasks = [];
    const createdJobs = [];
    let taskCounter = (state.tasks ?? []).length;
    let jobCounter = (state.jobs ?? []).length;

    const pad = (n) => String(n).padStart(2, '0');
    const formatDate = (ms) => {
      const d = new Date(ms + 7 * 60 * 60 * 1000);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    };

    const dateToStr = formatDate(startMs + (Number(days) - 1) * 86400000);

    for (const pageId of page_ids) {
      const pageTotal = Number(posts_per_day) * Number(days);
      let remaining = pageTotal;
      let batchIndex = 1;

      while (remaining > 0) {
        const batchCount = Math.min(remaining, safeBatchCap);
        remaining -= batchCount;
        taskCounter += 1;
        jobCounter += 1;
        const tSeq = String(taskCounter).padStart(3, '0');
        const jSeq = String(jobCounter).padStart(3, '0');
        const uniqueSuffix = randomUUID().slice(0, 8);
        const taskId = `MKT-${dateCompact}-${tSeq}-${uniqueSuffix}`;
        const jobId = `JOB-${dateCompact}-${jSeq}-${uniqueSuffix}`;
        const runId = `run-${dateCompact}-${tSeq.toLowerCase()}-b${batchIndex}`;

        const batchGoal = `${title} (Batch ${batchIndex} cho ${pageId}: ${batchCount} bài; tỷ lệ ${mix.news}% tin tức, ${mix.evergreen}% tương tác, ${mix.promo}% quảng cáo). Tin tức tương lai chỉ lập kế hoạch chủ đề dự kiến, không bịa kết quả.`;

        const task = {
          task_id: taskId,
          run_id: runId,
          linked_run_id: null,
          title: `${title} — ${pageId} (Batch ${batchIndex})`,
          page_ids: [pageId],
          goal: batchGoal,
          topics: topics_by_page[pageId] ?? [],
          topics_by_page: { [pageId]: topics_by_page[pageId] ?? [] },
          content_category_codes,
          post_count: batchCount,
          date_from,
          date_to: dateToStr,
          formats: video_requirement ? ['caption', 'poster', 'video_script'] : ['caption', 'poster'],
          visual_requirement: visual_requirement || 'Poster 1080×1080 theo nhận diện Fanpage',
          video_requirement: video_requirement || 'Không yêu cầu',
          writing_style: '',
          extra_notes: `Batch tự động tách từ chiến dịch ${totalPosts} bài (tối đa ${safeBatchCap} bài/batch). Tách riêng news và evergreen.`,
          provider_id,
          status: 'created',
          latest_job_id: jobId,
          latest_job_status: 'pending',
          created_at: nowVn,
          prompt_copied_at: null,
          completed_at: null,
          validated_post_count: 0,
          brief_markdown: '',
          prompt_text: ''
        };

        const job = {
          ...task,
          job_id: jobId,
          status: 'pending',
          confirmed_at: null,
          started_at: null,
          finished_at: null,
          error: null,
          error_code: null
        };

        const { briefMarkdown, promptText } = this.dispatcher.buildPromptWithMemory({ job, state });
        task.brief_markdown = briefMarkdown;
        task.prompt_text = promptText;
        job.brief_markdown = briefMarkdown;
        job.prompt_text = promptText;

        createdTasks.push(task);
        createdJobs.push(job);
        batchIndex += 1;
      }
    }

    state.tasks = [...createdTasks, ...(state.tasks ?? [])];
    state.jobs = [...createdJobs, ...(state.jobs ?? [])];
    await this.repository.saveState(state);

    return {
      total_planned_posts: totalPosts,
      batch_size_cap: safeBatchCap,
      batches_created: createdJobs.length,
      tasks: createdTasks,
      jobs: createdJobs
    };
  }
}
