import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Input, Select, Space, message } from 'antd';
import { DownloadOutlined, PictureOutlined, SaveOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { FanpageConfig, PostRecord, PosterTemplateCatalog } from '../types';

export const PosterTemplateStudio: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const [catalog, setCatalog] = useState<PosterTemplateCatalog | null>(null);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [profileId, setProfileId] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pngLoading, setPngLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [form] = Form.useForm();

  useEffect(() => {
    Promise.all([api.getPosterTemplates(), api.getFanpages()]).then(([result, fanpageResult]) => {
      setCatalog(result);
      setFanpages(fanpageResult.fanpages);
      const first = fanpageResult.fanpages[0];
      const defaultTopic = first?.topics?.[0]?.code;
      const firstHotline = first?.cta_rules?.verified_contacts?.find((contact) => contact.type === 'hotline' && contact.verified)?.value;
      const firstScope = Array.isArray(first?.footer?.scope) ? first.footer.scope : String(first?.footer?.scope ?? '').split(',').map((item) => item.trim());
      setProfileId(first?.id ?? '');
      form.setFieldsValue({
        template_code: 'brand-general',
        size_code: 'square',
        profile_id: first?.id,
        topic: defaultTopic,
        hotline: firstHotline ?? '',
        footer: first?.footer?.exact_match && firstScope.includes(defaultTopic ?? '') ? first.footer.text : '',
        primary_color: first?.brand_colors?.verified && first.brand_colors.primary ? first.brand_colors.primary : '#F37021',
        secondary_color: first?.brand_colors?.verified && first.brand_colors.secondary ? first.brand_colors.secondary : '#FFFFFF',
        background_color: '#101B2B'
      });
      if (first) void api.getPosts({ page_id: first.id }).then((response) => setPosts(response.posts));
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

  const applyProfile = (id: string, topicCode?: string) => {
    const page = fanpages.find((item) => item.id === id);
    if (!page) return;
    const topic = topicCode ?? page.topics?.[0]?.code;
    const verifiedHotline = page.cta_rules?.verified_contacts?.find((contact) => contact.type === 'hotline' && contact.verified)?.value;
    const scope = Array.isArray(page.footer?.scope) ? page.footer.scope : String(page.footer?.scope ?? '').split(',').map((item) => item.trim());
    form.setFieldsValue({
      topic,
      hotline: verifiedHotline ?? '',
      footer: page.footer?.exact_match && scope.includes(topic ?? '') ? page.footer.text : '',
      primary_color: page.brand_colors?.verified && page.brand_colors.primary ? page.brand_colors.primary : '#F37021',
      secondary_color: page.brand_colors?.verified && page.brand_colors.secondary ? page.brand_colors.secondary : '#FFFFFF'
    });
  };

  const changeProfile = (id: string) => {
    setProfileId(id);
    form.setFieldValue('post_uid', undefined);
    const page = fanpages.find((item) => item.id === id);
    applyProfile(id);
    void api.getPosts({ page_id: id }).then((response) => setPosts(response.posts)).catch(() => setPosts([]));
    if (page) form.setFieldValue('profile_id', page.id);
  };

  const changePost = (uid?: string) => {
    const post = posts.find((item) => item.uid === uid);
    if (post) applyProfile(post.page_id, post.topic);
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

  const saveToMedia = async () => {
    try {
      const values = await form.validateFields();
      setSaveLoading(true);
      const result = await api.savePosterPng({
        template_code: values.template_code,
        size_code: values.size_code,
        title: values.title,
        body: values.body,
        kicker: values.kicker,
        cta: values.cta,
        hotline: values.hotline,
        footer: values.footer,
        primary_color: values.primary_color,
        secondary_color: values.secondary_color,
        background_color: values.background_color,
        post_uid: values.post_uid || undefined
      });
      message.success(result.post ? 'Poster đã lưu vào Kho Media và gắn vào bài. Hãy kiểm tra quyền sử dụng và duyệt lại nội dung.' : 'Poster đã lưu vào Kho Media; trạng thái quyền sử dụng là cần kiểm tra.');
      onSaved?.();
    } catch (error) {
      if (error instanceof Error) message.error(error.message);
    } finally {
      setSaveLoading(false);
    }
  };

  return (
    <Card title="Poster Template Studio (SVG cục bộ)" className="mt-4">
      <Alert
        type="info"
        showIcon
        className="mb-4"
        message="Tạo poster vector từ văn bản và màu sắc do người dùng cung cấp."
        description="Không tự chèn logo, giá hay ưu đãi. Chọn hồ sơ để điền màu, hotline và footer có xác minh; poster lưu có trạng thái quyền sử dụng cần kiểm tra. Gắn poster vào bài sẽ hủy hiệu lực duyệt cũ nếu nội dung đã được duyệt. Tải/lưu PNG cần Chromium/Chrome headless và font hỗ trợ tiếng Việt trên backend."
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Form form={form} layout="vertical" size="small" className="max-w-2xl">
          <Form.Item name="profile_id" label="Hồ sơ Fanpage local">
            <Select options={fanpages.map((item) => ({ value: item.id, label: item.id }))} onChange={changeProfile} />
          </Form.Item>
          <Form.Item name="topic" label="Chủ đề cho footer">
            <Select options={(fanpages.find((item) => item.id === profileId)?.topics ?? []).map((item) => ({ value: item.code, label: `${item.label} (${item.code})` }))} onChange={(value) => applyProfile(profileId, value)} />
          </Form.Item>
          <Form.Item name="post_uid" label="Gắn poster vào bài (không bắt buộc)">
            <Select allowClear placeholder="Chỉ lưu vào Kho Media" options={posts.map((item) => ({ value: item.uid, label: `${item.post_id} · ${item.topic} · ${item.v2_status}` }))} onChange={changePost} />
          </Form.Item>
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
            <Button icon={<SaveOutlined />} loading={saveLoading} onClick={() => void saveToMedia()}>Lưu PNG vào Kho Media</Button>
          </Space>
        </Form>
        <div className="min-h-64 rounded border border-slate-200 bg-slate-50 flex items-center justify-center p-3">
          {previewUrl ? <img src={previewUrl} alt="Poster preview" className="max-h-[620px] max-w-full object-contain shadow" /> : <span className="text-sm text-slate-500">Preview poster sẽ hiện tại đây.</span>}
        </div>
      </div>
    </Card>
  );
};
