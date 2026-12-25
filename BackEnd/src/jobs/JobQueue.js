import { nowVietnamIso } from '../services/v1SyncService.js';

export const ALLOWED_JOB_STATUSES = [
  'pending',
  'queued',
  'scheduled',
  'running',
  'paused',
  'pause_requested',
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
    this.runner.cancelPaused?.(jobId);
    await this.logService?.appendJobLog(jobId, {
      level: 'warn',
      message: 'Nhiệm vụ đã bị hủy theo yêu cầu người dùng.'
    });
    this.logService?.emitUpdate('job_updated', cancelledJob);
    return cancelledJob;
  }

  async schedule(jobId, scheduledFor) {
    const value = String(scheduledFor ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?\+07:00$/.test(value) || Number.isNaN(Date.parse(value))) {
      throw new Error('Thời gian chạy phải là thời điểm hợp lệ theo Asia/Ho_Chi_Minh (+07:00).');
    }
    const scheduledMs = Date.parse(value);
    const now = Date.now();
    if (scheduledMs < now + 30_000) throw new Error('Thời điểm chạy phải cách hiện tại ít nhất 30 giây.');
    if (scheduledMs > now + 365 * 24 * 60 * 60 * 1000) throw new Error('Chỉ đặt lịch trong vòng một năm.');

    let scheduled = null;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((job) => job.job_id === jobId);
      if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);
      const current = state.jobs[idx];
      if (current.status !== 'pending') throw new Error('Chỉ đặt lịch cho job đang chờ xác nhận.');
      scheduled = {
        ...current,
        status: 'scheduled',
        scheduled_for: value,
        confirmed_at: nowVietnamIso(),
        scheduler_claimed_at: null,
        triggered_by: 'user_scheduled',
        error: null,
        error_code: null
      };
      state.jobs[idx] = scheduled;
    });
    await this.logService?.appendJobLog(jobId, {
      level: 'info',
      message: `Người dùng đã xác nhận chạy một lần vào ${value} (Asia/Ho_Chi_Minh).`
    });
    this.logService?.emitUpdate('job_updated', scheduled);
    return scheduled;
  }

  async pause(jobId) {
    const state = await this.repository.getState();
    const current = (state.jobs ?? []).find((item) => item.job_id === jobId);
    if (!current) throw new Error(`Không tìm thấy job "${jobId}"`);
    if (current.status === 'queued') {
      let paused = null;
      await this.repository.updateState((draft) => {
        const idx = (draft.jobs ?? []).findIndex((item) => item.job_id === jobId);
        if (idx < 0 || draft.jobs[idx].status !== 'queued') throw new Error('Job đã bắt đầu hoặc đổi trạng thái.');
        paused = { ...draft.jobs[idx], status: 'paused', paused_at: nowVietnamIso(), pause_requested: false };
        draft.jobs[idx] = paused;
      });
      this.logService?.emitUpdate('job_updated', paused);
      return paused;
    }
    if (current.status !== 'running' || !this.runner.requestPause?.(jobId)) {
      throw new Error('Chỉ có thể tạm dừng job Codex đang chạy; job sẽ dừng ở ranh giới giữa hai bước Agent.');
    }
    let requested = null;
    await this.repository.updateState((draft) => {
      const idx = (draft.jobs ?? []).findIndex((item) => item.job_id === jobId);
      if (idx < 0) throw new Error('Job đã đổi trạng thái.');
      if (draft.jobs[idx].status === 'paused') {
        requested = draft.jobs[idx];
      } else if (draft.jobs[idx].status === 'running') {
        requested = { ...draft.jobs[idx], pause_requested: true };
        draft.jobs[idx] = requested;
      } else {
        throw new Error('Job đã đổi trạng thái.');
      }
    });
    this.logService?.emitUpdate('job_updated', requested);
    return requested;
  }

  async resume(jobId) {
    let resumed = null;
    let shouldPump = false;
    await this.repository.updateState((state) => {
      const idx = (state.jobs ?? []).findIndex((item) => item.job_id === jobId);
      if (idx < 0) throw new Error(`Không tìm thấy job "${jobId}"`);
      const current = state.jobs[idx];
      if (current.status === 'paused') {
        resumed = { ...current, status: 'queued', pause_requested: false, resumed_at: nowVietnamIso() };
        shouldPump = true;
      } else if (current.status === 'running' && current.pause_requested) {
        resumed = { ...current, pause_requested: false };
      } else {
        throw new Error('Job hiện không ở trạng thái tạm dừng.');
      }
      state.jobs[idx] = resumed;
    });
    if (resumed.status === 'queued') this.runner.resumePaused?.(jobId);
    else this.runner.resumePaused?.(jobId);
    this.logService?.emitUpdate('job_updated', resumed);
    if (shouldPump) void this.processNext();
    return resumed;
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
