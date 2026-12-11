import React, { useEffect, useState } from 'react';
import { Alert, Card, Col, Row, Spin, Table, Tag } from 'antd';
import { api } from '../api/client';
import type { AnalyticsData } from '../types';

interface AnalyticsPageProps {
  refreshSignal: number;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({ refreshSignal }) => {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAnalytics()
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  if (loading && !data) {
    return (
      <div className="flex justify-center py-16">
        <Spin size="large" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5">
      <Alert
        type="info"
        showIcon
        message="Thống kê cơ bản V2 — Tổng hợp từ dữ liệu nội bộ (chưa có dữ liệu tương tác Facebook thực tế ở giai đoạn này)"
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title="Phân bổ theo trạng thái duyệt V2">
            <Table
              rowKey="status"
              pagination={false}
              size="small"
              dataSource={data.by_status}
              columns={[
                { title: 'Trạng thái', dataIndex: 'status', render: (s) => <Tag>{s}</Tag> },
                { title: 'Số lượng bài', dataIndex: 'count', render: (c) => <strong>{c}</strong> }
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="Phân bổ theo mã chủ đề chuẩn">
            <Table
              rowKey="code"
              pagination={false}
              size="small"
              dataSource={data.by_topic}
              columns={[
                {
                  title: 'Chủ đề',
                  render: (_, r) => (
                    <span>
                      {r.label} (<code className="text-xs">{r.code}</code>)
                    </span>
                  )
                },
                { title: 'Số lượng bài', dataIndex: 'count', render: (c) => <strong>{c}</strong> }
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card title="Thống kê theo từng Fanpage">
        <Table
          rowKey="id"
          pagination={false}
          scroll={{ x: 640 }}
          size="small"
          dataSource={data.by_fanpage}
          columns={[
            { title: 'ID', dataIndex: 'id', render: (v) => <code>{v}</code> },
            { title: 'Tên Fanpage', dataIndex: 'name' },
            { title: 'Tổng bài', dataIndex: 'total_posts' },
            { title: 'Chờ duyệt', dataIndex: 'ready_posts' },
            { title: 'Đã duyệt (V2)', dataIndex: 'approved_posts' },
            { title: 'Bị chặn', dataIndex: 'blocked_posts' }
          ]}
        />
      </Card>

      <Card title="Thống kê nhiệm vụ của 7 nhân viên AI (từ activity.jsonl)">
        <Table
          rowKey="id"
          pagination={false}
          scroll={{ x: 560 }}
          size="small"
          dataSource={data.by_staff}
          columns={[
            { title: 'Nhân viên', render: (_, r) => `${r.name} — ${r.roleTitle}` },
            { title: 'Hoàn thành', dataIndex: 'completed_count', render: (c) => <Tag color="green">{c}</Tag> },
            { title: 'Thất bại', dataIndex: 'failed_count', render: (c) => <Tag color="red">{c}</Tag> },
            { title: 'Bỏ qua', dataIndex: 'skipped_count', render: (c) => <Tag color="purple">{c}</Tag> }
          ]}
        />
      </Card>
    </div>
  );
};
