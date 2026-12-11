import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Empty,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message
} from 'antd';
import {
  CheckOutlined,
  CloseOutlined,
  CopyOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  LinkOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined
} from '@ant-design/icons';
import { api } from '../api/client';
import type { FanpageConfig, MediaItem, PostRecord, TopicItem } from '../types';
import { PostStatusTag } from '../components/StatusTag';

interface ContentPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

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

  const [detailPost, setDetailPost] = useState<PostRecord | null>(null);
  const [sourcesPost, setSourcesPost] = useState<PostRecord | null>(null);
  const [editPost, setEditPost] = useState<PostRecord | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editAssetId, setEditAssetId] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [actionPost, setActionPost] = useState<{ post: PostRecord; mode: 'revision' | 'reject' } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [scriptModal, setScriptModal] = useState<{ title: string; content: string } | null>(null);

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

  const openEditModal = (post: PostRecord) => {
    setEditPost(post);
    setEditCaption(post.effective_caption);
    setEditAssetId(post.override_asset_id ?? '');
  };

  const handleSaveEdit = async () => {
    if (!editPost) return;
    setSavingEdit(true);
    try {
      const res = await api.updatePost(editPost.uid, {
        edited_caption: editCaption,
        override_asset_id: editAssetId || null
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
        message="Tách biệt dữ liệu gốc V1 và trạng thái duyệt V2"
        description="Mọi chỉnh sửa hoặc phê duyệt trong Kho Content được lưu riêng tại kho V2, không ghi đè output/<run-id>/posts.json. Nếu bài đã duyệt bị sửa nội dung hoặc đổi poster, hiệu lực duyệt cũ tự động bị hủy."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Input.Search placeholder="Tìm bài viết, caption..." allowClear style={{ width: 220 }} value={q} onChange={(e) => setQ(e.target.value)} />
            <Select
              allowClear
              placeholder="Fanpage"
              style={{ width: 170 }}
              value={pageFilter || undefined}
              onChange={(v) => setPageFilter(v ?? '')}
              options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))}
            />
            <Select
              allowClear
              placeholder="Chủ đề"
              style={{ width: 150 }}
              value={topicFilter || undefined}
              onChange={(v) => setTopicFilter(v ?? '')}
              options={topics.map((t) => ({ value: t.code, label: t.label }))}
            />
            <Select
              allowClear
              placeholder="Trạng thái V2"
              style={{ width: 175 }}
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
            {selectedRowKeys.length > 0 && (
              <Button type="primary" icon={<CheckOutlined />} onClick={handleBatchApprove}>
                Phê duyệt hàng loạt ({selectedRowKeys.length})
              </Button>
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

        {posts.length === 0 && !loading ? (
          <Empty description='Chưa có bài viết nào. Bấm "Đồng bộ V1" ở thanh trên để nhập từ output/.' />
        ) : viewMode === 'list' ? (
          <Table<PostRecord>
            rowKey="uid"
            loading={loading}
            dataSource={posts}
            scroll={{ x: 1120 }}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys
            }}
            columns={[
              {
                title: 'ID / Fanpage',
                width: 170,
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
                width: 84,
                render: (_, p) =>
                  p.effective_media && ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(p.effective_media.format_type) ? (
                    <img
                      src={api.getMediaFileUrl(p.effective_media.id)}
                      alt={p.post_id}
                      className="w-14 h-14 object-cover rounded border border-slate-200"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded bg-slate-100 flex items-center justify-center text-[10px] text-slate-400">
                      {p.v1_visual?.kind === 'brief' ? 'Brief' : 'Không ảnh'}
                    </div>
                  )
              },
              {
                title: 'Tiêu đề & Nội dung',
                render: (_, p) => (
                  <div className="max-w-md space-y-1">
                    <div className="font-semibold text-xs text-slate-800 line-clamp-1">{getHeadline(p)}</div>
                    <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ marginBottom: 0 }} className="text-xs text-slate-600">
                      {p.effective_caption || '(Trống)'}
                    </Typography.Paragraph>
                    {p.edited_caption !== null && <Tag color="cyan">Đã chỉnh sửa trên V2</Tag>}
                    {p.video_script_media && (
                      <Button size="small" type="link" icon={<FileTextOutlined />} onClick={() => handleOpenVideoScript(p)} style={{ padding: 0 }}>
                        Kịch bản video
                      </Button>
                    )}
                  </div>
                )
              },
              {
                title: 'Nguồn & Lịch dự kiến',
                width: 175,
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
                    <div className="font-mono text-[11px] text-slate-500">
                      {p.scheduled_at ? p.scheduled_at.replace('+07:00', '') : 'Chưa có lịch'}
                    </div>
                  </div>
                )
              },
              {
                title: 'Trạng thái (V1 → V2)',
                width: 170,
                render: (_, p) => (
                  <div className="space-y-1">
                    <div className="text-[11px] text-slate-400">V1: {p.v1_status}</div>
                    <PostStatusTag status={p.v2_status} />
                    {p.blocked_reason && <div className="text-[11px] text-red-600">{p.blocked_reason}</div>}
                    {p.requires_rereview && <div className="text-[11px] text-amber-600">Cần kiểm duyệt lại</div>}
                  </div>
                )
              },
              {
                title: 'Thao tác',
                width: 260,
                render: (_, p) => (
                  <Space wrap size="small">
                    <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailPost(p)}>
                      Chi tiết
                    </Button>
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(p)}>
                      Sửa
                    </Button>
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copyCaption(p.effective_caption)} />
                    {p.effective_media && (
                      <Button
                        size="small"
                        icon={<DownloadOutlined />}
                        href={api.getMediaFileUrl(p.effective_media.id, true)}
                      />
                    )}
                    {p.v2_status === 'revision_requested' && p.v1_status !== 'blocked' && (
                      <Button size="small" icon={<SafetyCertificateOutlined />} onClick={() => handleMarkReviewed(p)}>
                        Đạt kiểm lại
                      </Button>
                    )}
                    <Button
                      size="small"
                      type="primary"
                      icon={<CheckOutlined />}
                      disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                      onClick={() => handleApprove(p)}
                    >
                      Duyệt
                    </Button>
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
                  <Button
                    key="approve"
                    type="link"
                    size="small"
                    disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                    onClick={() => handleApprove(p)}
                  >
                    Phê duyệt
                  </Button>,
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
                  <Button
                    size="small"
                    type="primary"
                    disabled={p.v2_status !== 'ready_for_review' || p.v1_status === 'blocked'}
                    onClick={() => handleApprove(p)}
                  >
                    Phê duyệt V2
                  </Button>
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
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="UID">{detailPost.uid}</Descriptions.Item>
              <Descriptions.Item label="Fanpage">
                {detailPost.page_name} (<code>{detailPost.page_id}</code>)
              </Descriptions.Item>
              <Descriptions.Item label="Chủ đề / Phân loại">
                {detailPost.topic_label} ({detailPost.topic}) · {detailPost.content_type}
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái V1 gốc">{detailPost.v1_status}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái V2">
                <PostStatusTag status={detailPost.v2_status} />
              </Descriptions.Item>
              <Descriptions.Item label="Thời gian dự kiến (+07:00)">{detailPost.scheduled_at || 'Chưa có lịch'}</Descriptions.Item>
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
              <Typography.Text strong>Caption hiện hành:</Typography.Text>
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
