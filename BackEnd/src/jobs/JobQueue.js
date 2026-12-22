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
    let job = null;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((item) => item.job_id === jobId);
      if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);
      const current = state.jobs[idx];
      const enqueueable = ['pending', 'failed', 'cancelled', 'interrupted', 'rate_limited', 'partially_completed'];
      if (!enqueueable.includes(current.status)) throw new Error(`Không thể xếp hàng job đang ở trạng thái "${current.status}"`);
      job = {
        ...current,
        status: 'queued',
        confirmed_at: nowVietnamIso(),
        error: null,
        error_code: null
      };
      state.jobs[idx] = job;
    });
    await this.logService?.appendJobLog(jobId, {
      level: 'info',
      message: 'Người dùng đã xác nhận chạy; đưa vào hàng đợi (tối đa 1 tác vụ chạy đồng thời).'
    });
    this.logService?.emitUpdate('job_updated', job);

    // Trigger asynchronous queue pump (non-blocking API response)
    void this.processNext();
    return job;
  }

  async cancel(jobId) {
    const currentState = await this.repository.getState();
    const job = (currentState.jobs ?? []).find((item) => item.job_id === jobId);
    if (!job) throw new Error(`Không tìm thấy job "${jobId}"`);
    if (['completed', 'cancelled'].includes(job.status)) {
      throw new Error(`Job đã ở trạng thái "${job.status}", không thể hủy.`);
    }

    if (job.status === 'running' && this.activeJobId === jobId) {
      const provider = this.providers.get(job.provider_id);
      if (provider) {
        await provider.cancelJob(jobId);
      }
    }

    let cancelledJob = null;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((item) => item.job_id === jobId);
      if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);
      if (['completed', 'cancelled'].includes(state.jobs[idx].status)) {
        throw new Error(`Job đã ở trạng thái "${state.jobs[idx].status}", không thể hủy.`);
      }
      cancelledJob = {
        ...state.jobs[idx],
        status: 'cancelled',
        finished_at: nowVietnamIso(),
        error: 'Người dùng đã hủy nhiệm vụ.'
      };
      state.jobs[idx] = cancelledJob;
    });
    await this.logService?.appendJobLog(jobId, {
      level: 'warn',
      message: 'Nhiệm vụ đã bị hủy theo yêu cầu người dùng.'
    });
    this.logService?.emitUpdate('job_updated', cancelledJob);
    return cancelledJob;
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
