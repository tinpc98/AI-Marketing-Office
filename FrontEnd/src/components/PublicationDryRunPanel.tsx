import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Table, Tag, Typography, message } from 'antd';
import { SafetyOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { PublicationDryRunResult, PublicationMode } from '../types';

export const PublicationDryRunPanel: React.FC = () => {
  const [mode, setMode] = useState<PublicationMode | null>(null);
  const [result, setResult] = useState<PublicationDryRunResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.getPublicationStatus().then(setMode).catch((error) => message.error(error instanceof Error ? error.message : 'Không tải được trạng thái xuất bản'));
  }, []);

  const run = async () => {
    setLoading(true);
    try {
      setResult(await api.dryRunPublication());
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Kiểm tra lịch thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card
      title="Kiểm tra lịch xuất bản (dry-run)"
      extra={<Button type="primary" icon={<SafetyOutlined />} loading={loading} onClick={() => void run()}>Quét bài đến hạn</Button>}
    >
      <Alert
        type="warning"
        showIcon
        message="Đang ở chế độ dry-run"
        description={`Facebook chưa kết nối; xuất bản thật, yêu cầu mạng và scheduler nền đều tắt. ${mode ? 'Lượt quét chỉ kiểm tra điều kiện và không cập nhật trạng thái bài.' : ''}`}
      />
      {result && (
        <div className="mt-4 space-y-3">
          <Typography.Text>
            Đến hạn: {result.due_count} · Chưa đến hạn: {result.future_count} · Đủ điều kiện nội dung: {result.items.filter((item) => item.content_eligible).length} · Đã đăng: 0
          </Typography.Text>
          <Table
            rowKey="uid"
            size="small"
            pagination={{ pageSize: 8 }}
            dataSource={result.items}
            locale={{ emptyText: 'Không có bài đến hạn để kiểm tra.' }}
            columns={[
              { title: 'Bài', dataIndex: 'post_id' },
              { title: 'Fanpage', dataIndex: 'page_id' },
              { title: 'Lịch (+07:00)', dataIndex: 'scheduled_at' },
              { title: 'Kết quả', dataIndex: 'outcome', render: (value) => <Tag color={value === 'would_publish_if_live_enabled' ? 'blue' : 'red'}>{value === 'would_publish_if_live_enabled' ? 'Đủ điều kiện nội dung' : 'Bị chặn'}</Tag> },
              { title: 'Lý do', dataIndex: 'reasons', render: (reasons: string[]) => reasons.join('; ') || 'Không có lỗi kiểm tra' }
            ]}
          />
        </div>
      )}
    </Card>
  );
};
