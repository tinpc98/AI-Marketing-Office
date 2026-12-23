import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Select, Space, message } from 'antd';
import { DownloadOutlined, PictureOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { PosterTemplateCatalog } from '../types';

export const PosterTemplateStudio: React.FC = () => {
  const [catalog, setCatalog] = useState<PosterTemplateCatalog | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pngLoading, setPngLoading] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    api.getPosterTemplates().then((result) => {
      setCatalog(result);
      form.setFieldsValue({ template_code: 'brand-general', size_code: 'square', primary_color: '#F37021', secondary_color: '#FFFFFF', background_color: '#101B2B' });
    }).catch((error) => message.error(error instanceof Error ? error.message : 'Không tải được mẫu poster'));
  }, [form]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const generate = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      const blob = await api.renderPoster(values);
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl(nextUrl);
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  const download = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = 'poster-ai-marketing-office.svg';
    link.click();
  };

  const downloadPng = async () => {
    try {
      const values = await form.validateFields();
      setPngLoading(true);
      const blob = await api.renderPosterPng(values);
      const pngUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = 'poster-ai-marketing-office.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    } finally {
      setPngLoading(false);
    }
  };

  return (
    <Card title="Poster Template Studio (SVG cục bộ)" className="mt-4">
      <Alert
        type="info"
        showIcon
        className="mb-4"
        message="Tạo poster vector từ văn bản và màu sắc do người dùng cung cấp."
        description="Studio không tự chèn logo, ảnh nền, giá, ưu đãi hay hotline. Chỉ nhập hotline/thông tin đã xác minh; nếu ghép asset khác sau khi tải xuống, hãy xác nhận quyền sử dụng trước khi duyệt bài. Tải PNG cần Chromium/Chrome trên máy chạy backend."
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Form form={form} layout="vertical" size="small" className="max-w-2xl">
          <Form.Item name="template_code" label="Mẫu" rules={[{ required: true }]}>
            <Select options={(catalog?.templates ?? []).map((item) => ({ value: item.code, label: item.label }))} />
          </Form.Item>
          <Form.Item name="size_code" label="Kích thước" rules={[{ required: true }]}>
            <Select options={(catalog?.sizes ?? []).map((item) => ({ value: item.code, label: `${item.label} px` }))} />
          </Form.Item>
          <Form.Item name="kicker" label="Dòng nhãn nhỏ"><Input maxLength={200} /></Form.Item>
          <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, max: 200 }]}><Input maxLength={200} /></Form.Item>
          <Form.Item name="body" label="Nội dung"><Input.TextArea rows={4} maxLength={1500} /></Form.Item>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3">
            <Form.Item name="cta" label="CTA đã xác minh"><Input maxLength={200} /></Form.Item>
            <Form.Item name="hotline" label="Hotline đã xác minh"><Input maxLength={200} /></Form.Item>
          </div>
          <Form.Item name="footer" label="Footer"><Input maxLength={200} /></Form.Item>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-3">
            <Form.Item name="primary_color" label="Màu chính"><Input placeholder="#F37021" /></Form.Item>
            <Form.Item name="secondary_color" label="Màu chữ"><Input placeholder="#FFFFFF" /></Form.Item>
            <Form.Item name="background_color" label="Nền"><Input placeholder="#101B2B" /></Form.Item>
          </div>
          <Space>
            <Button type="primary" icon={<PictureOutlined />} loading={loading} onClick={() => void generate()}>Tạo preview</Button>
            {previewUrl && <Button icon={<DownloadOutlined />} onClick={download}>Tải SVG</Button>}
            <Button icon={<DownloadOutlined />} loading={pngLoading} onClick={() => void downloadPng()}>Tải PNG</Button>
          </Space>
        </Form>
        <div className="min-h-64 rounded border border-slate-200 bg-slate-50 flex items-center justify-center p-3">
          {previewUrl ? <img src={previewUrl} alt="Poster preview" className="max-h-[620px] max-w-full object-contain shadow" /> : <span className="text-sm text-slate-500">Preview poster sẽ hiện tại đây.</span>}
        </div>
      </div>
    </Card>
  );
};
