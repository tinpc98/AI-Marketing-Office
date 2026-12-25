import { nowVietnamIso } from '../services/v1SyncService.js';

/** One-shot local scheduler for explicitly confirmed AI jobs. */
export class AIJobScheduler {
  constructor({ repository, queue, intervalMs = 1000, clock = () => new Date(), setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
    this.repository = repository;
    this.queue = queue;
    this.intervalMs = intervalMs;
    this.clock = clock;
    this.setIntervalFn = setIntervalFn;
    this.clearIntervalFn = clearIntervalFn;
    this.timer = null;
    this.isTicking = false;
  }

  start() {
    if (this.timer) return;
    this.timer = this.setIntervalFn(() => { void this.tick(); }, this.intervalMs);
    this.timer.unref?.();
    void this.tick();
  }

  stop() {
    if (!this.timer) return;
    this.clearIntervalFn(this.timer);
    this.timer = null;
  }

  getStatus() {
    return {
      running: Boolean(this.timer),
      interval_ms: this.intervalMs,
      timezone: 'Asia/Ho_Chi_Minh',
      policy: 'one-shot; chỉ chạy job đã được người dùng đặt lịch; không đăng Facebook'
    };
  }

  async tick() {
    if (this.isTicking) return 0;
    this.isTicking = true;
    try {
      const now = this.clock();
      const dueTime = now.getTime();
      const claimedIds = [];
      await this.repository.updateState((state) => {
        state.jobs = (state.jobs ?? []).map((job) => {
          if (job.status !== 'scheduled' || !job.scheduled_for) return job;
          const scheduledTime = Date.parse(job.scheduled_for);
          if (!Number.isFinite(scheduledTime) || scheduledTime > dueTime) return job;
          claimedIds.push(job.job_id);
          return {
            ...job,
            status: 'queued',
            scheduler_claimed_at: nowVietnamIso(now),
            triggered_by: 'ai_scheduler',
            pause_requested: false
          };
        });
      });
      for (const jobId of claimedIds) {
        this.queue.logService?.emitUpdate('job_updated', { job_id: jobId, status: 'queued', triggered_by: 'ai_scheduler' });
      }
      if (claimedIds.length > 0) void this.queue.processNext();
      return claimedIds.length;
    } finally {
      this.isTicking = false;
    }
  }
}
