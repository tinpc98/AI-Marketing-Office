import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
  Segmented,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message
} from 'antd';
import {
  BookOutlined,
  CheckOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  LinkOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  StarOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { api } from '../api/client';
import type {
  ContentExampleItem,
  ContentFeedbackItem,
  FanpageConfig,
  MediaItem,
  PostRecord,
  TopicItem
} from '../types';
import { PostStatusTag } from '../components/StatusTag';

interface ContentPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

const CHECKLIST_LABELS: Record<string, string> = {
  team_names: 'Tên đội bóng chính xác',
  player_names: 'Tên cầu thủ chính xác',
  tournament: 'Tên giải đấu',
  season: 'Mùa giải',
  match_datetime: 'Ngày giờ thi đấu (+07:00)',
  score: 'Tỷ số trận đấu',
  standings: 'Bảng xếp hạng / Điểm số',
  source_urls: 'Nguồn dẫn URL thực tế',
  verified_at: 'Thời điểm kiểm chứng (+07:00)',
  valid_price_promo: 'Giá & ưu đãi còn hiệu lực (hoặc không bịa)',
  verified_hotline: 'Hotline đã xác nhận',
  service_area: 'Địa bàn đúng phạm vi',
  service_commitments: 'Không cam kết dịch vụ sai',
  asset_rights: 'Quyền sử dụng logo / ảnh / video',
  brand_tone: 'Đúng giọng văn thương hiệu',
  formatting_and_footer: 'Đúng định dạng & footer'
};

const CHECKLIST_STATUS_OPTIONS = [
  { value: 'not_checked', label: 'Chưa kiểm tra' },
  { value: 'pass', label: 'Đạt' },
  { value: 'fail', label: 'Không đạt' },
  { value: 'not_applicable', label: 'Không áp dụng (cần lý do)' }
];

export const ContentPage: React.FC<ContentPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'cards' | 'fb'>('list');
  const [pageFilter, setPageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [q, setQ] = useState('');
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [livePublishingEnabled, setLivePublishingEnabled] = useState(false);
  const [publishingUid, setPublishingUid] = useState<string | null>(null);

  const [detailPost, setDetailPost] = useState<PostRecord | null>(null);
  const [sourcesPost, setSourcesPost] = useState<PostRecord | null>(null);
  const [editPost, setEditPost] = useState<PostRecord | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editAssetId, setEditAssetId] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [actionPost, setActionPost] = useState<{ post: PostRecord; mode: 'revision' | 'reject' } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [scriptModal, setScriptModal] = useState<{ title: string; content: string } | null>(null);

  const [checklistPost, setChecklistPost] = useState<PostRecord | null>(null);
  const [checklistItems, setChecklistItems] = useState<Record<string, boolean | 'pass' | 'fail' | 'not_checked' | 'not_applicable'>>({});
  const [checklistReasons, setChecklistReasons] = useState<Record<string, string>>({});
  const [checklistConflict, setChecklistConflict] = useState(false);
  const [checklistMatchesSource, setChecklistMatchesSource] = useState(false);
  const [checklistNotes, setChecklistNotes] = useState('');

  const [feedbackPost, setFeedbackPost] = useState<PostRecord | null>(null);
  const [feedbackForm] = Form.useForm();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [examples, setExamples] = useState<ContentExampleItem[]>([]);
  const [feedbackList, setFeedbackList] = useState<ContentFeedbackItem[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, fpRes, tRes, mRes] = await Promise.all([
        api.getPosts({
          page_id: pageFilter || undefined,
          v2_status: statusFilter || undefined,
          topic: topicFilter || undefined,
          q: q || undefined
        }),
        api.getFanpages(),
        api.getTopics(),
        api.getMedia()
      ]);
      setPosts(pRes.posts);
      setFanpages(fpRes.fanpages);
      setTopics(tRes.topics);
      setMedia(mRes.media.filter((m) => ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(m.format_type)));
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải Kho Content');
    } finally {
      setLoading(false);
    }
  }, [pageFilter, statusFilter, topicFilter, q]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  useEffect(() => {
    api.getLivePublishingStatus().then((status) => setLivePublishingEnabled(status.publishing_enabled)).catch(() => setLivePublishingEnabled(false));
  }, [refreshSignal]);

  const openMemoryDrawer = async () => {
    setMemoryOpen(true);
    try {
      const res = await api.getContentMemory(pageFilter ? { page_id: pageFilter } : undefined);
      setExamples(res.examples);
      setFeedbackList(res.feedback);
    } catch {
      message.error('Lỗi tải bộ nhớ Content');
    }
  };

  const handleCheckDuplicates = async () => {
    try {
      const res = await api.checkDuplicates(false);
      if (res.issues_count === 0) {
        message.success('Không phát hiện bài viết trùng hoặc gần giống câu chữ.');
      } else {
        message.warning(`Phát hiện ${res.issues_count} cảnh báo trùng lặp / cùng chủ đề trong ngày!`);
      }
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi kiểm tra trùng lặp');
    }
  };

  const openEditModal = (post: PostRecord) => {
    setEditPost(post);
    setEditCaption(post.effective_caption);
    setEditReason('');
    setEditAssetId(post.override_asset_id ?? '');
  };

  const handleSaveEdit = async () => {
    if (!editPost) return;
    setSavingEdit(true);
    try {
      const res = await api.updatePost(editPost.uid, {
        edited_caption: editCaption,
        override_asset_id: editAssetId || null,
        edit_reason: editReason || undefined
      });
      if (res.post.v2_status === 'revision_requested' && editPost.v2_status === 'approved') {
        message.warning('Nội dung/poster thay đổi sau khi duyệt nên hiệu lực duyệt cũ đã bị hủy. Cần kiểm duyệt lại!');
      } else {
        message.success('Đã lưu chỉnh sửa bản nháp trong V2 (file posts.json gốc V1 vẫn được bảo toàn).');
      }
      if (!res.validation.ok) {
        message.warning(`Lưu ý kiểm tra quy tắc: ${res.validation.errors.join('; ')}`);
      }
      setEditPost(null);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi lưu chỉnh sửa');
    } finally {
      setSavingEdit(false);
    }
  };

  const openChecklistModal = (post: PostRecord) => {
    setChecklistPost(post);
    const normalizedItems = Object.fromEntries(Object.entries(post.review_checklist?.items ?? {}).map(([key, value]) => [
      key,
      value === true ? 'pass' : value === false ? 'not_checked' : value
    ]));
    setChecklistItems(normalizedItems);
    setChecklistReasons({ ...(post.review_checklist?.item_reasons ?? {}) });
    setChecklistConflict(Boolean(post.review_checklist?.conflict_detected));
    setChecklistMatchesSource(Boolean(post.review_checklist?.verified_content_matches_source));
    setChecklistNotes(post.review_checklist?.notes ?? '');
  };

  const handleSaveChecklist = async () => {
    if (!checklistPost) return;
    try {
      const res = await api.updateReviewChecklist(checklistPost.uid, {
        items: checklistItems,
        item_reasons: checklistReasons,
        conflict_detected: checklistConflict,
        verified_content_matches_source: checklistMatchesSource,
        notes: checklistNotes
      });
      if (res.post.v2_status === 'blocked') {
        message.warning(`Bài ${checklistPost.post_id} đã chuyển sang blocked do phát hiện mâu thuẫn/thiếu căn cứ.`);
      } else {
        message.success(`Đã lưu đối chiếu nguồn cho ${checklistPost.post_id}`);
      }
      setChecklistPost(null);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi lưu checklist');
    }
  };

  const handleSubmitFeedback = async () => {
    if (!feedbackPost) return;
    try {
      const vals = await feedbackForm.validateFields();
      await api.submitPostFeedback(feedbackPost.uid, vals);
      message.success('Đã ghi nhận phản hồi vào bộ nhớ ứng dụng cho Fanpage.');
      setFeedbackPost(null);
      feedbackForm.resetFields();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  const handleApprove = async (post: PostRecord) => {
    try {
      await api.approvePost(post.uid);
      message.success(`Đã phê duyệt bài ${post.post_id} (trong V2, chưa đăng Facebook).`);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Không thể phê duyệt bài viết');
    }
  };

  const confirmPublishNow = (post: PostRecord) => {
    Modal.confirm({
      title: `Đăng bài ${post.post_id} lên Facebook ngay?`,
      content: 'Ứng dụng sẽ gửi một yêu cầu xuất bản tới Meta. Nếu kết quả bị gián đoạn và chưa rõ, hệ thống sẽ khóa retry để bạn đối soát trước.',
      okText: 'Xác nhận đăng ngay',
      cancelText: 'Hủy',
      onOk: async () => {
        setPublishingUid(post.uid);
        try {
          const result = await api.publishNow(post.uid);
          message.success(`Meta đã nhận bài ${post.post_id}${result.post.publication?.facebook_post_id ? ` · ID ${result.post.publication.facebook_post_id}` : ''}.`);
          await loadData();
          onDataChanged();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không đăng được bài');
        } finally {
          setPublishingUid(null);
        }
      }
    });
  };

  const handleMarkReviewed = async (post: PostRecord) => {
    try {
      await api.markPostReviewed(post.uid);
      message.success(`Bài ${post.post_id} đã đạt kiểm tra lại và chuyển sang Chờ duyệt (ready_for_review).`);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Bài viết chưa đạt quy tắc Fanpage');
    }
  };

  const handleBatchApprove = async () => {
    const uids = selectedRowKeys.map(String);
    if (uids.length === 0) return;
    try {
      const res = await api.batchApprovePosts(uids);
      if (res.approved.length > 0) {
        message.success(`Đã phê duyệt ${res.approved.length} bài đủ điều kiện.`);
      }
      if (res.skipped.length > 0) {
        message.warning(`Bỏ qua ${res.skipped.length} bài chưa đủ điều kiện (${res.skipped.map((s) => s.post_id || s.uid).join(', ')}).`);
      }
      setSelectedRowKeys([]);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi phê duyệt hàng loạt');
    }
  };

  const handleSubmitAction = async () => {
    if (!actionPost) return;
    try {
      if (actionPost.mode === 'revision') {
        await api.requestRevision(actionPost.post.uid, actionNote);
        message.success(`Đã gửi yêu cầu chỉnh sửa cho ${actionPost.post.post_id}`);
      } else {
        await api.rejectPost(actionPost.post.uid, actionNote);
        message.success(`Đã từ chối bài ${actionPost.post.post_id}`);
      }
      setActionPost(null);
      setActionNote('');
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Thao tác thất bại');
    }
  };

  const handleOpenVideoScript = async (post: PostRecord) => {
    if (!post.video_script_media) return;
    try {
      const res = await fetch(api.getMediaFileUrl(post.video_script_media.id));
      const text = await res.text();
      setScriptModal({ title: post.video_script_media.title, content: text });
    } catch {
      message.error('Không thể tải nội dung kịch bản video');
    }
  };

  const copyCaption = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success('Đã sao chép caption');
    } catch {
      message.warning('Trình duyệt chặn truy cập clipboard');
    }
  };

  const getHeadline = (post: PostRecord) => {
    const firstLine = post.effective_caption.split('\n').find((l) => l.trim());
    return firstLine || post.post_id;
  };

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Kiểm duyệt nguồn tin, chống trùng lặp & Bộ nhớ phản hồi từng Fanpage"
        description="HTTP 200 hoặc verified:true không thay thế đối chiếu nội dung thực tế. Mọi đánh giá Tốt / Mẫu yêu thích được lưu riêng vào bộ nhớ ứng dụng cho từng Fanpage (không tự sửa Skills)."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Input.Search placeholder="Tìm bài viết, caption..." allowClear style={{ width: 210 }} value={q} onChange={(e) => setQ(e.target.value)} />
            <Select
              allowClear
              placeholder="Fanpage"
              style={{ width: 165 }}
              value={pageFilter || undefined}
              onChange={(v) => setPageFilter(v ?? '')}
              options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))}
            />
            <Select
              allowClear
              placeholder="Chủ đề"
              style={{ width: 145 }}
              value={topicFilter || undefined}
              onChange={(v) => setTopicFilter(v ?? '')}
              options={topics.map((t) => ({ value: t.code, label: t.label }))}
            />
            <Select
              allowClear
              placeholder="Trạng thái V2"
              style={{ width: 170 }}
              value={statusFilter || undefined}
              onChange={(v) => setStatusFilter(v ?? '')}
              options={[
                { value: 'draft', label: 'Bản nháp (draft)' },
                { value: 'ready_for_review', label: 'Chờ duyệt' },
                { value: 'revision_requested', label: 'Cần sửa lại' },
                { value: 'approved', label: 'Đã duyệt (V2)' },
                { value: 'rejected', label: 'Từ chối' },
                { value: 'blocked', label: 'Bị chặn (blocked)' }
              ]}
            />
          </Space>

          <Space wrap>
            <Button icon={<WarningOutlined />} onClick={handleCheckDuplicates}>
              Kiểm tra trùng lặp
            </Button>
            <Button icon={<BookOutlined />} onClick={openMemoryDrawer}>
              Bộ nhớ Content
            </Button>
            {selectedRowKeys.length > 0 && (
              <Popconfirm title={`Phê duyệt hàng loạt ${selectedRowKeys.length} bài đã chọn?`} onConfirm={handleBatchApprove}>
                <Button type="primary" icon={<CheckOutlined />}>
                  Phê duyệt hàng loạt ({selectedRowKeys.length})
                </Button>
              </Popconfirm>
            )}
            <Segmented
              value={viewMode}
              onChange={(val) => setViewMode(val as 'list' | 'cards' | 'fb')}
              options={[
                { label: 'Danh sách', value: 'list' },
                { label: 'Dạng thẻ', value: 'cards' },
                { label: 'Xem trước Facebook', value: 'fb' }
              ]}
            />
          </Space>
        </div>

        {loading && posts.length === 0 ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : posts.length === 0 ? (
          <Empty description='Chưa có bài viết nào. Bấm "Đồng bộ V1" ở thanh trên để nhập từ output/.' />
        ) : viewMode === 'list' ? (
          <Table<PostRecord>
            rowKey="uid"
            loading={loading}
            dataSource={posts}
            pagination={{ pageSize: 10 }}
            scroll={{ x: 980 }}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys
            }}
            columns={[
              {
                title: 'ID / Fanpage',
                width: 155,
                render: (_, p) => (
                  <div className="text-xs">
                    <div className="font-mono font-semibold text-slate-800">{p.post_id}</div>
                    <div className="text-slate-500">{p.page_id}</div>
                    <Tag color="orange" className="mt-1">
                      {p.topic_label}
                    </Tag>
                  </div>
                )
              },
              {
                title: 'Poster',
                width: 72,
                render: (_, p) =>
                  p.effective_media && ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(p.effective_media.format_type) ? (
                    <img
                      src={api.getMediaFileUrl(p.effective_media.id)}
                      alt={p.post_id}
                      className="w-12 h-12 object-cover rounded border border-slate-200"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded bg-slate-100 flex items-center justify-center text-[10px] text-slate-400">
                      {p.v1_visual?.kind === 'brief' ? 'Brief' : 'Không ảnh'}
                    </div>
                  )
              },
              {
                title: 'Tiêu đề & Nội dung',
                render: (_, p) => (
                  <div className="max-w-xs space-y-1">
                    <div className="font-semibold text-xs text-slate-800 line-clamp-1">{getHeadline(p)}</div>
                    <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ marginBottom: 0 }} className="text-xs text-slate-600">
                      {p.effective_caption || '(Trống)'}
                    </Typography.Paragraph>
                    <Space wrap size={4}>
                      {p.edited_caption !== null && <Tag color="cyan">Đã sửa v{p.version ?? 1}</Tag>}
                      {(p.duplicate_issues?.length ?? 0) > 0 && (
                        <Tag color="volcano">Cảnh báo trùng ({p.duplicate_issues!.length})</Tag>
                      )}
                      {p.video_script_media && (
                        <Button size="small" type="link" icon={<FileTextOutlined />} onClick={() => handleOpenVideoScript(p)} style={{ padding: 0 }}>
                          Kịch bản video
                        </Button>
                      )}
                    </Space>
                  </div>
                )
              },
              {
                title: 'Nguồn & Đối chiếu',
                width: 155,
                render: (_, p) => (
                  <div className="text-xs space-y-1">
                    <div>
                      {p.sources.length > 0 ? (
                        <Button size="small" type="link" icon={<LinkOutlined />} onClick={() => setSourcesPost(p)} style={{ padding: 0 }}>
                          {p.sources.length} nguồn tin
                        </Button>
                      ) : (
                        <span className="text-slate-400">Không nguồn ({p.content_type})</span>
                      )}
                    </div>
                    <div>
                      <Button size="small" type="link" style={{ padding: 0 }} onClick={() => openChecklistModal(p)}>
                        Đối chiếu ({Object.values(p.review_checklist?.items ?? {}).filter((value) => value === true || value === 'pass').length}/
                        {Object.keys(p.review_checklist?.items ?? {}).length})
                      </Button>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.scheduled_at ? p.scheduled_at.replace('+07:00', '') : 'Chưa có lịch'}
                    </div>
                  </div>
                )
              },
              {
                title: 'Trạng thái (V1 → V2)',
                width: 145,
                render: (_, p) => (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">V1: {p.v1_status}</div>
                    <PostStatusTag status={p.v2_status} />
                    <Tag color={p.publication?.status === 'published' ? 'success' : p.publication?.status === 'failed' ? 'error' : p.publication?.status === 'unknown_outcome' ? 'warning' : 'default'}>
                      {p.publication?.status ?? (p.scheduled_at ? 'scheduled' : 'not_scheduled')}
                    </Tag>
                    {p.blocked_reason && <div className="text-[11px] text-red-600">{p.blocked_reason}</div>}
                    {p.publication?.error && <div className="text-[11px] text-red-600">{p.publication.error_code ? `${p.publication.error_code}: ` : ''}{p.publication.error}</div>}
                    {p.publication?.permalink_url && <a href={p.publication.permalink_url} target="_blank" rel="noreferrer" className="text-[11px]">Mở bài Facebook</a>}
                    {p.requires_rereview && <div className="text-[11px] text-amber-600">Cần kiểm duyệt lại</div>}
                  </div>
                )
              },
              {
                title: 'Thao tác',
                width: 245,
                render: (_, p) => (
                  <Space wrap size="small">
                    <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailPost(p)}>
                      Chi tiết
                    </Button>
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(p)}>
                      Sửa
                    </Button>
                    <Button
                      size="small"
                      icon={<StarOutlined />}
                      onClick={() => {
                        setFeedbackPost(p);
                        feedbackForm.setFieldsValue({ rating: 'good', save_as_example: false });
                      }}
                    >
                      Đánh giá
                    </Button>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copyCaption(p.effective_caption)} />
                    {p.effective_media && (
                      <Button size="small" icon={<DownloadOutlined />} href={api.getMediaFileUrl(p.effective_media.id, true)} />
                    )}
                    {p.v2_status === 'revision_requested' && p.v1_status !== 'blocked' && (
                      <Button size="small" icon={<SafetyCertificateOutlined />} onClick={() => handleMarkReviewed(p)}>
                        Đạt kiểm lại
                      </Button>
                    )}
                    <Popconfirm
                      title={`Phê duyệt bài ${p.post_id} trong V2?`}
                      disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                      onConfirm={() => handleApprove(p)}
                    >
                      <Button
                        size="small"
                        type="primary"
                        icon={<CheckOutlined />}
                        disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                      >
                        Duyệt
                      </Button>
                    </Popconfirm>
                    {livePublishingEnabled && p.v2_status === 'approved' && !['published', 'publishing', 'unknown_outcome'].includes(p.publication?.status ?? '') && (
                      <Button size="small" loading={publishingUid === p.uid} onClick={() => confirmPublishNow(p)}>Đăng ngay</Button>
                    )}
                    <Button
                      size="small"
                      icon={<RollbackOutlined />}
                      onClick={() => {
                        setActionPost({ post: p, mode: 'revision' });
                        setActionNote('');
                      }}
                    >
                      Yêu cầu sửa
                    </Button>
                    <Button
                      size="small"
                      danger
                      icon={<CloseOutlined />}
                      onClick={() => {
                        setActionPost({ post: p, mode: 'reject' });
                        setActionNote('');
                      }}
                    >
                      Từ chối
                    </Button>
                  </Space>
                )
              }
            ]}
          />
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {posts.map((p) => (
              <Card
                key={p.uid}
                cover={
                  p.effective_media && ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(p.effective_media.format_type) ? (
                    <img
                      src={api.getMediaFileUrl(p.effective_media.id)}
                      alt={p.post_id}
                      className="h-60 w-full object-contain bg-slate-100 p-2"
                    />
                  ) : null
                }
                actions={[
                  <Button key="edit" type="link" size="small" onClick={() => openEditModal(p)}>
                    Sửa
                  </Button>,
                  <Popconfirm
                    key="approve"
                    title="Phê duyệt bài viết?"
                    disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                    onConfirm={() => handleApprove(p)}
                  >
                    <Button type="link" size="small" disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}>
                      Phê duyệt
                    </Button>
                  </Popconfirm>,
                  <Button key="detail" type="link" size="small" onClick={() => setDetailPost(p)}>
                    Chi tiết
                  </Button>
                ]}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">{p.post_id}</span>
                    <PostStatusTag status={p.v2_status} />
                  </div>
                  <div className="text-xs text-slate-500">
                    {p.page_id} · {p.topic_label} · {p.scheduled_at?.replace('+07:00', '')}
                  </div>
                  <Typography.Paragraph ellipsis={{ rows: 4 }} className="text-xs whitespace-pre-wrap mb-0">
                    {p.effective_caption}
                  </Typography.Paragraph>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap gap-6 justify-center py-2">
            {posts.map((p) => (
              <div key={p.uid} className="fb-preview-card w-full">
                <div className="p-3.5 flex items-center justify-between border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm"
                      style={{ backgroundColor: '#F37021' }}
                    >
                      FB
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{p.page_name}</div>
                      <div className="text-[11px] text-slate-400">
                        Dự kiến: {p.scheduled_at ? p.scheduled_at.replace('+07:00', ' (+07:00)') : 'Chưa có lịch'} · {p.post_id}
                      </div>
                    </div>
                  </div>
                  <PostStatusTag status={p.v2_status} />
                </div>

                <div className="p-3.5 text-sm whitespace-pre-wrap leading-relaxed text-slate-800">
                  {p.effective_caption || '(Bài đang bị chặn / chưa có caption)'}
                </div>

                {p.effective_media && ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(p.effective_media.format_type) && (
                  <img
                    src={api.getMediaFileUrl(p.effective_media.id)}
                    alt={p.post_id}
                    className="w-full max-h-[480px] object-contain bg-slate-50 border-t border-b border-slate-100"
                  />
                )}

                <div className="px-3.5 py-2.5 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <Space>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copyCaption(p.effective_caption)}>
                      Sao chép
                    </Button>
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(p)}>
                      Chỉnh sửa
                    </Button>
                  </Space>
                  <Popconfirm
                    title="Phê duyệt bài viết trong V2?"
                    disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                    onConfirm={() => handleApprove(p)}
                  >
                    <Button
                      size="small"
                      type="primary"
                      disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                    >
                      Phê duyệt V2
                    </Button>
                  </Popconfirm>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Drawer
        width={760}
        open={Boolean(detailPost)}
        onClose={() => setDetailPost(null)}
        title={detailPost ? `Chi tiết bài viết: ${detailPost.post_id}` : ''}
      >
        {detailPost && (
          <div className="space-y-4">
            {(detailPost.duplicate_issues?.length ?? 0) > 0 && (
              <Alert
                type="warning"
                showIcon
                message="Phát hiện cảnh báo trùng lặp"
                description={detailPost.duplicate_issues!.map((d, idx) => (
                  <div key={idx}>• {d.message}</div>
                ))}
              />
            )}
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="UID">{detailPost.uid}</Descriptions.Item>
              <Descriptions.Item label="Fanpage">
                {detailPost.page_name} (<code>{detailPost.page_id}</code>)
              </Descriptions.Item>
              <Descriptions.Item label="Chủ đề / Phân loại">
                {detailPost.topic_label} ({detailPost.topic}) · {detailPost.content_type}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái V1 / V2">
                V1: {detailPost.v1_status} · <PostStatusTag status={detailPost.v2_status} />
              </Descriptions.Item>
              <Descriptions.Item label="Thời gian dự kiến (+07:00)">{detailPost.scheduled_at || 'Chưa có lịch'}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái xuất bản">
                {detailPost.publication?.status ?? (detailPost.scheduled_at ? 'scheduled' : 'not_scheduled')}
                {detailPost.publication?.facebook_post_id && ` · Facebook Post ID ${detailPost.publication.facebook_post_id}`}
                {detailPost.publication?.error && <div className="text-red-600">{detailPost.publication.error_code}: {detailPost.publication.error}</div>}
                {detailPost.publication?.permalink_url && <div><a href={detailPost.publication.permalink_url} target="_blank" rel="noreferrer">Mở bài Facebook</a></div>}
              </Descriptions.Item>
              <Descriptions.Item label="Visual">
                {detailPost.v1_visual?.description} ({detailPost.effective_asset_path || 'Chưa có file ảnh'})
              </Descriptions.Item>
              <Descriptions.Item label="Kịch bản video">
                {detailPost.video_script_media ? (
                  <Button size="small" onClick={() => handleOpenVideoScript(detailPost)}>
                    Xem kịch bản: {detailPost.v1_video_script_path}
                  </Button>
                ) : (
                  'Không có'
                )}
              </Descriptions.Item>
            </Descriptions>

            <div>
              <Typography.Text strong>Caption hiện hành (v{detailPost.version ?? 1}):</Typography.Text>
              <pre className="mt-2 whitespace-pre-wrap bg-slate-50 p-3 rounded border border-slate-200 text-xs">
                {detailPost.effective_caption}
              </pre>
            </div>

            <div>
              <Typography.Text strong>Lịch sử thao tác V2:</Typography.Text>
              <ul className="mt-2 text-xs space-y-1 pl-4">
                {(detailPost.history ?? []).map((h, i) => (
                  <li key={i}>
                    <code>{h.at}</code> — <strong>{h.action}</strong> ({h.status}): {h.note}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        width={680}
        open={Boolean(checklistPost)}
        title={`Checklist Kiểm duyệt & Đối chiếu nguồn — ${checklistPost?.post_id}`}
        onCancel={() => setChecklistPost(null)}
        onOk={handleSaveChecklist}
        okText="Lưu kết quả kiểm duyệt"
      >
        {checklistPost && (
          <div className="space-y-3">
            <Alert
              type="warning"
              showIcon
              message="Lưu ý: HTTP 200 hoặc verified:true trong JSON KHÔNG thay thế đối chiếu nội dung bài viết với nguồn tin thực tế."
            />
            <div className="space-y-3">
              {Object.entries(checklistItems).map(([k, val]) => (
                <div key={k} className="grid grid-cols-1 md:grid-cols-[1fr_190px] gap-2 items-center">
                  <span>{CHECKLIST_LABELS[k] ?? k}</span>
                  <Select
                    value={val === true ? 'pass' : val === false ? 'not_checked' : val}
                    options={CHECKLIST_STATUS_OPTIONS}
                    onChange={(value) => setChecklistItems((prev) => ({ ...prev, [k]: value }))}
                  />
                  {val === 'not_applicable' && (
                    <Input
                      className="md:col-span-2"
                      placeholder="Căn cứ vì sao tiêu chí này không áp dụng"
                      value={checklistReasons[k] ?? ''}
                      onChange={(event) => setChecklistReasons((prev) => ({ ...prev, [k]: event.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
              <span className="text-xs font-medium">Nội dung khớp với nguồn/căn cứ đã đối chiếu:</span>
              <Switch checked={checklistMatchesSource} onChange={setChecklistMatchesSource} />
            </div>
            <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
              <span className="text-xs font-medium text-red-600">Phát hiện nguồn tin mâu thuẫn / không đủ căn cứ (tự chuyển blocked):</span>
              <Switch checked={checklistConflict} onChange={setChecklistConflict} />
            </div>
            <Input.TextArea
              rows={2}
              placeholder="Ghi chú kiểm chứng nguồn tin / lý do mâu thuẫn..."
              value={checklistNotes}
              onChange={(e) => setChecklistNotes(e.target.value)}
            />
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(feedbackPost)}
        title={`Đánh giá chất lượng & Bộ nhớ Fanpage — ${feedbackPost?.post_id}`}
        onCancel={() => setFeedbackPost(null)}
        onOk={handleSubmitFeedback}
        okText="Lưu phản hồi"
      >
        <Form form={feedbackForm} layout="vertical" size="small">
          <Alert
            type="info"
            className="mb-3"
            message="Phản hồi lưu vào bộ nhớ ứng dụng của Fanpage để Marketing Manager tham khảo khi viết bài mới; không tự sửa Skills."
          />
          <Form.Item name="rating" label="Mức đánh giá" rules={[{ required: true }]}>
            <Radio.Group>
              <Space direction="vertical">
                <Radio value="good">Tốt</Radio>
                <Radio value="favorite_sample">Nội dung mẫu yêu thích (lưu vào Kho Examples)</Radio>
                <Radio value="needs_improvement">Cần cải thiện</Radio>
                <Radio value="not_suitable">Không phù hợp</Radio>
              </Space>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="save_as_example" label="Lưu vào Kho Content Examples của Fanpage?" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="edit_reason" label="Lý do chỉnh sửa (nếu có)">
            <Input placeholder="vd: Sửa câu mở đầu cho tự nhiên hơn..." />
          </Form.Item>
          <Form.Item name="feedback_note" label="Phản hồi chi tiết">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        width={760}
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        title="Bộ nhớ Content Examples & Lịch sử phản hồi"
      >
        <div className="space-y-5">
          <div>
            <Typography.Title level={5}>Kho Content Examples ({examples.length})</Typography.Title>
            {examples.length === 0 ? (
              <Empty description="Chưa có mẫu bài yêu thích nào được lưu." />
            ) : (
              <div className="space-y-3">
                {examples.map((ex) => (
                  <Card
                    key={ex.id}
                    size="small"
                    extra={
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={async () => {
                          await api.deleteContentExample(ex.id);
                          await openMemoryDrawer();
                        }}
                      />
                    }
                  >
                    <Space size={4} className="mb-1">
                      <Tag color="blue">{ex.page_id}</Tag>
                      <Tag color="orange">{ex.topic}</Tag>
                      <Tag color="green">{ex.rating}</Tag>
                    </Space>
                    <div className="text-xs whitespace-pre-wrap">{ex.caption}</div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <div>
            <Typography.Title level={5}>Lịch sử phản hồi ({feedbackList.length})</Typography.Title>
            {feedbackList.length === 0 ? (
              <Empty description="Chưa có phản hồi người dùng." />
            ) : (
              <Table<ContentFeedbackItem>
                rowKey="id"
                size="small"
                pagination={{ pageSize: 6 }}
                dataSource={feedbackList}
                columns={[
                  { title: 'Bài / Fanpage', render: (_, f) => `${f.post_id} (${f.page_id})` },
                  { title: 'Đánh giá', dataIndex: 'rating', render: (r) => <Tag>{r}</Tag> },
                  { title: 'Phản hồi', dataIndex: 'feedback_note' },
                  { title: 'Phiên bản', dataIndex: 'version', render: (v) => `v${v}` }
                ]}
              />
            )}
          </div>
        </div>
      </Drawer>

      <Modal
        width={700}
        open={Boolean(editPost)}
        title={`Chỉnh sửa bài viết: ${editPost?.post_id}`}
        onCancel={() => setEditPost(null)}
        onOk={handleSaveEdit}
        confirmLoading={savingEdit}
        okText="Lưu chỉnh sửa V2"
      >
        {editPost && (
          <div className="space-y-4">
            {editPost.v2_status === 'approved' && (
              <Alert
                type="warning"
                showIcon
                message="Bài viết này đã được phê duyệt. Nếu bạn thay đổi caption hoặc poster, hiệu lực phê duyệt cũ sẽ tự động bị hủy để kiểm duyệt lại."
              />
            )}
            <div>
              <Typography.Text strong className="text-xs">
                Caption chỉnh sửa:
              </Typography.Text>
              <Input.TextArea rows={10} value={editCaption} onChange={(e) => setEditCaption(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Typography.Text strong className="text-xs">
                Lý do chỉnh sửa:
              </Typography.Text>
              <Input
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="vd: Rút gọn đoạn mở bài..."
                className="mt-1"
              />
            </div>
            <div>
              <Typography.Text strong className="text-xs">
                Đổi Poster từ Kho hình ảnh (tùy chọn):
              </Typography.Text>
              <Select
                allowClear
                style={{ width: '100%' }}
                className="mt-1"
                placeholder="Giữ nguyên poster V1 mặc định"
                value={editAssetId || undefined}
                onChange={(v) => setEditAssetId(v ?? '')}
                options={media.map((m) => ({
                  value: m.id,
                  label: `${m.title} (${m.run_id || 'upload'} · ${m.format_type})`
                }))}
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(sourcesPost)}
        title={`Nguồn kiểm chứng — ${sourcesPost?.post_id}`}
        onCancel={() => setSourcesPost(null)}
        footer={[
          <Button key="close" onClick={() => setSourcesPost(null)}>
            Đóng
          </Button>
        ]}
      >
        <div className="space-y-3">
          {sourcesPost?.sources.map((s) => (
            <Card key={s.id} size="small">
              <div className="font-semibold text-xs">
                {s.id} — {s.title}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Đơn vị: {s.publisher} · Xuất bản: {s.published_at} · Kiểm tra: {s.accessed_at}
              </div>
              <div className="mt-1">
                <a href={s.url} target="_blank" rel="noreferrer" className="text-xs text-[#F37021] break-all">
                  {s.url}
                </a>
              </div>
            </Card>
          ))}
        </div>
      </Modal>

      <Modal
        open={Boolean(actionPost)}
        title={actionPost?.mode === 'revision' ? 'Gửi yêu cầu chỉnh sửa' : 'Từ chối bài viết'}
        onCancel={() => setActionPost(null)}
        onOk={handleSubmitAction}
        okText="Xác nhận"
      >
        <Input.TextArea
          rows={4}
          placeholder="Nhập lý do / ghi chú cụ thể..."
          value={actionNote}
          onChange={(e) => setActionNote(e.target.value)}
        />
      </Modal>

      <Modal
        width={820}
        open={Boolean(scriptModal)}
        title={scriptModal?.title}
        onCancel={() => setScriptModal(null)}
        footer={[
          <Button key="close" onClick={() => setScriptModal(null)}>
            Đóng
          </Button>
        ]}
      >
        <Alert type="warning" showIcon className="mb-3" message="Đây là file kịch bản chữ (Markdown) — chưa phải file video MP4 đã dựng." />
        <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded border border-slate-200 max-h-[65vh] overflow-auto">
          {scriptModal?.content}
        </pre>
      </Modal>
    </div>
  );
};
