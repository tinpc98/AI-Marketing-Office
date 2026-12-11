import React from 'react';
import { Tag } from 'antd';
import type { V2PostStatus } from '../types';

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
