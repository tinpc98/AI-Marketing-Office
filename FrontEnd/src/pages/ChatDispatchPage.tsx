import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
  message
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  PlayCircleOutlined,
  RedoOutlined,
  SendOutlined,
  SyncOutlined,
  FileTextOutlined,
  PaperClipOutlined,
  PauseCircleOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { api } from '../api/client';
import type {
  ChatDispatchMessage,
  ContentCategoryItem,
  ExecutionJob,
  FanpageConfig,
  MediaItem,
  ProviderHealth,
  PostRecord,
  TopicItem
} from '../types';
import { JobStatusTag } from '../components/StatusTag';

dayjs.extend(utc);
dayjs.extend(timezone);
const vietnamNow = () => dayjs().tz('Asia/Ho_Chi_Minh');

interface ChatDispatchPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

const SAMPLE_REQUESTS = [
  'Viết 3 bài quảng cáo Internet FPT cho gia đình (không bịa giá/khuyến mại)',
  'Lên kế hoạch nội dung 7 ngày cho Fanpage bóng đá',
  'Tạo bài đăng kết quả bóng đá mới nhất có nguồn kiểm chứng',
  'Viết kịch bản video quảng cáo 30 giây cho Internet FPT',
  'Tạo 10 ý tưởng bài viết tăng tương tác người hâm mộ bóng đá'
];

