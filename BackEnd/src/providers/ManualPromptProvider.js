import { BaseAIProvider } from './BaseAIProvider.js';

/**
 * Manual prompt provider. The legacy provider ID is retained for saved jobs.
 */
export class ManualPromptProvider extends BaseAIProvider {
  constructor() {
    super({
      id: 'manual_antigravity',
      name: 'Prompt thủ công (không tự chạy AI)',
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
      status_label: 'Sẵn sàng (xuất Brief và Prompt)',
      notes: 'Chế độ thủ công tạo Prompt; người dùng chọn công cụ thực thi rồi đồng bộ kết quả từ output/.'
    };
  }

  async executeJob({ job, onLog }) {
    onLog?.({
      level: 'info',
      message: `Đã chuẩn bị Prompt cho ${job.run_id}. Chờ người dùng thực thi trong công cụ đã chọn và đồng bộ output/${job.run_id}/.`
    });
    return {
      ok: true,
      next_status: 'waiting_for_user',
      message: 'Đang chờ người dùng thực thi Prompt và đồng bộ kết quả.'
    };
  }
}
