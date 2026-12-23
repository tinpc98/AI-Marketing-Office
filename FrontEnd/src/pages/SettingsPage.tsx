import React, { useEffect, useState } from 'react';
import { Button, Card, Descriptions, Skeleton, Table, Tag, Typography, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { SettingsData, SyncReport } from '../types';
import { ContentCategoryManager } from '../components/ContentCategoryManager';
import { PublicationDryRunPanel } from '../components/PublicationDryRunPanel';
import { MetaConnectionPanel } from '../components/MetaConnectionPanel';

interface SettingsPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [data, setData] = useState<SettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .getSettings()
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const triggerSync = async () => {
    setSyncing(true);
    try {
      const { report } = await api.syncV1();
      message.success(`Đã quét ${report.scanned_runs} run; nhập thành công ${report.imported_runs.length} run.`);
      load();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đồng bộ thất bại');
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !data) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      <MetaConnectionPanel />

      <Card
        title="Cấu hình hệ thống V3 (local)"
        extra={
          <Button type="primary" icon={<SyncOutlined spin={syncing} />} loading={syncing} onClick={triggerSync}>
            Chạy đồng bộ dữ liệu V1 ngay
          </Button>
        }
      >
        <Descriptions bordered size="small" column={1}>
          <Descriptions.Item label="Thư mục Workspace">
            <code>{data.workspace_root}</code>
          </Descriptions.Item>
          <Descriptions.Item label="Thư mục lưu trữ cục bộ">
            <code>{data.data_dir}</code>
          </Descriptions.Item>
          <Descriptions.Item label="Lớp Repository">{data.repository_driver}</Descriptions.Item>
          <Descriptions.Item label="Ràng buộc mạng Backend">
            <code>{data.host}</code> (chỉ chạy localhost)
          </Descriptions.Item>
          <Descriptions.Item label="Múi giờ chuẩn">{data.timezone}</Descriptions.Item>
          <Descriptions.Item label="Cơ chế thực thi AI">{data.ai_api_mode}</Descriptions.Item>
          <Descriptions.Item label="Trạng thái Facebook">
            <Tag color={data.facebook_integration.connected ? 'success' : 'default'}>
              {data.facebook_integration.status ?? (data.facebook_integration.connected ? 'connected' : 'not_connected')}
            </Tag>
            <div className="text-xs text-slate-500 mt-1">Live publishing: {data.facebook_integration.auto_publish ? 'được bật trong cấu hình' : 'tắt'} · Scheduler: {data.facebook_integration.scheduler_enabled ? 'được bật trong cấu hình' : 'tắt'}</div>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {data.providers && (
        <Card title="Trạng thái AI Providers (Cơ chế chính thức, không dùng API trả phí)">
          <Table
            rowKey="provider_id"
            pagination={false}
            size="small"
            dataSource={data.providers}
            columns={[
              { title: 'Provider', dataIndex: 'name' },
              { title: 'Chế độ', dataIndex: 'mode', render: (m) => <Tag>{m}</Tag> },
              {
                title: 'Trạng thái',
                render: (_, p) => <Tag color={p.ready ? 'success' : 'warning'}>{p.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}</Tag>
              },
              { title: 'Chi tiết', render: (_, p) => p.auth_status || p.status_label || '' }
            ]}
          />
        </Card>
      )}

      <Card title="Lịch sử đồng bộ dữ liệu V1 gần nhất">
        <Table<SyncReport>
          rowKey="synced_at"
          size="small"
          dataSource={data.sync_logs}
          locale={{ emptyText: 'Chưa có lượt đồng bộ nào.' }}
          columns={[
            { title: 'Thời điểm (+07:00)', dataIndex: 'synced_at', render: (v) => <span className="font-mono text-xs">{v}</span> },
            { title: 'Run hợp lệ', render: (_, r) => r.imported_runs.join(', ') || '0' },
            {
              title: 'Run bị từ chối (lỗi schema)',
              render: (_, r) =>
                r.rejected_runs.length === 0 ? (
                  <Tag color="green">0</Tag>
                ) : (
                  <div className="text-xs text-red-600">
                    {r.rejected_runs.map((rr) => `${rr.run_id}: ${rr.errors.join('; ')}`).join(' | ')}
                  </div>
                )
            },
            {
              title: 'Kết quả bản ghi',
              render: (_, r) => (
                <Typography.Text className="text-xs">
                  +{r.posts_added} mới · {r.posts_updated} cập nhật · {r.posts_unchanged} giữ nguyên · +{r.media_added} media
                </Typography.Text>
              )
            }
          ]}
        />
      </Card>

      <ContentCategoryManager />
      <PublicationDryRunPanel />
    </div>
  );
};
