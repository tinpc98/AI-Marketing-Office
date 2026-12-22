import { BaseAIProvider } from './BaseAIProvider.js';

/**
 * Manual Antigravity provider:
 * Generates complete brief + Antigravity prompt and waits for the user
 * to execute in Antigravity and click Sync. Never simulates AI execution.
 */
export class ManualAntigravityProvider extends BaseAIProvider {
  constructor() {
    super({
      id: 'manual_antigravity',
      name: 'Manual Antigravity (Xuất Prompt thủ công)',
      mode: 'manual'
    });
  }

  async checkHealth() {
    return {
      provider_id: this.id,
      name: this.name,
      mode: this.mode,
      installed: true,
      authenticated: true,
      ready: true,
      requires_paid_api: false,
      status_label: 'Sẵn sàng (Xuất Brief & Prompt cho Antigravity)',
      notes: 'Cơ chế thủ công chuẩn V1/V2: website tạo Prompt, người dùng chạy trên Antigravity rồi đồng bộ kết quả từ output/.'
    };
  }

  async executeJob({ job, onLog }) {
    onLog?.({
      level: 'info',
      message: `Manual Antigravity: đã chuẩn bị Prompt cho ${job.run_id}. Chờ người dùng dán vào Antigravity và đồng bộ output/${job.run_id}/.`
    });
    return {
      ok: true,
      next_status: 'waiting_for_user',
      message: 'Đang chờ người dùng thực thi Prompt trên Antigravity và đồng bộ kết quả.'
    };
  }
}