export const ChatDispatchPage: React.FC<ChatDispatchPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [providers, setProviders] = useState<ProviderHealth[]>([]);
  const [jobs, setJobs] = useState<ExecutionJob[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [history, setHistory] = useState<ChatDispatchMessage[]>([]);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [contentCategories, setContentCategories] = useState<ContentCategoryItem[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [scheduledFor, setScheduledFor] = useState<dayjs.Dayjs | null>(vietnamNow().add(10, 'minute'));

  const [previewData, setPreviewData] = useState<{ task_id: string; prompt: string; job: ExecutionJob } | null>(null);
  const [logJob, setLogJob] = useState<ExecutionJob | null>(null);
  const [form] = Form.useForm();

  const loadAll = useCallback(async () => {
    try {
      const [pRes, jRes, hRes, fpRes, tRes, categoryRes, mRes, postRes] = await Promise.all([
        api.getProviders(),
        api.getJobs(),
        api.getChatHistory(),
        api.getFanpages(),
        api.getTopics(),
        api.getContentCategories(),
        api.getMedia(),
        api.getPosts()
      ]);
      setProviders(pRes.providers);
      if (!form.isFieldTouched('provider_id')) {
        const codex = pRes.providers.find((provider) => provider.provider_id === 'codex_cli' && provider.ready);
        const manual = pRes.providers.find((provider) => provider.provider_id === 'manual_antigravity');
        const fallback = pRes.providers.find((provider) => provider.ready) ?? pRes.providers[0];
        form.setFieldValue('provider_id', codex?.provider_id ?? manual?.provider_id ?? fallback?.provider_id);
      }
      setJobs(jRes.jobs);
      setPosts(postRes.posts);
      setHistory(hRes.messages);
      setFanpages(fpRes.fanpages.filter((f) => f.status !== 'inactive'));
      setTopics(tRes.topics);
      setContentCategories(categoryRes.categories.filter((category) => category.status !== 'inactive'));
      setMedia(mRes.media);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải trung tâm giao việc');
    } finally {
      setLoading(false);
    }
  }, [form]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshSignal]);

  // Controlled SSE stream for real-time job/log updates
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('sse') === '0') return;
    const es = new EventSource('/api/execution/stream');
    const refresh = () => {
      void loadAll();
      onDataChanged();
    };
    es.addEventListener('job_updated', refresh);
    es.addEventListener('execution_log', refresh);
    es.addEventListener('activity_updated', refresh);
    return () => {
      es.close();
    };
  }, [loadAll, onDataChanged]);

  const handleSubmitChat = async (confirmImmediately: boolean) => {
    try {
      const vals = await form.validateFields();
      setSubmitting(true);
      const [fromD, toD] = (vals.date_range as [dayjs.Dayjs, dayjs.Dayjs] | undefined) ?? [
        dayjs().add(1, 'day'),
        dayjs().add(3, 'day')
      ];
      const attachments = ((vals.attachment_ids as string[]) ?? []).map((id) => {
        const m = media.find((it) => it.id === id);
        return { id, title: m?.title ?? id };
      });

      const res = await api.submitChatDispatch({
        request_text: vals.request_text,
        page_ids: vals.page_ids,
        topics: vals.topics,
        content_category_codes: vals.content_category_codes ?? [],
        post_count: Number(vals.post_count),
        date_from: fromD.format('YYYY-MM-DD'),
        date_to: toD.format('YYYY-MM-DD'),
        formats: vals.formats,
        visual_requirement: vals.visual_requirement,
        video_requirement: vals.video_requirement,
        writing_style: vals.writing_style,
        attachments,
        provider_id: vals.provider_id,
        confirm_immediately: confirmImmediately
      });

      message.success(
        confirmImmediately
          ? `Đã khởi chạy hàng đợi cho ${res.job.job_id}`
          : `Đã tạo kế hoạch ${res.task.task_id}. Hãy xem trước Prompt và xác nhận chạy.`
      );
      setScheduledFor(vietnamNow().add(10, 'minute'));
      setPreviewData({ task_id: res.task.task_id, prompt: res.task.prompt_text, job: res.job });
      await loadAll();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPrompt = async (promptText: string, taskId?: string) => {
    try {
      await navigator.clipboard.writeText(promptText);
      if (taskId) await api.markTaskPromptCopied(taskId);
      message.success('Đã sao chép Prompt.');
      await loadAll();
    } catch {
      message.warning('Không truy cập được clipboard tự động.');
    }
  };

  const handleConfirmJob = async (jobId: string) => {
    try {
      await api.confirmJob(jobId);
      message.success(`Đã đưa tác vụ ${jobId} vào hàng đợi thực thi.`);
      await loadAll();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể xác nhận tác vụ');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      await api.cancelJob(jobId);
      message.info(`Đã hủy tác vụ ${jobId}.`);
      await loadAll();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể hủy tác vụ');
    }
  };

  const handleScheduleJob = async (jobId: string) => {
    if (!scheduledFor) {
      message.error('Chọn thời điểm chạy theo giờ Việt Nam.');
      return;
    }
    try {
      const value = scheduledFor.tz('Asia/Ho_Chi_Minh').format('YYYY-MM-DDTHH:mm:ssZ');
      const { job } = await api.scheduleJob(jobId, value);
      message.success(`Đã lưu lịch chạy AI một lần: ${new Date(job.scheduled_for ?? value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}. Facebook không được gọi.`);
      setPreviewData(null);
      await loadAll();
      onDataChanged();
    } catch (err) { message.error(err instanceof Error ? err.message : 'Không đặt lịch chạy AI được'); }
  };

  const handlePauseJob = async (jobId: string) => {
    try {
      await api.pauseJob(jobId);
      message.info('Đã yêu cầu tạm dừng; tác vụ sẽ dừng an toàn sau bước Agent đang chạy.');
      await loadAll();
    } catch (err) { message.error(err instanceof Error ? err.message : 'Không tạm dừng được tác vụ'); }
  };

  const handleResumeJob = async (jobId: string) => {
    try {
      await api.resumeJob(jobId);
      message.success('Đã tiếp tục nhiệm vụ.');
      await loadAll();
    } catch (err) { message.error(err instanceof Error ? err.message : 'Không tiếp tục được tác vụ'); }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      await api.retryJob(jobId);
      message.success(`Đã đưa tác vụ ${jobId} vào hàng đợi chạy lại.`);
      await loadAll();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể chạy lại tác vụ');
    }
  };

  const handleSyncNow = async () => {
    try {
      const { report } = await api.syncV1();
      message.success(`Đồng bộ V1 xong: +${report.posts_added} bài mới, ${report.tasks_completed.length} nhiệm vụ hoàn thành.`);
      await loadAll();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi đồng bộ');
    }
  };

  const logRunPosts = logJob ? posts.filter((post) => post.run_id === logJob.run_id) : [];
  const logRunMedia = logJob ? media.filter((item) => item.run_id === logJob.run_id) : [];

  if (loading) {
    return (
      <Card>
        <Skeleton active paragraph={{ rows: 10 }} />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Alert
        type="info"
        showIcon
        message="Giao việc cho Trưởng phòng Marketing (Minh) — Không dùng API AI trả phí, không phản hồi AI giả"
        description="Codex CLI được chọn mặc định khi đã sẵn sàng và chỉ chạy sau khi bạn bấm xác nhận. Nếu chưa sẵn sàng, có thể dùng chế độ Prompt thủ công. Mỗi thời điểm hàng đợi chạy tối đa 1 tác vụ."
      />

      <Row gutter={[16, 16]}>
        {providers.map((p) => (
          <Col xs={24} md={12} key={p.provider_id}>
            <Card size="small">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-slate-800">{p.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {p.version ? `Phiên bản: ${p.version} · ` : ''}
                    {p.auth_status || p.status_label}
                  </div>
                </div>
                <Tag color={p.ready ? 'success' : 'warning'}>{p.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}</Tag>
              </div>
              <div className="text-xs text-slate-600 mt-2">{p.guidance || p.notes}</div>
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <Card title="Soạn yêu cầu giao việc cho Trưởng phòng Marketing (Minh)">
            <div className="mb-3">
              <Typography.Text type="secondary" className="text-xs block mb-1.5">
                Gợi ý mẫu nhanh:
              </Typography.Text>
              <Space wrap size={[6, 6]}>
                {SAMPLE_REQUESTS.map((sample) => (
                  <Button
                    key={sample}
                    size="small"
                    onClick={() => form.setFieldValue('request_text', sample)}
                  >
                    {sample}
                  </Button>
                ))}
              </Space>
            </div>

            <Form
              form={form}
              layout="vertical"
              size="small"
              initialValues={{
                post_count: 3,
                topics: ['football'],
                formats: ['caption', 'poster'],
                provider_id: 'codex_cli',
                date_range: [dayjs().add(1, 'day'), dayjs().add(3, 'day')]
              }}
            >
              <Form.Item
                name="request_text"
                label="Yêu cầu bằng tiếng Việt"
                rules={[{ required: true, message: 'Vui lòng nhập yêu cầu giao việc' }]}
              >
                <Input.TextArea rows={3} placeholder="Nhập yêu cầu cụ thể cho Trưởng phòng Marketing Minh..." />
              </Form.Item>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                <Form.Item name="page_ids" label="Fanpage thực hiện (1 hoặc nhiều)" rules={[{ required: true, message: 'Chọn ít nhất 1 Fanpage' }]}>
                  <Select
                    mode="multiple"
                    placeholder="Chọn Fanpage"
                    options={fanpages.map((fp) => ({ value: fp.id, label: `${fp.name} (${fp.id})` }))}
                  />
                </Form.Item>
                <Form.Item name="topics" label="Loại chủ đề" rules={[{ required: true }]}>
                  <Select mode="multiple" options={topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))} />
                </Form.Item>
                <Form.Item name="content_category_codes" label="Nhóm nội dung">
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder="Để trống nếu muốn AI tự chọn"
                    options={contentCategories.map((category) => ({ value: category.code, label: category.label }))}
                  />
                </Form.Item>
                <Form.Item name="post_count" label="Số lượng bài viết" rules={[{ required: true }]}>
                  <InputNumber min={1} max={30} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item name="date_range" label="Khoảng thời gian">
                  <DatePicker.RangePicker style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item name="formats" label="Định dạng đầu ra">
                  <Select
                    mode="multiple"
                    options={[
                      { value: 'caption', label: 'Caption Facebook' },
                      { value: 'poster', label: 'Poster 1080×1080' },
                      { value: 'video_script', label: 'Kịch bản video ngắn' }
                    ]}
                  />
                </Form.Item>
                <Form.Item name="provider_id" label="AI Provider thực thi">
                  <Select
                    options={providers.map((p) => ({
                      value: p.provider_id,
                      label: `${p.name}${p.ready ? '' : ' (Chưa sẵn sàng)'}`
                    }))}
                  />
                </Form.Item>
                <Form.Item name="visual_requirement" label="Yêu cầu hình ảnh">
                  <Input placeholder="vd: Poster cam FPT 1080×1080, không logo bản quyền" />
                </Form.Item>
                <Form.Item name="video_requirement" label="Yêu cầu kịch bản video">
                  <Input placeholder="vd: 1 kịch bản video 30s hoặc Không" />
                </Form.Item>
                <Form.Item name="attachment_ids" label="Đính kèm tài liệu / ảnh từ Kho Media" className="md:col-span-2">
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder="Chọn tài nguyên đính kèm nếu có"
                    suffixIcon={<PaperClipOutlined />}
                    options={media.map((m) => ({ value: m.id, label: `${m.title} (${m.format_type})` }))}
                  />
                </Form.Item>
              </div>

              <Space wrap>
                <Button icon={<SendOutlined />} loading={submitting} onClick={() => handleSubmitChat(false)}>
                  Tạo kế hoạch & Xem trước Prompt
                </Button>
                <Popconfirm
                  title="Xác nhận khởi chạy nhiệm vụ AI?"
                  description="Tác vụ sẽ được đưa vào hàng đợi thực thi theo Provider đã chọn."
                  onConfirm={() => handleSubmitChat(true)}
                  okText="Xác nhận chạy"
                  cancelText="Hủy"
                >
                  <Button type="primary" icon={<PlayCircleOutlined />} loading={submitting}>
                    Tạo & Xác nhận khởi chạy
                  </Button>
                </Popconfirm>
              </Space>
            </Form>
          </Card>
        </Col>

        <Col xs={24} xl={11}>
          <Card title={`Lịch sử giao việc (${history.length})`} className="h-full">
            {history.length === 0 ? (
              <Empty description="Chưa có lệnh giao việc nào từ cửa sổ trò chuyện." />
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-auto pr-1">
                {history.map((msg) => (
                  <div key={msg.id} className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-slate-800">Bạn giao cho Minh:</span>
                      <span className="font-mono text-[11px] text-slate-400">{msg.timestamp}</span>
                    </div>
                    <div className="text-sm text-slate-900 bg-white p-2.5 rounded border border-slate-100">
                      {msg.request_text}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <Space wrap size={4}>
                        <Tag color="blue">{msg.task_id}</Tag>
                        <Tag>{msg.provider_id}</Tag>
                        {msg.page_ids.map((p) => (
                          <Tag key={p} color="orange">
                            {p}
                          </Tag>
                        ))}
                      </Space>
                      <Space>
                        <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopyPrompt(msg.prompt_text, msg.task_id)}>
                          Sao chép Prompt
                        </Button>
                      </Space>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Card
        title={`Hàng đợi thực thi AI (${jobs.length} tác vụ)`}
        extra={
          <Button icon={<SyncOutlined />} onClick={handleSyncNow}>
            Đồng bộ kết quả V1
          </Button>
        }
      >
        <Table<ExecutionJob>
          rowKey="job_id"
          dataSource={jobs}
          pagination={{ pageSize: 6 }}
          scroll={{ x: 960 }}
          locale={{ emptyText: 'Hàng đợi đang trống.' }}
          columns={[
            {
              title: 'Job / Task / Run ID',
              render: (_, j) => (
                <div className="text-xs">
                  <div className="font-mono font-semibold">{j.job_id}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {j.task_id} · {j.run_id}
                  </div>
                </div>
              )
            },
            {
              title: 'Nhiệm vụ & Fanpage',
              render: (_, j) => (
                <div className="text-xs">
                  <div className="font-medium text-slate-800">{j.title}</div>
                  <Space wrap size={4} className="mt-1">
                    {j.page_ids.map((p) => (
                      <Tag key={p}>{p}</Tag>
                    ))}
                    <Tag color="orange">{j.post_count} bài</Tag>
                  </Space>
                </div>
              )
            },
            {
              title: 'Provider',
              dataIndex: 'provider_id',
              width: 150,
              render: (v) => <Tag>{v}</Tag>
            },
            {
              title: 'Trạng thái hàng đợi',
              width: 170,
              render: (_, j) => (
                <div className="space-y-1">
                  <JobStatusTag status={j.status} />
                  {j.error && <div className="text-[11px] text-red-600">{j.error}</div>}
                </div>
              )
            },
            {
              title: 'Thao tác',
              width: 300,
              render: (_, j) => (
                <Space wrap size="small">
                  {j.status === 'pending' && (
                    <Popconfirm title="Xác nhận đưa tác vụ vào hàng đợi chạy?" onConfirm={() => handleConfirmJob(j.job_id)}>
                      <Button size="small" type="primary" icon={<CheckCircleOutlined />}>
                        Xác nhận chạy
                      </Button>
                    </Popconfirm>
                  )}
                  {['failed', 'interrupted', 'rate_limited', 'cancelled', 'partially_completed'].includes(j.status) && (
                    <Popconfirm title="Xác nhận chạy lại tác vụ này?" onConfirm={() => handleRetryJob(j.job_id)}>
                      <Button size="small" type="primary" ghost icon={<RedoOutlined />}>
                        Chạy lại
                      </Button>
                    </Popconfirm>
                  )}
                  {['queued', 'running'].includes(j.status) && (
                    <Popconfirm title="Tạm dừng an toàn sau bước Agent hiện tại?" onConfirm={() => handlePauseJob(j.job_id)}>
                      <Button size="small" icon={<PauseCircleOutlined />}>Tạm dừng</Button>
                    </Popconfirm>
                  )}
                  {(j.status === 'paused' || (j.status === 'running' && j.pause_requested)) && (
                    <Button size="small" type="primary" ghost icon={<PlayCircleOutlined />} onClick={() => handleResumeJob(j.job_id)}>Tiếp tục</Button>
                  )}
                  {['queued', 'scheduled', 'running', 'paused', 'waiting_for_user'].includes(j.status) && (
                    <Popconfirm title="Hủy tác vụ này?" onConfirm={() => handleCancelJob(j.job_id)}>
                      <Button size="small" danger icon={<CloseCircleOutlined />}>
                        Hủy
                      </Button>
                    </Popconfirm>
                  )}
                  {j.prompt_text && (
                    <Button size="small" icon={<CopyOutlined />} onClick={() => handleCopyPrompt(j.prompt_text!, j.task_id)}>
                      Prompt
                    </Button>
                  )}
                  <Button size="small" icon={<FileTextOutlined />} onClick={() => setLogJob(j)}>
                    Nhật ký ({j.logs?.length ?? 0})
                  </Button>
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Modal
        width={760}
        open={Boolean(previewData)}
        title={`Xem trước kế hoạch & Prompt — ${previewData?.task_id}`}
        onCancel={() => setPreviewData(null)}
        footer={[
          previewData && previewData.job.status === 'pending' && (
            <Button
              key="confirm"
              type="primary"
              icon={<PlayCircleOutlined />}
              onClick={async () => {
                await handleConfirmJob(previewData.job.job_id);
                setPreviewData(null);
              }}
            >
              Xác nhận đưa vào hàng đợi
            </Button>
          ),
          previewData && previewData.job.status === 'pending' && (
            <Button
              key="schedule"
              onClick={() => handleScheduleJob(previewData.job.job_id)}
            >
              Đặt lịch chạy AI
            </Button>
          ),
          previewData && (
            <Button key="copy" icon={<CopyOutlined />} onClick={() => handleCopyPrompt(previewData.prompt, previewData.task_id)}>
              Sao chép Prompt
            </Button>
          ),
          <Button key="close" onClick={() => setPreviewData(null)}>
            Đóng
          </Button>
        ]}
      >
        {previewData && <Space direction="vertical" className="w-full" size="middle">
          <Alert type="warning" showIcon message="Xác nhận sử dụng hạn mức ChatGPT" description="Chạy ngay hoặc đặt lịch đều gọi Codex CLI khi bắt đầu. Chỉ chọn khi bạn muốn chạy nhiệm vụ; không dùng OpenAI API tính phí và không đăng Facebook." />
          <Space wrap>
            <Typography.Text strong>Thời điểm chạy một lần (Asia/Ho_Chi_Minh):</Typography.Text>
            <DatePicker
              showTime={{ format: 'HH:mm' }}
              format="DD/MM/YYYY HH:mm"
              value={scheduledFor}
              onChange={(value) => setScheduledFor(value ? dayjs.tz(value.format('YYYY-MM-DD HH:mm:ss'), 'Asia/Ho_Chi_Minh') : null)}
            />
          </Space>
          <Input.TextArea rows={14} readOnly value={previewData.prompt} className="font-mono text-xs" />
        </Space>}
      </Modal>

      <Drawer
        width={680}
        open={Boolean(logJob)}
        onClose={() => setLogJob(null)}
        title={`Nhật ký thực thi — ${logJob?.job_id}`}
      >
        {logJob && (
          <div className="space-y-3">
            <Alert type="info" message={`Trạng thái hiện tại: ${logJob.status}`} description={logJob.error || undefined} />
            {logJob.scheduled_for && <Alert
              type="info"
              showIcon
              message={`Lịch chạy nhiệm vụ AI: ${new Date(logJob.scheduled_for).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`}
              description="Đây là lịch chạy một lần của nhiệm vụ AI; không phải lịch đăng Facebook."
            />}
            {logJob.brief_markdown && <div>
              <Typography.Title level={5}>Kế hoạch nhiệm vụ</Typography.Title>
              <Typography.Paragraph className="rounded bg-slate-50 p-3 text-xs" style={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto' }}>
                {logJob.brief_markdown}
              </Typography.Paragraph>
            </div>}
            {logJob.revision_request && <Alert
              type="warning"
              showIcon
              message="Nội dung An yêu cầu chỉnh sửa"
              description={<Typography.Paragraph className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{logJob.revision_request}</Typography.Paragraph>}
            />}
            {logJob.agent_steps?.length ? <div>
              <Typography.Title level={5}>Tiến độ từng nhân viên</Typography.Title>
              <Table
                rowKey="step_id"
                size="small"
                pagination={false}
                dataSource={logJob.agent_steps}
                columns={[
                  { title: 'Nhân viên', dataIndex: 'staff', width: 185 },
                  { title: 'Trạng thái', dataIndex: 'status', width: 105, render: (value) => <Tag color={value === 'completed' ? 'green' : value === 'failed' ? 'red' : value === 'skipped' ? 'default' : 'blue'}>{value}</Tag> },
                  { title: 'Đầu vào / kết quả', render: (_, step) => <div className="text-xs"><div>{step.summary}</div>{step.output_files.length > 0 && <Typography.Text type="secondary">Tệp: {step.output_files.join(', ')}</Typography.Text>}</div> }
                ]}
              />
            </div> : null}
            <div>
              <Typography.Title level={5}>Content trong Kho Content</Typography.Title>
              {logRunPosts.length === 0
                ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có bài đồng bộ cho run này. Sau khi job hoàn tất, dùng ‘Đồng bộ kết quả V1’ để nạp bài vào Kho Content." />
                : <div className="space-y-2">{logRunPosts.map((post) => <Card size="small" key={post.uid}>
                    <Space wrap className="mb-2"><Tag color="blue">{post.page_name}</Tag><Tag>{post.v2_status}</Tag>
                      <Typography.Text type="secondary">Thời gian nội bộ: {new Date(post.scheduled_at ?? post.original_proposed_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</Typography.Text>
                    </Space>
                    <Typography.Paragraph className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{post.effective_caption}</Typography.Paragraph>
                  </Card>)}</div>}
            </div>
            <div>
              <Typography.Title level={5}>Media trong Kho Media</Typography.Title>
              {logRunMedia.length === 0
                ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Run này chưa có ảnh hoặc kịch bản media được đồng bộ." />
                : <div className="space-y-2">{logRunMedia.map((item) => <Card size="small" key={item.id}>
                    <Space align="start">
                      {['png', 'jpg', 'jpeg', 'webp'].includes(item.format_type.toLowerCase()) && <img src={api.getMediaFileUrl(item.id)} alt={item.title} className="h-16 w-16 rounded object-cover" />}
                      <div><Typography.Text strong>{item.title}</Typography.Text><br />
                        <Typography.Text type="secondary">{item.format_type.toUpperCase()} · {item.source_attribution}</Typography.Text><br />
                        <Button type="link" size="small" href={api.getMediaFileUrl(item.id, true)} download>Tải tệp</Button>
                      </div>
                    </Space>
                  </Card>)}</div>}
            </div>
            {(logJob.logs ?? []).length === 0 ? (
              <Empty description="Chưa có dòng nhật ký thực thi nào cho job này." />
            ) : (
              <div className="space-y-2">
                {logJob.logs!.map((l) => (
                  <div key={l.id} className="text-xs border-b border-slate-100 pb-2">
                    <span className="font-mono text-slate-400 mr-2">{l.timestamp}</span>
                    <Tag color={l.level === 'error' ? 'red' : l.level === 'warn' ? 'gold' : 'blue'}>{l.level}</Tag>
                    <span className="text-slate-700">{l.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
