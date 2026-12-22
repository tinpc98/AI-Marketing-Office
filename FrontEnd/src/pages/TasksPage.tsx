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
  FolderOpenOutlined,
  AppstoreAddOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { ActivityEvent, ContentCategoryItem, FanpageConfig, MarketingTask, TopicItem } from '../types';
import { JobStatusTag } from '../components/StatusTag';

interface TasksPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

export const TasksPage: React.FC<TasksPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [tasks, setTasks] = useState<MarketingTask[]>([]);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [contentCategories, setContentCategories] = useState<ContentCategoryItem[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [promptTask, setPromptTask] = useState<MarketingTask | null>(null);
  const [progressTask, setProgressTask] = useState<MarketingTask | null>(null);
  const [reportTask, setReportTask] = useState<MarketingTask | null>(null);
  const [form] = Form.useForm();
  const [batchForm] = Form.useForm();
  const navigate = useNavigate();

  const batchPages = Form.useWatch('page_ids', batchForm) as string[] | undefined;
  const batchPerDay = (Form.useWatch('posts_per_day', batchForm) as number | undefined) ?? 3;
  const batchDays = (Form.useWatch('days', batchForm) as number | undefined) ?? 7;
  const batchCap = (Form.useWatch('max_posts_per_batch', batchForm) as number | undefined) ?? 3;

  const totalPlanned = (batchPages?.length ?? 0) * batchPerDay * batchDays;
  const estimatedBatches = (batchPages?.length ?? 0) * Math.ceil((batchPerDay * batchDays) / Math.max(batchCap, 1));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, fpRes, topRes, categoryRes, teamRes] = await Promise.all([
        api.getTasks(),
        api.getFanpages(),
        api.getTopics(),
        api.getContentCategories(),
        api.getTeam()
      ]);
      setTasks(tRes.tasks);
      setFanpages(fpRes.fanpages.filter((f) => f.status !== 'inactive'));
      setTopics(topRes.topics);
      setContentCategories(categoryRes.categories.filter((category) => category.status !== 'inactive'));
      setActivities(teamRes.staff.flatMap((s) => s.history));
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
        content_category_codes: vals.content_category_codes ?? [],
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

  const handleCreateBatch = async () => {
    try {
      const vals = await batchForm.validateFields();
      setCreating(true);
      const res = await api.createBatchCampaign({
        title: vals.title,
        page_ids: vals.page_ids,
        posts_per_day: Number(vals.posts_per_day),
        days: Number(vals.days),
        date_from: (vals.date_from as dayjs.Dayjs).format('YYYY-MM-DD'),
        content_mix: {
          news: Number(vals.mix_news ?? 30),
          evergreen: Number(vals.mix_evergreen ?? 40),
          promo: Number(vals.mix_promo ?? 30)
        },
        content_category_codes: vals.content_category_codes ?? [],
        visual_requirement: vals.visual_requirement,
        video_requirement: vals.video_requirement,
        max_posts_per_batch: Number(vals.max_posts_per_batch ?? 3)
      });
      message.success(
        `Đã lập kế hoạch ${res.total_planned_posts} bài và tách thành ${res.batches_created} batch an toàn (chờ xác nhận chạy từng batch).`
      );
      setBatchOpen(false);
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
      message.success(`Đã sao chép Prompt cho nhiệm vụ ${task.task_id}.`);
      await loadData();
    } catch {
      message.warning('Không truy cập được clipboard tự động; vui lòng sao chép thủ công.');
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
        message.info(`Đã đồng bộ ${report.imported_runs.length} run từ output/.`);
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
        message="Quản lý nhiệm vụ & Sản xuất hàng loạt theo Batch an toàn"
        description="Các chiến dịch lớn (ví dụ 10 Fanpage × 3 bài/ngày × 7 ngày = 210 bài) tự động chia thành các batch nhỏ (mặc định 1 Fanpage, tối đa 3 bài/batch) và không bao giờ chạy 210 bài trong một lượt. Tin tức chưa xảy ra chỉ lập kế hoạch dự kiến."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Typography.Title level={5} style={{ margin: 0 }}>
            Danh sách Nhiệm vụ Marketing ({tasks.length})
          </Typography.Title>
          <Space wrap>
            <Button icon={<SyncOutlined spin={syncing} />} loading={syncing} onClick={handleSync}>
              Đồng bộ kết quả
            </Button>
            <Button
              icon={<AppstoreAddOutlined />}
              onClick={() => {
                batchForm.setFieldsValue({
                  posts_per_day: 3,
                  days: 7,
                  date_from: dayjs().add(1, 'day'),
                  mix_news: 30,
                  mix_evergreen: 40,
                  mix_promo: 30,
                  max_posts_per_batch: 3
                });
                setBatchOpen(true);
              }}
            >
              Lập chiến dịch Batch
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
          pagination={{ pageSize: 10 }}
          locale={{ emptyText: 'Chưa có nhiệm vụ nào được tạo. Bấm "Tạo nhiệm vụ" hoặc "Lập chiến dịch Batch".' }}
          scroll={{ x: 1080 }}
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
              width: 170,
              render: (_, t) => (
                <div className="space-y-1">
                  <div>
                    {t.status === 'completed' ? (
                      <Tag color="success">Hoàn thành (Đã kiểm)</Tag>
                    ) : t.status === 'prompt_copied' ? (
                      <Tag color="processing">Đã sao chép Prompt</Tag>
                    ) : (
                      <Tag color="default">Đã tạo Brief</Tag>
                    )}
                  </div>
                  {t.job && <JobStatusTag status={t.job.status} />}
                </div>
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
          <Form.Item name="content_category_codes" label="Nhóm nội dung">
            <Select
              mode="multiple"
              allowClear
              placeholder="Để trống nếu muốn AI tự phân bổ"
              options={contentCategories.map((category) => ({ value: category.code, label: category.label }))}
            />
          </Form.Item>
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
        open={batchOpen}
        title="Lập chiến dịch sản xuất hàng loạt (Tự động chia Batch nhỏ)"
        onCancel={() => setBatchOpen(false)}
        onOk={handleCreateBatch}
        confirmLoading={creating}
        okText="Chia Batch & Tạo Hàng đợi"
      >
        <Form form={batchForm} layout="vertical" size="small">
          <Alert
            type="warning"
            showIcon
            className="mb-3"
            message={`Dự kiến tổng: ${batchPages?.length ?? 0} Fanpage × ${batchPerDay} bài/ngày × ${batchDays} ngày = ${totalPlanned} bài → Chia thành ${estimatedBatches} batch (tối đa ${batchCap} bài/batch).`}
          />
          <Form.Item name="title" label="Tên chiến dịch" rules={[{ required: true }]}>
            <Input placeholder="vd: Chiến dịch tháng 12 cho hệ thống Fanpage" />
          </Form.Item>
          <Form.Item name="page_ids" label="Chọn các Fanpage" rules={[{ required: true }]}>
            <Select mode="multiple" options={fanpages.map((fp) => ({ value: fp.id, label: `${fp.name} (${fp.id})` }))} />
          </Form.Item>
          <Form.Item name="content_category_codes" label="Nhóm nội dung cho các batch">
            <Select
              mode="multiple"
              allowClear
              placeholder="Để trống nếu muốn AI tự phân bổ"
              options={contentCategories.map((category) => ({ value: category.code, label: category.label }))}
            />
          </Form.Item>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-3">
            <Form.Item name="posts_per_day" label="Số bài / ngày" rules={[{ required: true }]}>
              <InputNumber min={1} max={10} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="days" label="Số ngày" rules={[{ required: true }]}>
              <InputNumber min={1} max={30} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="date_from" label="Ngày bắt đầu" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="max_posts_per_batch" label="Tối đa bài / batch" rules={[{ required: true }]}>
              <InputNumber min={1} max={10} style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <div className="grid grid-cols-3 gap-x-3">
            <Form.Item name="mix_news" label="Tin tức (%)">
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="mix_evergreen" label="Tương tác (%)">
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="mix_promo" label="Quảng cáo (%)">
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
            <Form.Item name="visual_requirement" label="Yêu cầu thiết kế">
              <Input placeholder="Poster 1080×1080 đúng nhận diện" />
            </Form.Item>
            <Form.Item name="video_requirement" label="Yêu cầu video">
              <Input placeholder="Để trống nếu không yêu cầu video" />
            </Form.Item>
          </div>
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
            <Alert type="success" message="Bước tiếp theo: Dán Prompt vào Antigravity hoặc xác nhận chạy qua Hàng đợi AI." />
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
