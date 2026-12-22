import { nowVietnamIso } from '../services/v1SyncService.js';

export const ALLOWED_JOB_STATUSES = [
  'pending',
  'queued',
  'running',
  'waiting_for_user',
  'completed',
  'partially_completed',
  'failed',
  'cancelled',
  'interrupted',
  'rate_limited'
];

export class JobQueue {
  constructor({ repository, runner, providers, logService }) {
    this.repository = repository;
    this.runner = runner;
    this.providers = providers;
    this.logService = logService;
    this.isProcessing = false;
    this.activeJobId = null;
  }

  async confirmAndEnqueue(jobId) {
    const state = await this.repository.getState();
    const jobs = [...(state.jobs ?? [])];
    const idx = jobs.findIndex((j) => j.job_id === jobId);
    if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);

    const job = jobs[idx];
    const enqueueable = ['pending', 'failed', 'cancelled', 'interrupted', 'rate_limited', 'partially_completed'];
    if (!enqueueable.includes(job.status)) {
      throw new Error(`Không thể xếp hàng job đang ở trạng thái "${job.status}"`);
    }

    jobs[idx] = {
      ...job,
      status: 'queued',
      confirmed_at: nowVietnamIso(),
      error: null,
      error_code: null
    };
    await this.repository.saveState({ ...state, jobs });
    await this.logService?.appendJobLog(jobId, {
      level: 'info',
      message: 'Người dùng đã xác nhận chạy; đưa vào hàng đợi (tối đa 1 tác vụ chạy đồng thời).'
    });
    this.logService?.emitUpdate('job_updated', jobs[idx]);

    // Trigger asynchronous queue pump (non-blocking API response)
    void this.processNext();
    return jobs[idx];
  }

  async cancel(jobId) {
    const state = await this.repository.getState();
    const jobs = [...(state.jobs ?? [])];
    const idx = jobs.findIndex((j) => j.job_id === jobId);
    if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);

    const job = jobs[idx];
    if (['completed', 'cancelled'].includes(job.status)) {
      throw new Error(`Job đã ở trạng thái "${job.status}", không thể hủy.`);
    }

    if (job.status === 'running' && this.activeJobId === jobId) {
      const provider = this.providers.get(job.provider_id);
      if (provider) {
        await provider.cancelJob(jobId);
      }
    }

    jobs[idx] = {
      ...job,
      status: 'cancelled',
      finished_at: nowVietnamIso(),
      error: 'Người dùng đã hủy nhiệm vụ.'
    };
    await this.repository.saveState({ ...state, jobs });
    await this.logService?.appendJobLog(jobId, {
      level: 'warn',
      message: 'Nhiệm vụ đã bị hủy theo yêu cầu người dùng.'
    });
    this.logService?.emitUpdate('job_updated', jobs[idx]);
    return jobs[idx];
  }

  async processNext() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    try {
      while (true) {
        const state = await this.repository.getState();
        const queued = (state.jobs ?? []).filter((j) => j.status === 'queued');
        if (queued.length === 0) break;
        // FIFO: earliest confirmed/created queued job first
        const nextJob = queued[queued.length - 1];
        this.activeJobId = nextJob.job_id;
        await this.runner.runJob(nextJob.job_id);
        this.activeJobId = null;
      }
    } finally {
      this.activeJobId = null;
      this.isProcessing = false;
    }
  }
}
