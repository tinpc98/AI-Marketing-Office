import React from 'react';
import { Tag } from 'antd';
import type { JobStatus, V2PostStatus } from '../types';

const POST_STATUS_MAP: Record<V2PostStatus, { color: string; label: string }> = {
  draft: { color: 'default', label: 'Bản nháp (draft)' },
  ready_for_review: { color: 'processing', label: 'Chờ duyệt' },
  revision_requested: { color: 'warning', label: 'Cần sửa lại' },
  approved: { color: 'success', label: 'Đã duyệt (V2)' },
  rejected: { color: 'error', label: 'Từ chối' },
  blocked: { color: 'volcano', label: 'Bị chặn (blocked)' }
};

export const PostStatusTag: React.FC<{ status: V2PostStatus }> = ({ status }) => {
  const cfg = POST_STATUS_MAP[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};

const STAFF_STATUS_COLOR: Record<string, string> = {
  no_tasks: 'default',
  pending: 'gold',
  running_in_log: 'processing',
  completed: 'success',
  failed: 'error',
  skipped: 'purple',
  unknown: 'warning'
};

export const StaffStatusTag: React.FC<{ code: string; label: string }> = ({ code, label }) => (
  <Tag color={STAFF_STATUS_COLOR[code] ?? 'default'}>{label}</Tag>
);

const JOB_STATUS_MAP: Record<JobStatus, { color: string; label: string }> = {
  pending: { color: 'default', label: 'Chờ xác nhận' },
  queued: { color: 'cyan', label: 'Đang xếp hàng' },
  scheduled: { color: 'blue', label: 'Đã đặt lịch AI' },
  running: { color: 'processing', label: 'Đang chạy' },
  paused: { color: 'gold', label: 'Đã tạm dừng' },
  pause_requested: { color: 'orange', label: 'Đang chờ dừng an toàn' },
  waiting_for_user: { color: 'gold', label: 'Chờ chạy thủ công' },
  completed: { color: 'success', label: 'Hoàn thành (Đã kiểm)' },
  partially_completed: { color: 'warning', label: 'Hoàn thành một phần' },
  failed: { color: 'error', label: 'Thất bại' },
  cancelled: { color: 'default', label: 'Đã hủy' },
  interrupted: { color: 'volcano', label: 'Bị gián đoạn (Restart)' },
  rate_limited: { color: 'magenta', label: 'Chạm giới hạn AI' }
};

export const JobStatusTag: React.FC<{ status: JobStatus }> = ({ status }) => {
  const cfg = JOB_STATUS_MAP[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};
