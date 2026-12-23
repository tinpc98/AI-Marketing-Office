import React, { useEffect, useState } from 'react';
import { Card, Col, Row, Statistic, Table, Tag, Typography, Empty, Timeline, Alert, Skeleton, Button, Space } from 'antd';
import {
  FacebookOutlined,
  TeamOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  StopOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  CarryOutOutlined,
  MessageOutlined
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { DashboardData, PostRecord } from '../types';
import { PostStatusTag } from '../components/StatusTag';

interface DashboardPageProps {
  refreshSignal: number;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ refreshSignal }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboard()
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu tổng quan');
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
      <Card>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  if (error) {
    return <Alert type="error" message="Không thể tải Dashboard" description={error} showIcon />;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <Alert
        type="info"
        showIcon
        message="AI Marketing Office V3 — Số liệu nội bộ tổng hợp từ dữ liệu hiện có"
        description="Hỗ trợ giao việc cho Trưởng phòng (Manual Antigravity / Codex CLI khi bạn xác nhận), quản lý đa Fanpage, chống trùng lặp và bộ nhớ phản hồi. Meta integration có code nhưng chỉ gọi API khi chủ dự án cấu hình và người dùng chủ động kết nối; Publishing mặc định tắt."
        action={
          <Space>
            <Button size="small" type="primary" icon={<MessageOutlined />} onClick={() => navigate('/dispatch')}>
              Giao việc AI
            </Button>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/fanpages')}>
            <Statistic
              title="Tổng số Fanpage"
              value={data.fanpages_total}
              prefix={<FacebookOutlined className="text-[#F37021]" />}
              suffix={<span className="text-xs text-slate-500">({data.fanpages_active} hoạt động)</span>}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/team')}>
            <Statistic title="Nhân viên AI" value={data.staff_total} prefix={<TeamOutlined className="text-sky-600" />} />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/dispatch')}>
            <Statistic
              title="Tổng số nhiệm vụ"
              value={data.tasks_total}
              prefix={<CarryOutOutlined className="text-violet-600" />}
              suffix={
                <span className="text-xs text-slate-500">
                  ({data.jobs_queued ?? 0} chờ / {data.jobs_running ?? 0} chạy)
                </span>
              }
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/tasks')}>
            <Statistic
              title="Nhiệm vụ đã hoàn thành"
              value={data.tasks_completed}
              prefix={<CheckCircleOutlined className="text-emerald-600" />}
            />
          </Card>
        </Col>

        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/content')}>
            <Statistic
              title="Bài viết chờ duyệt"
              value={data.posts_pending_review}
              prefix={<ClockCircleOutlined className="text-blue-600" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/content')}>
            <Statistic
              title="Bài viết đã duyệt"
              value={data.posts_approved}
              prefix={<CheckCircleOutlined className="text-emerald-600" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/content')}>
            <Statistic
              title="Bài viết bị chặn (blocked)"
              value={data.posts_blocked}
              prefix={<StopOutlined className="text-red-500" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card hoverable onClick={() => navigate('/media')}>
            <Statistic
              title="Hình ảnh & Kịch bản video"
              value={data.media_images_count}
              prefix={<PictureOutlined className="text-[#F37021]" />}
              suffix={
                <span className="text-xs text-slate-500 ml-1">
                  / <VideoCameraOutlined /> {data.video_scripts_count} kịch bản
                </span>
              }
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        {[
          ['scheduled', 'Đã lên lịch', '#1677ff'],
          ['published', 'Đã đăng', '#389e0d'],
          ['failed', 'Đăng thất bại', '#cf1322'],
          ['overdue', 'Quá hạn', '#d46b08'],
          ['unknown_outcome', 'Chưa rõ kết quả', '#ad6800']
        ].map(([status, label, color]) => (
          <Col xs={12} sm={8} lg={4} key={status}>
            <Card hoverable onClick={() => navigate('/calendar')}>
              <Statistic
                title={label}
                value={data.publication_statuses?.find((item) => item.status === status)?.count ?? 0}
                valueStyle={{ color }}
              />
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            title="Lịch nội dung sắp tới (dự kiến +07:00)"
            extra={
              <Button type="link" onClick={() => navigate('/calendar')}>
                Mở lịch đầy đủ
              </Button>
            }
          >
            {data.upcoming_posts.length === 0 ? (
              <Empty description="Chưa có dữ liệu lịch nội dung" />
            ) : (
              <Table<PostRecord>
                rowKey="uid"
                size="small"
                scroll={{ x: 640 }}
                pagination={false}
                dataSource={data.upcoming_posts}
                columns={[
                  {
                    title: 'Thời gian dự kiến',
                    dataIndex: 'scheduled_at',
                    width: 170,
                    render: (val: string) => <span className="font-mono text-xs">{val ? val.replace('+07:00', '') : 'Chưa có lịch'}</span>
                  },
                  {
                    title: 'Fanpage / Chủ đề',
                    render: (_, r) => (
                      <div>
                        <div className="font-medium text-xs text-slate-800">{r.page_id}</div>
                        <Tag className="mt-1">{r.topic_label}</Tag>
                      </div>
                    )
                  },
                  {
                    title: 'Nội dung tóm tắt',
                    render: (_, r) => (
                      <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ marginBottom: 0 }} className="text-xs">
                        {r.effective_caption || '(Trống)'}
                      </Typography.Paragraph>
                    )
                  },
                  {
                    title: 'Trạng thái V2',
                    dataIndex: 'v2_status',
                    width: 140,
                    render: (status, post: PostRecord) => <div><PostStatusTag status={status} />{post.publication?.status && <div className="mt-1"><Tag>{post.publication.status}</Tag></div>}</div>
                  }
                ]}
              />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title="Nhật ký hoạt động gần nhất"
            extra={
              <Button type="link" onClick={() => navigate('/team')}>
                Xem phòng AI
              </Button>
            }
          >
            {data.recent_activities.length === 0 ? (
              <Empty description="Chưa có dữ liệu nhật ký hoạt động" />
            ) : (
              <Timeline
                items={data.recent_activities.map((ev) => ({
                  color:
                    ev.status === 'completed'
                      ? 'green'
                      : ev.status === 'failed'
                        ? 'red'
                        : ev.status === 'running'
                          ? 'blue'
                          : 'gray',
                  children: (
                    <div className="text-xs">
                      <div className="font-semibold text-slate-800">
                        {ev.staff} <Tag className="ml-1">{ev.status}</Tag>
                      </div>
                      <div className="text-slate-600">{ev.summary}</div>
                      <div className="text-slate-400 font-mono mt-0.5">
                        {ev.timestamp} · {ev.run_id}
                      </div>
                    </div>
                  )
                }))}
              />
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
};
