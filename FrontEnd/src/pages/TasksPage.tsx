import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message
} from 'antd';
import {
  PlusOutlined,
  CopyOutlined,
  SyncOutlined,
  EyeOutlined,
  FileTextOutlined,
  FolderOpenOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { ActivityEvent, FanpageConfig, MarketingTask, TopicItem } from '../types';

interface TasksPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

export const TasksPage: React.FC<TasksPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [tasks, setTasks] = useState<MarketingTask[]>([]);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [promptTask, setPromptTask] = useState<MarketingTask | null>(null);
  const [progressTask, setProgressTask] = useState<MarketingTask | null>(null);
  const [reportTask, setReportTask] = useState<MarketingTask | null>(null);
  const [form] = Form.useForm();
  const navigate = useNavigate();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, fpRes, topRes, teamRes] = await Promise.all([
        api.getTasks(),
        api.getFanpages(),
        api.getTopics(),
        api.getTeam()
      ]);
      setTasks(tRes.tasks);
      setFanpages(fpRes.fanpages.filter((f) => f.status !== 'inactive'));
      setTopics(topRes.topics);
      const allEv = teamRes.staff.flatMap((s) => s.history);
      setActivities(allEv);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải danh sách nhiệm vụ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const handleCreateTask = async () => {
    try {
      const vals = await form.validateFields();
      setCreating(true);
      const [fromD, toD] = vals.date_range as [dayjs.Dayjs, dayjs.Dayjs];
      const { task } = await api.createTask({
        title: vals.title,
        page_ids: vals.page_ids,
        goal: vals.goal,
        topics: vals.topics,
        post_count: Number(vals.post_count),
        date_from: fromD.format('YYYY-MM-DD'),
        date_to: toD.format('YYYY-MM-DD'),
        formats: vals.formats,
        visual_requirement: vals.visual_requirement,
        video_requirement: vals.video_requirement,
        writing_style: vals.writing_style,
        extra_notes: vals.extra_notes
      });
      message.success(`Đã tạo nhiệm vụ ${task.task_id}`);
      setCreateOpen(false);
      form.resetFields();
      setPromptTask(task);
      await loadData();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyPrompt = async (task: MarketingTask) => {
    try {
      await navigator.clipboard.writeText(task.prompt_text);
      await api.markTaskPromptCopied(task.task_id);
      message.success(`Đã sao chép Prompt cho nhiệm vụ ${task.task_id}. Hãy dán vào Antigravity để thực thi!`);
      await loadData();
    } catch {
      message.warning('Không truy cập được clipboard tự động; vui lòng sao chép thủ công trong khung Prompt.');
      setPromptTask(task);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const { report } = await api.syncV1();
      if (report.tasks_completed.length > 0) {
        message.success(`Đã đồng bộ và hoàn tất ${report.tasks_completed.length} nhiệm vụ có kết quả xác thực!`);
      } else {
        message.info(`Đã đồng bộ ${report.imported_runs.length} run từ output/. Chưa có run mới khớp Task ID đang mở.`);
      }
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi đồng bộ');
    } finally {
      setSyncing(false);
    }
  };

  const getTaskActivities = (task: MarketingTask) => {
    const targetRun = task.linked_run_id || task.run_id;
    return activities.filter((a) => a.run_id === targetRun || a.task_id === task.task_id);
  };

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Quy trình giao việc không dùng API trả phí: Website tạo Brief & Prompt → Antigravity thực thi → Đồng bộ kết quả từ output/"
        description="Hệ thống tuyệt đối không giả lập gọi AI. Một nhiệm vụ chỉ chuyển sang Hoàn thành khi tìm thấy thư mục output/<run-id>/ tương ứng và vượt qua validator V1."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Typography.Title level={5} style={{ margin: 0 }}>
            Danh sách Nhiệm vụ Marketing ({tasks.length})
          </Typography.Title>
          <Space>
            <Button icon={<SyncOutlined spin={syncing} />} loading={syncing} onClick={handleSync}>
              Đồng bộ kết quả
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                form.setFieldsValue({
                  post_count: 3,
                  date_range: [dayjs().add(1, 'day'), dayjs().add(7, 'day')],
                  formats: ['caption', 'poster']
                });
                setCreateOpen(true);
              }}
            >
              Tạo nhiệm vụ
            </Button>
          </Space>
        </div>

        <Table<MarketingTask>
          rowKey="task_id"
          loading={loading}
          dataSource={tasks}
          locale={{ emptyText: 'Chưa có nhiệm vụ nào được tạo trong V2. Bấm "Tạo nhiệm vụ" để xuất Prompt cho Antigravity.' }}
          scroll={{ x: 1000 }}
          columns={[
            {
              title: 'Task ID / Run mục tiêu',
              render: (_, t) => (
                <div>
                  <div className="font-mono font-semibold text-xs text-slate-800">{t.task_id}</div>
                  <div className="font-mono text-[11px] text-slate-400">{t.linked_run_id || t.run_id}</div>
                </div>
              )
            },
            {
              title: 'Tên nhiệm vụ & Mục tiêu',
              render: (_, t) => (
                <div>
                  <div className="font-medium text-slate-800">{t.title}</div>
                  <div className="text-xs text-slate-500">{t.goal}</div>
                </div>
              )
            },
            {
              title: 'Fanpage & Chủ đề',
              render: (_, t) => (
                <div className="space-y-1">
                  <Space wrap size={[4, 4]}>
                    {t.page_ids.map((p) => (
                      <Tag key={p} color="blue">
                        {p}
                      </Tag>
                    ))}
                  </Space>
                  <Space wrap size={[4, 4]}>
                    {t.topics.map((tp) => (
                      <Tag key={tp} color="orange">
                        {tp}
                      </Tag>
                    ))}
                  </Space>
                </div>
              )
            },
            {
              title: 'Số bài / Thời gian',
              render: (_, t) => (
                <div className="text-xs">
                  <div className="font-semibold">{t.post_count} bài</div>
                  <div className="text-slate-500">
                    {t.date_from} → {t.date_to}
                  </div>
                </div>
              )
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              width: 145,
              render: (s: string) =>
                s === 'completed' ? (
                  <Tag color="success">Hoàn thành (Đã kiểm)</Tag>
                ) : s === 'prompt_copied' ? (
                  <Tag color="processing">Đã sao chép Prompt</Tag>
                ) : (
                  <Tag color="default">Đã tạo Brief</Tag>
                )
            },
            {
              title: 'Thao tác',
              width: 320,
              render: (_, t) => (
                <Space wrap size="small">
                  <Button size="small" type="primary" ghost icon={<CopyOutlined />} onClick={() => handleCopyPrompt(t)}>
                    Sao chép Prompt
                  </Button>
                  <Button size="small" icon={<EyeOutlined />} onClick={() => setProgressTask(t)}>
                    Xem tiến độ
                  </Button>
                  <Button size="small" icon={<FileTextOutlined />} disabled={!t.linked_run} onClick={() => setReportTask(t)}>
                    Xem báo cáo
                  </Button>
                  <Button
                    size="small"
                    icon={<FolderOpenOutlined />}
                    disabled={!t.linked_run}
                    onClick={() => navigate('/content')}
                  >
                    Xem sản phẩm đầu ra
                  </Button>
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Modal
        width={760}
        open={createOpen}
        title="Tạo nhiệm vụ cho phòng Marketing AI"
        onCancel={() => setCreateOpen(false)}
        onOk={handleCreateTask}
        confirmLoading={creating}
        okText="Tạo nhiệm vụ & Sinh Prompt"
      >
        <Form form={form} layout="vertical" size="small">
          <Form.Item name="title" label="Tên nhiệm vụ" rules={[{ required: true, message: 'Nhập tên nhiệm vụ' }]}>
            <Input placeholder="vd: Kế hoạch Marketing 7 ngày cho 3 Fanpage" />
          </Form.Item>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item name="page_ids" label="Fanpage thực hiện (chọn 1 hoặc nhiều)" rules={[{ required: true }]}>
              <Select
                mode="multiple"
                placeholder="Chọn Fanpage"
                options={fanpages.map((fp) => ({ value: fp.id, label: `${fp.name} (${fp.id})` }))}
              />
            </Form.Item>
            <Form.Item name="topics" label="Chủ đề" rules={[{ required: true }]}>
              <Select mode="multiple" options={topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))} />
            </Form.Item>
          </div>
          <Form.Item name="goal" label="Mục tiêu Marketing" rules={[{ required: true }]}>
            <Input.TextArea rows={2} placeholder="vd: Ưu tiên nội dung tăng tương tác và quảng cáo dịch vụ Internet gia đình" />
          </Form.Item>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4">
            <Form.Item name="post_count" label="Số lượng bài viết" rules={[{ required: true }]}>
              <InputNumber min={1} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="date_range" label="Khoảng thời gian" rules={[{ required: true }]}>
              <DatePicker.RangePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="formats" label="Định dạng nội dung" rules={[{ required: true }]}>
              <Select
                mode="multiple"
                options={[
                  { value: 'caption', label: 'Caption Facebook' },
                  { value: 'poster', label: 'Poster 1080×1080' },
                  { value: 'video_script', label: 'Kịch bản video ngắn' }
                ]}
              />
            </Form.Item>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item name="visual_requirement" label="Yêu cầu hình ảnh">
              <Input placeholder="vd: Poster cam FPT 1080×1080, không logo chưa cấp quyền" />
            </Form.Item>
            <Form.Item name="video_requirement" label="Yêu cầu video">
              <Input placeholder="vd: 1 kịch bản Reels 30s hoặc Không yêu cầu" />
            </Form.Item>
          </div>
          <Form.Item name="writing_style" label="Phong cách viết">
            <Input placeholder="vd: Thân thiện, rõ ràng, không dùng Markdown in đậm" />
          </Form.Item>
          <Form.Item name="extra_notes" label="Yêu cầu bổ sung">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        width={760}
        open={Boolean(promptTask)}
        title={`Prompt Antigravity — ${promptTask?.task_id}`}
        onCancel={() => setPromptTask(null)}
        footer={[
          <Button key="close" onClick={() => setPromptTask(null)}>
            Đóng
          </Button>,
          promptTask && (
            <Button key="copy" type="primary" icon={<CopyOutlined />} onClick={() => handleCopyPrompt(promptTask)}>
              Sao chép Prompt
            </Button>
          )
        ]}
      >
        {promptTask && (
          <div className="space-y-3">
            <Alert
              type="success"
              message="Bước tiếp theo: Dán Prompt bên dưới vào Antigravity, sau đó bấm 'Đồng bộ kết quả' khi hoàn tất."
            />
            <Input.TextArea rows={14} readOnly value={promptTask.prompt_text} className="font-mono text-xs" />
          </div>
        )}
      </Modal>

      <Drawer
        width={720}
        open={Boolean(progressTask)}
        onClose={() => setProgressTask(null)}
        title={`Tiến độ nhiệm vụ: ${progressTask?.task_id}`}
      >
        {progressTask && (
          <div className="space-y-4">
            <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1">
              <div>
                <strong>Run ID mục tiêu:</strong> <code>{progressTask.linked_run_id || progressTask.run_id}</code>
              </div>
              <div>
                <strong>Trạng thái hiện tại:</strong> {progressTask.status}
              </div>
              <div>
                <strong>Prompt đã tạo:</strong>
                <pre className="mt-2 whitespace-pre-wrap bg-white p-2 rounded border border-slate-200 text-[11px]">
                  {progressTask.prompt_text}
                </pre>
              </div>
            </div>
            <Typography.Title level={5}>Sự kiện nhật ký khớp với nhiệm vụ</Typography.Title>
            {getTaskActivities(progressTask).length === 0 ? (
              <Empty description="Chưa có dữ liệu chạy thực tế trong output/ cho Task ID này." />
            ) : (
              <Table<ActivityEvent>
                rowKey={(r) => `${r.run_id}-${r.task_id}-${r.timestamp}-${r.status}`}
                size="small"
                dataSource={getTaskActivities(progressTask)}
                columns={[
                  { title: 'Thời gian', dataIndex: 'timestamp', render: (v) => <span className="font-mono text-xs">{v}</span> },
                  { title: 'Nhân viên', dataIndex: 'staff' },
                  { title: 'Trạng thái', dataIndex: 'status', render: (s) => <Tag>{s}</Tag> },
                  { title: 'Nội dung', dataIndex: 'summary' }
                ]}
              />
            )}
          </div>
        )}
      </Drawer>

      <Drawer
        width={780}
        open={Boolean(reportTask)}
        onClose={() => setReportTask(null)}
        title={`Báo cáo & Đầu ra: ${reportTask?.linked_run?.run_id ?? ''}`}
      >
        {reportTask?.linked_run && (
          <Tabs
            items={[
              {
                key: 'report',
                label: 'report.md',
                children: <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded">{reportTask.linked_run.report_md || 'Chưa có dữ liệu'}</pre>
              },
              {
                key: 'review',
                label: 'review.md',
                children: <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded">{reportTask.linked_run.review_md || 'Chưa có dữ liệu'}</pre>
              },
              {
                key: 'calendar',
                label: 'calendar.md',
                children: <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded">{reportTask.linked_run.calendar_md || 'Chưa có dữ liệu'}</pre>
              },
              {
                key: 'research',
                label: 'research.md',
                children: <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded">{reportTask.linked_run.research_md || 'Chưa có dữ liệu'}</pre>
              }
            ]}
          />
        )}
      </Drawer>
    </div>
  );
};
