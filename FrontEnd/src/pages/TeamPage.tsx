import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Row,
  Skeleton,
  Table,
  Tag,
  Timeline,
  Typography
} from 'antd';
import { FileTextOutlined, HistoryOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { ActivityEvent, StaffMember } from '../types';
import { StaffStatusTag } from '../components/StatusTag';

interface TeamPageProps {
  refreshSignal: number;
}

export const TeamPage: React.FC<TeamPageProps> = ({ refreshSignal }) => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [timeline, setTimeline] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<StaffMember | null>(null);

  const load = useCallback(() => {
    api
      .getTeam()
      .then((res) => {
        setStaff(res.staff);
        setTimeline(res.timeline ?? []);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Lỗi tải danh sách nhân viên AI');
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshSignal]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('sse') === '0') return;
    const es = new EventSource('/api/execution/stream');
    const onRefresh = () => load();
    es.addEventListener('activity_updated', onRefresh);
    es.addEventListener('job_updated', onRefresh);
    return () => es.close();
  }, [load]);

  if (loading && staff.length === 0) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  if (error) {
    return <Alert type="error" message="Không thể tải Phòng Marketing AI" description={error} showIcon />;
  }

  return (
    <div className="space-y-5">
      <Alert
        type="warning"
        showIcon
        message="Trạng thái nhân viên đọc từ hồ sơ Skills (.agents/skills/) và nhật ký activity.jsonl (cập nhật qua SSE)"
        description="Hệ thống chỉ ghi nhận Subagent độc lập khi có bằng chứng agent_conversation_id thực tế; nếu chạy một AI theo nhiều Skills sẽ ghi rõ Chế độ tuần tự theo Skills. Không hiển thị trạng thái online giả."
      />

      <Row gutter={[16, 16]}>
        {staff.map((member) => (
          <Col xs={24} md={12} xl={8} key={member.id}>
            <Card
              className="h-full flex flex-col justify-between"
              actions={[
                <Button key="detail" type="link" icon={<FileTextOutlined />} onClick={() => setSelected(member)}>
                  Kỹ năng & Nhật ký ({member.total_events})
                </Button>
              ]}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar size={48} style={{ backgroundColor: member.avatarColor, fontWeight: 700 }}>
                      {member.initials}
                    </Avatar>
                    <div>
                      <Typography.Title level={5} style={{ margin: 0 }}>
                        {member.name}
                      </Typography.Title>
                      <Typography.Text type="secondary" className="text-xs">
                        {member.roleTitle}
                      </Typography.Text>
                    </div>
                  </div>
                  <StaffStatusTag code={member.status_info.code} label={member.status_info.label} />
                </div>

                <Typography.Paragraph className="text-xs text-slate-600 mb-0" ellipsis={{ rows: 2 }}>
                  {member.skill_description || member.mission}
                </Typography.Paragraph>

                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge count={member.completed_count} showZero color="#059669" overflowCount={999}>
                    <Tag color="green">Hoàn thành</Tag>
                  </Badge>
                  <Badge count={member.failed_count} showZero color="#dc2626" overflowCount={999}>
                    <Tag color="red">Thất bại</Tag>
                  </Badge>
                  <Badge count={member.skipped_count} showZero color="#7c3aed" overflowCount={999}>
                    <Tag color="purple">Bỏ qua</Tag>
                  </Badge>
                  <Tag color={member.has_independent_subagent_proof ? 'blue' : 'default'}>
                    {member.execution_mode_label || 'Chưa có lượt chạy'}
                  </Tag>
                </div>

                <div className="bg-slate-50 rounded-lg p-2.5 text-xs space-y-1">
                  <div className="font-medium text-slate-700">Nhiệm vụ gần nhất:</div>
                  {member.latest_task ? (
                    <>
                      <div className="text-slate-600">{member.latest_task.summary}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        Bắt đầu: {member.started_at || 'N/A'}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        Kết thúc: {member.ended_at || 'Chưa kết thúc'} · {member.latest_task.run_id}
                      </div>
                      {member.latest_error && (
                        <div className="text-[11px] text-red-600">Lỗi: {member.latest_error}</div>
                      )}
                    </>
                  ) : (
                    <div className="text-slate-400">Chưa có nhiệm vụ được ghi nhận</div>
                  )}
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-700 mb-1">Sản phẩm đã tạo:</div>
                  {member.created_files.length === 0 ? (
                    <span className="text-xs text-slate-400">Chưa có dữ liệu</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {member.created_files.slice(0, 4).map((f) => (
                        <Tag key={f} className="font-mono text-[11px]">
                          {f}
                        </Tag>
                      ))}
                      {member.created_files.length > 4 && <Tag>+{member.created_files.length - 4} file</Tag>}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      <Card title={`Activity Timeline toàn phòng (${timeline.length} sự kiện gần nhất)`}>
        {timeline.length === 0 ? (
          <Empty description="Chưa có nhật ký hoạt động" />
        ) : (
          <Timeline
            items={timeline.slice(0, 20).map((ev) => ({
              color: ev.status === 'completed' ? 'green' : ev.status === 'failed' ? 'red' : ev.status === 'running' ? 'blue' : 'gray',
              children: (
                <div className="text-xs">
                  <span className="font-semibold text-slate-800">{ev.staff}</span>{' '}
                  <Tag>{ev.status}</Tag>
                  <Tag color={ev.agent_conversation_id ? 'blue' : 'default'}>
                    {ev.agent_conversation_id ? `Subagent ${ev.agent_conversation_id.slice(0, 8)}` : ev.execution_mode}
                  </Tag>
                  <div className="text-slate-600 mt-0.5">{ev.summary}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {ev.timestamp} · {ev.run_id} / {ev.task_id}
                  </div>
                </div>
              )
            }))}
          />
        )}
      </Card>

      <Drawer
        width={760}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.name} — ${selected.roleTitle}` : ''}
      >
        {selected && (
          <div className="space-y-6">
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Kỹ năng">{selected.skill_name}</Descriptions.Item>
              <Descriptions.Item label="File SKILL.md">
                <code>{selected.skill_path}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Chế độ thực thi gần nhất">{selected.execution_mode_label}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái theo nhật ký">
                <StaffStatusTag code={selected.status_info.code} label={selected.status_info.label} />
              </Descriptions.Item>
              <Descriptions.Item label="Nhiệm vụ">
                <div className="whitespace-pre-wrap text-xs">{selected.mission || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Phạm vi quyền hạn">
                <div className="whitespace-pre-wrap text-xs">{selected.permissions || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Dữ liệu đầu vào">
                <div className="whitespace-pre-wrap text-xs">{selected.inputs || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Định dạng đầu ra">
                <div className="whitespace-pre-wrap text-xs">{selected.outputs_spec || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Công cụ được phép">
                <div className="whitespace-pre-wrap text-xs">{selected.tools || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Tiêu chí hoàn thành">
                <div className="whitespace-pre-wrap text-xs">{selected.completion_criteria || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Quy trình bàn giao">
                <div className="whitespace-pre-wrap text-xs">{selected.handoff || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
              <Descriptions.Item label="Xử lý lỗi">
                <div className="whitespace-pre-wrap text-xs">{selected.error_handling || 'Chưa có dữ liệu'}</div>
              </Descriptions.Item>
            </Descriptions>

            <div>
              <Typography.Title level={5} className="flex items-center gap-2">
                <HistoryOutlined /> Lịch sử nhiệm vụ ({selected.history.length} sự kiện)
              </Typography.Title>
              {selected.history.length === 0 ? (
                <Empty description="Chưa có lịch sử hoạt động" />
              ) : (
                <Table<ActivityEvent>
                  rowKey={(r) => `${r.run_id}-${r.task_id}-${r.timestamp}-${r.status}`}
                  size="small"
                  pagination={{ pageSize: 8 }}
                  dataSource={selected.history}
                  columns={[
                    { title: 'Thời gian', dataIndex: 'timestamp', width: 185, render: (v) => <span className="font-mono text-xs">{v}</span> },
                    { title: 'Run / Task', render: (_, r) => <span className="font-mono text-xs">{r.run_id} / {r.task_id}</span> },
                    { title: 'Trạng thái', dataIndex: 'status', width: 100, render: (s) => <Tag>{s}</Tag> },
                    {
                      title: 'Chế độ',
                      render: (_, r) => (
                        <span className="text-xs">
                          {r.execution_mode}
                          {r.agent_conversation_id ? ` (${r.agent_conversation_id.slice(0, 8)})` : ''}
                        </span>
                      )
                    },
                    { title: 'Chi tiết', dataIndex: 'summary' }
                  ]}
                />
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
