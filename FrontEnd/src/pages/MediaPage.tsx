import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Empty,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Upload,
  message
} from 'antd';
import {
  DownloadOutlined,
  EyeOutlined,
  FileTextOutlined,
  SafetyOutlined,
  UploadOutlined,
  VideoCameraOutlined
} from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import { api } from '../api/client';
import type { FanpageConfig, MediaItem } from '../types';
import { PosterTemplateStudio } from '../components/PosterTemplateStudio';

interface MediaPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  ai_image: 'Ảnh AI tạo',
  poster: 'Poster',
  banner: 'Banner',
  logo: 'Logo thương hiệu',
  product: 'Ảnh sản phẩm',
  video_script: 'Kịch bản video (Markdown)',
  video: 'Video đã tải lên'
};

export const MediaPage: React.FC<MediaPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageFilter, setPageFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [q, setQ] = useState('');

  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [editingMedia, setEditingMedia] = useState<MediaItem | null>(null);
  const [form] = Form.useForm();
  const [rightsForm] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, fpRes] = await Promise.all([
        api.getMedia({
          page_id: pageFilter || undefined,
          category: categoryFilter || undefined,
          q: q || undefined
        }),
        api.getFanpages()
      ]);
      setMedia(mRes.media);
      setFanpages(fpRes.fanpages);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải Kho Media');
    } finally {
      setLoading(false);
    }
  }, [pageFilter, categoryFilter, q]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const openPreview = async (item: MediaItem) => {
    setPreviewItem(item);
    setPreviewText('');
    if (item.is_script_only || item.format_type === 'md') {
      try {
        const res = await fetch(api.getMediaFileUrl(item.id));
        setPreviewText(await res.text());
      } catch {
        setPreviewText('Không thể đọc nội dung tệp kịch bản.');
      }
    }
  };

  const handleUpload = async () => {
    try {
      const vals = await form.validateFields();
      const rawFile = fileList[0]?.originFileObj;
      if (!rawFile) {
        message.error('Vui lòng chọn tệp từ máy');
        return;
      }
      setUploading(true);
      const fd = new FormData();
      fd.append('file', rawFile);
      fd.append('category', vals.category);
      if (vals.page_id) fd.append('page_id', vals.page_id);
      fd.append('rights_status', vals.rights_status);
      if (vals.source_attribution) fd.append('source_attribution', vals.source_attribution);
      if (vals.title) fd.append('title', vals.title);

      await api.uploadMedia(fd);
      message.success('Đã tải tài nguyên lên Kho Media');
      setUploadOpen(false);
      setFileList([]);
      form.resetFields();
      await loadData();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveRights = async () => {
    if (!editingMedia) return;
    try {
      const vals = await rightsForm.validateFields();
      await api.updateMedia(editingMedia.id, vals);
      message.success('Đã cập nhật thông tin bản quyền & phân loại');
      setEditingMedia(null);
      await loadData();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Kho hình ảnh và kịch bản video — Bảo vệ đường dẫn an toàn & minh bạch bản quyền"
        description="Hệ thống phân biệt rõ poster PNG/HTML thực tế với kịch bản video Markdown (chưa dựng MP4). Chỉ phục vụ tệp trong output/ và data/uploads/."
      />

      <PosterTemplateStudio onSaved={() => { void loadData(); onDataChanged(); }} />

      <Card loading={loading}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Input.Search placeholder="Tìm theo tên, nguồn..." allowClear style={{ width: 220 }} value={q} onChange={(e) => setQ(e.target.value)} />
            <Select
              allowClear
              placeholder="Lọc theo Fanpage"
              style={{ width: 170 }}
              value={pageFilter || undefined}
              onChange={(v) => setPageFilter(v ?? '')}
              options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))}
            />
            <Select
              allowClear
              placeholder="Phân loại"
              style={{ width: 200 }}
              value={categoryFilter || undefined}
              onChange={(v) => setCategoryFilter(v ?? '')}
              options={Object.entries(CATEGORY_LABELS).map(([k, v]) => ({ value: k, label: v }))}
            />
          </Space>

          <Button
            type="primary"
            icon={<UploadOutlined />}
            onClick={() => {
              form.setFieldsValue({ category: 'poster', rights_status: 'needs_check' });
              setUploadOpen(true);
            }}
          >
            Tải lên tài nguyên
          </Button>
        </div>

        {media.length === 0 ? (
          <Empty description="Chưa có tài nguyên nào. Hãy Đồng bộ V1 hoặc tải lên tệp mới." />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {media.map((item) => {
              const isImage = ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(item.format_type);
              return (
                <Card
                  key={item.id}
                  size="small"
                  cover={
                    isImage ? (
                      <div className="h-52 bg-slate-100 flex items-center justify-center p-2 cursor-pointer" onClick={() => openPreview(item)}>
                        <img
                          src={api.getMediaFileUrl(item.id)}
                          alt={item.title}
                          className="max-h-48 max-w-full object-contain rounded"
                        />
                      </div>
                    ) : (
                      <div
                        className="h-52 bg-slate-900 text-white flex flex-col items-center justify-center p-4 text-center cursor-pointer"
                        onClick={() => openPreview(item)}
                      >
                        {item.is_rendered_video ? (
                          <VideoCameraOutlined style={{ fontSize: 36, color: '#F37021' }} />
                        ) : (
                          <FileTextOutlined style={{ fontSize: 36, color: '#F37021' }} />
                        )}
                        <div className="text-xs font-semibold mt-2">
                          {item.is_script_only ? 'Kịch bản chữ (Markdown)' : item.format_type.toUpperCase()}
                        </div>
                        {item.is_script_only && (
                          <Tag color="gold" className="mt-2">
                            Chưa dựng thành video MP4
                          </Tag>
                        )}
                      </div>
                    )
                  }
                  actions={[
                    <Button key="view" type="link" size="small" icon={<EyeOutlined />} onClick={() => openPreview(item)}>
                      Xem
                    </Button>,
                    <Button key="dl" type="link" size="small" icon={<DownloadOutlined />} href={api.getMediaFileUrl(item.id, true)}>
                      Tải
                    </Button>,
                    <Button
                      key="rights"
                      type="link"
                      size="small"
                      icon={<SafetyOutlined />}
                      onClick={() => {
                        setEditingMedia(item);
                        rightsForm.setFieldsValue({
                          title: item.title,
                          page_id: item.page_id,
                          rights_status: item.rights_status,
                          source_attribution: item.source_attribution
                        });
                      }}
                    >
                      Quyền
                    </Button>
                  ]}
                >
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-slate-800 truncate" title={item.title}>
                      {item.title}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Tag color="orange">{CATEGORY_LABELS[item.category] ?? item.category}</Tag>
                      <Tag color={item.rights_status === 'verified' ? 'green' : item.rights_status === 'unverified' ? 'red' : 'gold'}>
                        {item.rights_status === 'verified' ? 'Đã xác nhận quyền' : item.rights_status === 'unverified' ? 'Chưa có quyền' : 'Cần kiểm tra quyền'}
                      </Tag>
                    </div>
                    <div className="text-slate-500">
                      {item.dimensions ? `${item.dimensions.width}×${item.dimensions.height}px · ` : ''}
                      {(item.size_bytes / 1024).toFixed(1)} KB
                      {item.page_id ? ` · ${item.page_id}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate" title={item.source_attribution}>
                      {item.source_attribution}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        width={820}
        open={Boolean(previewItem)}
        title={previewItem?.title}
        onCancel={() => setPreviewItem(null)}
        footer={[
          previewItem && (
            <Button key="dl" type="primary" icon={<DownloadOutlined />} href={api.getMediaFileUrl(previewItem.id, true)}>
              Tải xuống
            </Button>
          ),
          <Button key="close" onClick={() => setPreviewItem(null)}>
            Đóng
          </Button>
        ]}
      >
        {previewItem && (
          <div className="space-y-3">
            {['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(previewItem.format_type) ? (
              <div className="flex justify-center bg-slate-100 p-4 rounded">
                <img src={api.getMediaFileUrl(previewItem.id)} alt={previewItem.title} className="max-h-[65vh] object-contain" />
              </div>
            ) : previewItem.format_type === 'html' ? (
              <iframe
                title={previewItem.title}
                src={api.getMediaFileUrl(previewItem.id)}
                className="w-full h-[560px] border border-slate-200 rounded bg-white"
              />
            ) : previewItem.is_rendered_video ? (
              <video controls src={api.getMediaFileUrl(previewItem.id)} className="w-full max-h-[60vh] rounded bg-black" />
            ) : (
              <div>
                <Alert
                  type="warning"
                  showIcon
                  className="mb-3"
                  message="Kịch bản video dạng văn bản (Markdown) — Không phải tệp video MP4 đã xuất bản."
                />
                <pre className="whitespace-pre-wrap text-xs bg-slate-50 p-4 rounded border border-slate-200 max-h-[60vh] overflow-auto">
                  {previewText}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={uploadOpen}
        title="Tải lên hình ảnh / video / tài nguyên thương hiệu"
        onCancel={() => setUploadOpen(false)}
        onOk={handleUpload}
        confirmLoading={uploading}
        okText="Tải lên"
      >
        <Form form={form} layout="vertical" size="small">
          <Form.Item label="Chọn tệp (.png, .jpg, .svg, .webp, .md, .mp4, .webm)" required>
            <Upload
              beforeUpload={() => false}
              maxCount={1}
              fileList={fileList}
              onChange={({ fileList: fl }) => setFileList(fl)}
            >
              <Button icon={<UploadOutlined />}>Chọn tệp từ máy tính</Button>
            </Upload>
          </Form.Item>
          <Form.Item name="title" label="Tên hiển thị">
            <Input placeholder="Để trống sẽ dùng tên gốc của tệp" />
          </Form.Item>
          <Form.Item name="category" label="Phân loại" rules={[{ required: true }]}>
            <Select options={Object.entries(CATEGORY_LABELS).map(([k, v]) => ({ value: k, label: v }))} />
          </Form.Item>
          <Form.Item name="page_id" label="Gắn cho Fanpage">
            <Select allowClear options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))} />
          </Form.Item>
          <Form.Item name="rights_status" label="Tình trạng bản quyền" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'verified', label: 'Đã xác nhận quyền sử dụng' },
                { value: 'needs_check', label: 'Cần kiểm tra quyền' },
                { value: 'unverified', label: 'Chưa được cấp quyền' }
              ]}
            />
          </Form.Item>
          <Form.Item name="source_attribution" label="Nguồn / Ghi chú bản quyền">
            <Input placeholder="vd: Ảnh chụp nội bộ, Stock có giấy phép thương mại..." />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(editingMedia)}
        title="Cập nhật nguồn & quyền sử dụng"
        onCancel={() => setEditingMedia(null)}
        onOk={handleSaveRights}
        okText="Lưu"
      >
        <Form form={rightsForm} layout="vertical" size="small">
          <Form.Item name="title" label="Tên tài nguyên" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="page_id" label="Fanpage">
            <Select allowClear options={fanpages.map((fp) => ({ value: fp.id, label: fp.id }))} />
          </Form.Item>
          <Form.Item name="rights_status" label="Quyền sử dụng">
            <Select
              options={[
                { value: 'verified', label: 'Đã xác nhận quyền' },
                { value: 'needs_check', label: 'Cần kiểm tra' },
                { value: 'unverified', label: 'Chưa xác nhận' }
              ]}
            />
          </Form.Item>
          <Form.Item name="source_attribution" label="Nguồn / Chi tiết bản quyền">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
