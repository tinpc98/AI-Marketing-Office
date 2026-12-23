import { nowVietnamIso } from '../services/v1SyncService.js';

export class SchedulerWorker {
  constructor({ repository, publishingService, enabled = process.env.SCHEDULER_ENABLED === 'true', intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS) || 60000, onEvent = () => {} } = {}) {
    this.repository = repository;
    this.publishingService = publishingService;
    this.enabled = enabled === true || enabled === 'true';
    this.intervalMs = Math.max(5000, intervalMs);
    this.onEvent = onEvent;
    this.startedAt = null;
    this.timer = null;
    this.running = false;
    this.stopped = true;
  }

  async start() {
    if (!this.enabled || !this.publishingService.enabled) {
      this.onEvent({ event: 'publication_scheduler_disabled', publishing_enabled: this.publishingService.enabled, scheduler_enabled: this.enabled });
      return () => this.stop();
    }
    if (!this.stopped) return () => this.stop();
    this.stopped = false;
    this.startedAt = new Date();
    await this.markStartupOverdue(this.startedAt);
    void this.tick();
    return () => this.stop();
  }

  async markStartupOverdue(now) {
    let count = 0;
    await this.repository.updateState((state) => {
      for (let index = 0; index < state.posts.length; index += 1) {
        const post = state.posts[index];
        if (!post.scheduled_at || Date.parse(post.scheduled_at) > now.getTime()) continue;
        if (post.publication?.status === 'publishing') {
          state.posts[index] = {
            ...post,
            publication: { ...post.publication, status: 'unknown_outcome', interrupted_at: now.toISOString(), error_code: 'PROCESS_RESTART_DURING_PUBLISH' },
            history: [...(post.history ?? []), { at: nowVietnamIso(now), action: 'publication_unknown_outcome', status: 'unknown_outcome', note: 'Tiến trình khởi động lại khi yêu cầu đăng đang chạy; cần đối soát trên Meta trước khi thao tác tiếp.' }]
          };
          count += 1;
          continue;
        }
        if (['published', 'unknown_outcome', 'cancelled', 'failed', 'overdue'].includes(post.publication?.status)) continue;
        state.posts[index] = {
          ...post,
          publication: { ...(post.publication ?? {}), status: 'overdue', overdue_since: now.toISOString() },
          history: [...(post.history ?? []), { at: nowVietnamIso(now), action: 'publication_overdue', status: 'overdue', note: 'Bài đã quá hạn khi Scheduler khởi động; cần người dùng đổi lịch hoặc xác nhận đăng bù.' }]
        };
        count += 1;
      }
    });
    if (count) this.onEvent({ event: 'publication_overdue_detected', count, auto_publish_count: 0 });
    return count;
  }

  async tick(now = new Date()) {
    if (this.stopped || this.running) return;
    this.running = true;
    try {
      const state = await this.repository.getState();
      const due = state.posts.filter((post) => post.scheduled_at
        && Date.parse(post.scheduled_at) <= now.getTime()
        && Date.parse(post.scheduled_at) > this.startedAt.getTime()
        && (post.publication?.status === 'scheduled'
          || !post.publication?.status
          || (post.publication?.status === 'failed'
            && post.publication?.error_code === 'META_RATE_LIMITED'
            && post.publication?.retryable === true
            && Number(post.publication?.attempts ?? 0) < 2
            && Date.parse(post.publication?.next_retry_at ?? '') <= now.getTime()))
        && post.v2_status === 'approved');
      for (const post of due) {
        if (this.stopped) break;
        try {
          const result = await this.publishingService.publishScheduled(post.uid, { now });
          this.onEvent({ event: 'publication_finished', uid: post.uid, status: result.publication?.status ?? 'unknown' });
        } catch (error) {
          this.onEvent({ event: 'publication_blocked', uid: post.uid, reason: error.message });
        }
      }
    } catch (error) {
      this.onEvent({ event: 'publication_scheduler_error', error: error.message });
    } finally {
      this.running = false;
      if (!this.stopped) this.timer = setTimeout(() => void this.tick(), this.intervalMs);
    }
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    while (this.running) await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
