import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  CopyOutlined,
  EyeOutlined,
  StopOutlined,
  CheckCircleOutlined
} from '@ant-design/icons';
import { api } from '../api/client';
import type { FanpageConfig, TopicItem } from '../types';

interface FanpagesPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

function splitLines(text?: string): string[] {
  return (text ?? '')
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinLines(arr?: string[]): string {
  return (arr ?? []).join('\n');
}

export const FanpagesPage: React.FC<FanpagesPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [template, setTemplate] = useState<FanpageConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [topicFilter, setTopicFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [detailPage, setDetailPage] = useState<FanpageConfig | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<FanpageConfig | null>(null);
  const [cloneSource, setCloneSource] = useState<FanpageConfig | null>(null);
  const [cloneId, setCloneId] = useState('');
  const [cloneName, setCloneName] = useState('');
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fpRes, topicRes] = await Promise.all([
        api.getFanpages({ q: q || undefined, topic: topicFilter || undefined, status: statusFilter || undefined }),
        api.getTopics()
      ]);
      setFanpages(fpRes.fanpages);
      setTemplate(fpRes.template);
      setTopics(topicRes.topics);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải danh sách Fanpage');
    } finally {
      setLoading(false);
    }
  }, [q, topicFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const openCreateModal = () => {
    setEditingPage(null);
    form.resetFields();
    form.setFieldsValue({
      id: '',
      name: '',
      name_verified: false,
      status: 'active',
      facebook_url: '',
      topic_codes: ['football'],
      audience_summary: '',
      audience_segments: '',
      audience_verified: false,
      service_areas: '',
      service_area_verified: false,
      hotline: '',
      logo_path: '',
      logo_rights_verified: false,
      primary_color: template?.brand_colors?.primary || '#F37021',
      secondary_color: template?.brand_colors?.secondary || '#FFFFFF',
      font_family: template?.brand_colors?.font_family || 'Segoe UI / Be Vietnam Pro / sans-serif',
      design_style: template?.brand_colors?.design_style || '',
      brand_colors_verified: false,
      voice: '',
      post_length: template?.tone?.post_length || '120-260 từ',
      headline_style: template?.tone?.headline_style || '',
      cta_required_topics: [],
      cta_templates: '',
      cta_guidelines: '',
      footer_text: '',
      footer_scope: [],
      forbid_markdown_bold: true,
      hashtags_before_footer: true,
      max_hashtags: 5,
      default_hashtags: '',
      forbidden_words: '',
      prohibited_content: '',
      offers_verified: false,
      offers_validity: '',
      offers_items_text: '',
      approved_sources_verified: false,
      approved_domains: '',
      preferred_sources: '',
      blocked_sources: '',
      verification_rule: template?.approved_sources?.verification_rule || '',
      posts_per_day: 1,
      suggested_slots: '07:00\n11:30\n18:00',
      active_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      mix_promo: 20,
      mix_evergreen: 50,
      mix_news: 30,
      suggested_times_verified: false,
      notes: ''
    });
    setModalOpen(true);
  };

  const openEditModal = (fp: FanpageConfig) => {
    setEditingPage(fp);
    const primaryHotline = fp.cta_rules?.verified_contacts?.find((c) => c.type === 'hotline')?.value ?? '';
    const offersLines = (fp.offers?.items ?? [])
      .map((it) => `${it.type}|${it.name}|${it.price ?? ''}|${it.promotion ?? ''}|${it.verified ? 'verified' : 'unverified'}`)
      .join('\n');

    form.setFieldsValue({
      id: fp.id,
      name: fp.name,
      name_verified: fp.name_verified,
      status: fp.status,
      facebook_url: fp.facebook_url ?? '',
      topic_codes: fp.topics.map((t) => t.code),
      audience_summary: fp.audience?.summary ?? '',
      audience_segments: joinLines(fp.audience?.segments),
      audience_verified: fp.audience?.verified ?? false,
      service_areas: joinLines(fp.service_area?.areas),
      service_area_verified: fp.service_area?.verified ?? false,
      hotline: primaryHotline,
      logo_path: fp.logo?.path ?? '',
      logo_rights_verified: fp.logo?.rights_verified ?? false,
      primary_color: fp.brand_colors?.primary ?? '#F37021',
      secondary_color: fp.brand_colors?.secondary ?? '#FFFFFF',
      font_family: fp.brand_colors?.font_family ?? '',
      design_style: fp.brand_colors?.design_style ?? '',
      brand_colors_verified: fp.brand_colors?.verified ?? false,
      voice: fp.tone?.voice ?? '',
      post_length: fp.tone?.post_length ?? '',
      headline_style: fp.tone?.headline_style ?? '',
      cta_required_topics: fp.cta_rules?.required_for_topics ?? [],
      cta_templates: joinLines(fp.cta_rules?.cta_templates),
      cta_guidelines: fp.cta_rules?.guidelines ?? '',
      footer_text: fp.footer?.text ?? '',
      footer_scope: fp.footer?.scope === 'all' ? ['all'] : fp.footer?.scope ?? [],
      forbid_markdown_bold: fp.formatting_rules?.forbid_markdown_bold ?? false,
      hashtags_before_footer: fp.formatting_rules?.hashtags_before_footer !== false,
      max_hashtags: fp.formatting_rules?.max_hashtags ?? 5,
      default_hashtags: joinLines(fp.formatting_rules?.default_hashtags),
      forbidden_words: joinLines(fp.formatting_rules?.forbidden_words),
      prohibited_content: joinLines(fp.prohibited_content),
      offers_verified: fp.offers?.verified ?? false,
      offers_validity: fp.offers?.validity_period ?? '',
      offers_items_text: offersLines,
      approved_sources_verified: fp.approved_sources?.verified ?? false,
      approved_domains: joinLines(fp.approved_sources?.domains),
      preferred_sources: joinLines(fp.approved_sources?.preferred_sources),
      blocked_sources: joinLines(fp.approved_sources?.blocked_sources),
      verification_rule: fp.approved_sources?.verification_rule ?? '',
      posts_per_day: fp.suggested_times?.posts_per_day ?? 1,
      suggested_slots: joinLines(fp.suggested_times?.slots),
      active_days: fp.suggested_times?.active_days ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      mix_promo: fp.suggested_times?.content_mix?.promo ?? 20,
      mix_evergreen: fp.suggested_times?.content_mix?.evergreen ?? 50,
      mix_news: fp.suggested_times?.content_mix?.news ?? 30,
      suggested_times_verified: fp.suggested_times?.verified ?? false,
      notes: fp.notes ?? ''
    });
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      const vals = await form.validateFields();
      setSaving(true);
      const topicMap = new Map(topics.map((t) => [t.code, t.label]));
      const offerItems = (vals.offers_items_text ?? '')
        .split(/\r?\n/)
        .map((line: string) => line.trim())
        .filter(Boolean)
        .map((line: string) => {
          const [typeRaw, name, price, promotion, ver] = line.split('|').map((s) => s.trim());
          return {
            type: typeRaw === 'product' ? ('product' as const) : ('service' as const),
            name: name || line,
            price: price || undefined,
            promotion: promotion || undefined,
            verified: ver === 'verified'
          };
        });

      const payload: Partial<FanpageConfig> = {
        id: vals.id.trim().toLowerCase(),
        name: vals.name.trim(),
        name_verified: Boolean(vals.name_verified),
        status: vals.status,
        facebook_url: vals.facebook_url?.trim() || null,
        timezone: 'Asia/Ho_Chi_Minh',
        topics: (vals.topic_codes as string[]).map((c) => ({ code: c, label: topicMap.get(c) ?? c })),
        audience: {
          verified: Boolean(vals.audience_verified),
          summary: vals.audience_summary?.trim() || null,
          segments: splitLines(vals.audience_segments)
        },
        service_area: {
          verified: Boolean(vals.service_area_verified),
          areas: splitLines(vals.service_areas)
        },
        logo: {
          path: vals.logo_path?.trim() || null,
          rights_verified: Boolean(vals.logo_rights_verified),
          usage_policy: editingPage?.logo?.usage_policy || 'Chỉ sử dụng logo khi có file gốc và xác nhận quyền sử dụng.'
        },
        brand_colors: {
          primary: vals.primary_color?.trim() || null,
          secondary: vals.secondary_color?.trim() || null,
          font_family: vals.font_family?.trim() || undefined,
          design_style: vals.design_style?.trim() || undefined,
          verified: Boolean(vals.brand_colors_verified)
        },
        tone: {
          language: 'vi',
          voice: vals.voice?.trim() || '',
          post_length: vals.post_length?.trim() || '',
          headline_style: vals.headline_style?.trim() || ''
        },
        cta_rules: {
          required_for_topics: vals.cta_required_topics ?? [],
          verified_contacts: vals.hotline?.trim()
            ? [{ type: 'hotline', value: vals.hotline.trim(), label: 'Hotline liên hệ', verified: true }]
            : [],
          cta_templates: splitLines(vals.cta_templates),
          guidelines: vals.cta_guidelines?.trim() || ''
        },
        footer: {
          text: vals.footer_text ?? '',
          scope: (vals.footer_scope as string[]).includes('all') ? 'all' : vals.footer_scope ?? [],
          position: 'end',
          exact_match: true
        },
        formatting_rules: {
          forbid_markdown_bold: Boolean(vals.forbid_markdown_bold),
          hashtags_before_footer: Boolean(vals.hashtags_before_footer),
          max_hashtags: Number(vals.max_hashtags ?? 5),
          default_hashtags: splitLines(vals.default_hashtags),
          forbidden_words: splitLines(vals.forbidden_words)
        },
        prohibited_content: splitLines(vals.prohibited_content),
        offers: {
          verified: Boolean(vals.offers_verified),
          validity_period: vals.offers_validity?.trim() || null,
          items: offerItems
        },
        approved_sources: {
          verified: Boolean(vals.approved_sources_verified),
          domains: splitLines(vals.approved_domains),
          preferred_sources: splitLines(vals.preferred_sources),
          blocked_sources: splitLines(vals.blocked_sources),
          verification_rule: vals.verification_rule?.trim() || ''
        },
        suggested_times: {
          verified: Boolean(vals.suggested_times_verified),
          slots: splitLines(vals.suggested_slots),
          posts_per_day: Number(vals.posts_per_day ?? 1),
          active_days: vals.active_days ?? [],
          content_mix: {
            promo: Number(vals.mix_promo ?? 0),
            evergreen: Number(vals.mix_evergreen ?? 0),
            news: Number(vals.mix_news ?? 0)
          }
        },
        notes: vals.notes?.trim() || ''
      };

      if (editingPage) {
        await api.updateFanpage(editingPage.id, payload);
        message.success(`Đã cập nhật Fanpage "${editingPage.id}"`);
      } else {
        await api.createFanpage(payload);
        message.success(`Đã thêm Fanpage "${payload.id}"`);
      }
      setModalOpen(false);
      await loadData();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleClone = async () => {
    if (!cloneSource) return;
    try {
      await api.cloneFanpage(cloneSource.id, { id: cloneId.trim().toLowerCase(), name: cloneName.trim() });
      message.success(`Đã sao chép cấu hình sang "${cloneId.trim().toLowerCase()}"`);
      setCloneSource(null);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi sao chép Fanpage');
    }
  };

  const handleToggleStatus = async (fp: FanpageConfig) => {
    const next = fp.status === 'inactive' ? 'active' : 'inactive';
    try {
      await api.setFanpageStatus(fp.id, next);
      message.success(next === 'inactive' ? `Đã ngừng sử dụng "${fp.id}"` : `Đã kích hoạt lại "${fp.id}"`);
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi đổi trạng thái Fanpage');
    }
  };

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Quản lý Bộ nhớ thương hiệu (Schema 2.0) — Sẵn sàng mở rộng 10–100 Fanpage"
        description="Mỗi Fanpage lưu tại knowledge/fanpages/<id>.json để đồng bộ trực tiếp với bộ Skills Antigravity. Các trường chưa xác nhận được đánh dấu rõ ràng để AI không bịa dữ liệu."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Input.Search
              placeholder="Tìm theo ID, tên, ghi chú..."
              allowClear
              style={{ width: 250 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Select
              allowClear
              placeholder="Lọc theo chủ đề"
              style={{ width: 170 }}
              value={topicFilter || undefined}
              onChange={(v) => setTopicFilter(v ?? '')}
              options={topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))}
            />
            <Select
              allowClear
              placeholder="Trạng thái"
              style={{ width: 150 }}
              value={statusFilter || undefined}
              onChange={(v) => setStatusFilter(v ?? '')}
              options={[
                { value: 'active', label: 'Đang dùng' },
                { value: 'sample', label: 'Mẫu V1' },
                { value: 'inactive', label: 'Ngừng sử dụng' }
              ]}
            />
          </Space>

          <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>
            Thêm Fanpage
          </Button>
        </div>

        <Table<FanpageConfig>
          rowKey="id"
          loading={loading}
          dataSource={fanpages}
          scroll={{ x: 960 }}
          columns={[
            {
              title: 'Fanpage',
              render: (_, fp) => (
                <div>
                  <div className="font-semibold text-slate-800 flex items-center gap-2">
                    <span
                      className="inline-block w-3 h-3 rounded-full border border-slate-200"
                      style={{ backgroundColor: fp.brand_colors?.primary || '#cbd5e1' }}
                    />
                    {fp.name}
                    {!fp.name_verified && <Tag color="gold">Tên chưa xác nhận</Tag>}
                  </div>
                  <div className="font-mono text-xs text-slate-500">ID: {fp.id}</div>
                </div>
              )
            },
            {
              title: 'Chủ đề',
              render: (_, fp) => (
                <Space wrap size={[4, 4]}>
                  {(fp.topics ?? []).map((t) => (
                    <Tag key={t.code} color="orange">
                      {t.label} ({t.code})
                    </Tag>
                  ))}
                </Space>
              )
            },
            {
              title: 'Quy tắc nổi bật',
              render: (_, fp) => (
                <div className="text-xs space-y-1">
                  <div>
                    Markdown đậm: {fp.formatting_rules?.forbid_markdown_bold ? <Tag color="red">Cấm **</Tag> : <Tag>Cho phép</Tag>}
                  </div>
                  <div>
                    Footer: {fp.footer?.text ? <span className="font-mono">{fp.footer.text}</span> : <span className="text-slate-400">Không</span>}
                  </div>
                </div>
              )
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              width: 130,
              render: (s: string) =>
                s === 'inactive' ? (
                  <Tag color="default">Ngừng sử dụng</Tag>
                ) : s === 'sample' ? (
                  <Tag color="blue">Hồ sơ mẫu</Tag>
                ) : (
                  <Tag color="green">Đang dùng</Tag>
                )
            },
            {
              title: 'Bài đã sync',
              dataIndex: 'post_count',
              width: 95,
              render: (c: number) => <span className="font-semibold">{c ?? 0}</span>
            },
            {
              title: 'Thao tác',
              width: 240,
              render: (_, fp) => (
                <Space size="small" wrap>
                  <Button size="small" icon={<EyeOutlined />} onClick={() => setDetailPage(fp)}>
                    Chi tiết
                  </Button>
                  <Button size="small" icon={<EditOutlined />} onClick={() => openEditModal(fp)}>
                    Sửa
                  </Button>
                  <Button
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={() => {
                      setCloneSource(fp);
                      setCloneId(`${fp.id}-copy`);
                      setCloneName(`${fp.name} (Bản sao)`);
                    }}
                  >
                    Sao chép
                  </Button>
                  <Button
                    size="small"
                    danger={fp.status !== 'inactive'}
                    icon={fp.status === 'inactive' ? <CheckCircleOutlined /> : <StopOutlined />}
                    onClick={() => handleToggleStatus(fp)}
                  >
                    {fp.status === 'inactive' ? 'Bật lại' : 'Ngừng'}
                  </Button>
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Drawer
        width={760}
        open={Boolean(detailPage)}
        onClose={() => setDetailPage(null)}
        title={detailPage ? `Hồ sơ thương hiệu: ${detailPage.name}` : ''}
      >
        {detailPage && (
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="ID nội bộ">
              <code>{detailPage.id}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Xác nhận tên thật">
              {detailPage.name_verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="gold">Chưa xác nhận</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="URL Facebook">{detailPage.facebook_url || 'Chưa gắn'}</Descriptions.Item>
            <Descriptions.Item label="Đối tượng khách hàng">
              {detailPage.audience?.verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="gold">Chưa xác nhận</Tag>}{' '}
              {detailPage.audience?.summary || 'Chưa có dữ liệu'}
            </Descriptions.Item>
            <Descriptions.Item label="Khu vực hoạt động">
              {detailPage.service_area?.verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="gold">Chưa xác nhận</Tag>}{' '}
              {detailPage.service_area?.areas?.join(', ') || 'Chưa xác nhận'}
            </Descriptions.Item>
            <Descriptions.Item label="Hotline xác nhận">
              {detailPage.cta_rules?.verified_contacts?.map((c) => `${c.value} (${c.label})`).join(', ') || 'Chưa có'}
            </Descriptions.Item>
            <Descriptions.Item label="Màu nhận diện & Logo">
              Chính: <code>{detailPage.brand_colors?.primary || 'N/A'}</code> · Phụ: <code>{detailPage.brand_colors?.secondary || 'N/A'}</code> ·
              Quyền Logo: {detailPage.logo?.rights_verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="red">Chưa cấp quyền</Tag>}
            </Descriptions.Item>
            <Descriptions.Item label="Footer & Phạm vi">
              <code>{detailPage.footer?.text || '(Trống)'}</code> · Scope: <code>{JSON.stringify(detailPage.footer?.scope)}</code>
            </Descriptions.Item>
            <Descriptions.Item label="Ưu đãi / Gói cước">
              {detailPage.offers?.verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="gold">Chưa xác nhận</Tag>}{' '}
              {detailPage.offers?.items?.length ? `${detailPage.offers.items.length} mục` : 'Chưa có gói cước/ưu đãi xác nhận'}
            </Descriptions.Item>
            <Descriptions.Item label="Nguồn tham khảo">
              {detailPage.approved_sources?.verified ? <Tag color="green">Đã xác nhận</Tag> : <Tag color="gold">Chưa cấu hình cố định</Tag>}{' '}
              {detailPage.approved_sources?.domains?.join(', ')}
            </Descriptions.Item>
            <Descriptions.Item label="Lịch đề xuất">
              {detailPage.suggested_times?.slots?.join(', ')} ({detailPage.suggested_times?.posts_per_day ?? 1} bài/ngày)
            </Descriptions.Item>
            <Descriptions.Item label="Nội dung bị cấm">{detailPage.prohibited_content?.join(' | ') || 'Chưa có'}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <Modal
        open={Boolean(cloneSource)}
        title={`Sao chép cấu hình từ "${cloneSource?.id}"`}
        onCancel={() => setCloneSource(null)}
        onOk={handleClone}
        okText="Sao chép"
      >
        <div className="space-y-3 pt-2">
          <div>
            <Typography.Text className="text-xs">ID Fanpage mới (chữ thường, gạch nối):</Typography.Text>
            <Input value={cloneId} onChange={(e) => setCloneId(e.target.value)} placeholder="vd: fpt-football-hcm" />
          </div>
          <div>
            <Typography.Text className="text-xs">Tên Fanpage mới:</Typography.Text>
            <Input value={cloneName} onChange={(e) => setCloneName(e.target.value)} />
          </div>
        </div>
      </Modal>

      <Modal
        width={880}
        open={modalOpen}
        title={editingPage ? `Chỉnh sửa Fanpage: ${editingPage.id}` : 'Thêm Fanpage mới (Schema 2.0)'}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={saving}
        okText={editingPage ? 'Lưu thay đổi' : 'Tạo Fanpage'}
      >
        <Form form={form} layout="vertical" size="small">
          <Tabs
            items={[
              {
                key: 'general',
                label: '1. Thông tin chung',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                    <Form.Item name="id" label="ID nội bộ (slug)" rules={[{ required: true }]}>
                      <Input disabled={Boolean(editingPage)} placeholder="vd: fpt-cong-nghe" />
                    </Form.Item>
                    <Form.Item name="name" label="Tên Fanpage" rules={[{ required: true }]}>
                      <Input placeholder="Tên chính thức hoặc tên nháp" />
                    </Form.Item>
                    <Form.Item name="name_verified" label="Tên thật đã xác nhận?" valuePropName="checked">
                      <Switch checkedChildren="Đã xác nhận" unCheckedChildren="Chưa xác nhận" />
                    </Form.Item>
                    <Form.Item name="status" label="Trạng thái">
                      <Select
                        options={[
                          { value: 'active', label: 'Đang dùng' },
                          { value: 'sample', label: 'Mẫu V1' },
                          { value: 'inactive', label: 'Ngừng sử dụng' }
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="facebook_url" label="URL Facebook (tùy chọn)">
                      <Input placeholder="https://facebook.com/..." />
                    </Form.Item>
                    <Form.Item name="hotline" label="Hotline xác nhận">
                      <Input placeholder="vd: 0342/582.999" />
                    </Form.Item>
                    <Form.Item name="topic_codes" label="Danh mục chủ đề" rules={[{ required: true }]} className="md:col-span-2">
                      <Select mode="multiple" options={topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))} />
                    </Form.Item>
                    <Form.Item name="audience_summary" label="Đối tượng khách hàng">
                      <Input />
                    </Form.Item>
                    <Form.Item name="audience_verified" label="Đã xác nhận đối tượng?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="service_areas" label="Khu vực hoạt động (mỗi dòng 1 vùng)">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="service_area_verified" label="Đã xác nhận khu vực?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                  </div>
                )
              },
              {
                key: 'brand',
                label: '2. Nhận diện thương hiệu',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                    <Form.Item name="primary_color" label="Màu sắc chủ đạo (Hex)">
                      <Input placeholder="#F37021" />
                    </Form.Item>
                    <Form.Item name="secondary_color" label="Màu sắc phụ (Hex)">
                      <Input placeholder="#FFFFFF" />
                    </Form.Item>
                    <Form.Item name="font_family" label="Font chữ">
                      <Input />
                    </Form.Item>
                    <Form.Item name="design_style" label="Phong cách thiết kế">
                      <Input />
                    </Form.Item>
                    <Form.Item name="brand_colors_verified" label="Đã xác nhận nhận diện màu?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="logo_rights_verified" label="Đã có quyền dùng Logo?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="logo_path" label="Đường dẫn file Logo (nếu có)" className="md:col-span-2">
                      <Input />
                    </Form.Item>
                  </div>
                )
              },
              {
                key: 'content',
                label: '3. Quy tắc Content',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                    <Form.Item name="voice" label="Giọng văn" className="md:col-span-2">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="post_length" label="Độ dài bài viết">
                      <Input />
                    </Form.Item>
                    <Form.Item name="headline_style" label="Phong cách đặt tiêu đề">
                      <Input />
                    </Form.Item>
                    <Form.Item name="footer_text" label="Footer bắt buộc">
                      <Input />
                    </Form.Item>
                    <Form.Item name="footer_scope" label="Phạm vi áp dụng footer">
                      <Select
                        mode="multiple"
                        options={[
                          { value: 'all', label: 'Tất cả chủ đề (all)' },
                          ...topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))
                        ]}
                      />
                    </Form.Item>
                    <Form.Item name="cta_required_topics" label="Chủ đề bắt buộc có CTA">
                      <Select mode="multiple" options={topics.map((t) => ({ value: t.code, label: t.label }))} />
                    </Form.Item>
                    <Form.Item name="max_hashtags" label="Số hashtag tối đa">
                      <InputNumber min={0} max={30} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="forbid_markdown_bold" label="Cấm Markdown **in đậm**?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="hashtags_before_footer" label="Hashtag phải đứng trước footer?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="forbidden_words" label="Từ ngữ bị cấm (mỗi dòng 1 từ/cụm từ)">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="prohibited_content" label="Nội dung không được phép đăng (mỗi dòng 1 mục)">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                  </div>
                )
              },
              {
                key: 'business',
                label: '4. Dữ liệu kinh doanh',
                children: (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                      <Form.Item name="offers_verified" label="Giá & ưu đãi đã xác nhận?" valuePropName="checked">
                        <Switch checkedChildren="Đã xác nhận" unCheckedChildren="Chưa xác nhận" />
                      </Form.Item>
                      <Form.Item name="offers_validity" label="Thời gian hiệu lực">
                        <Input placeholder="vd: 12/2026" />
                      </Form.Item>
                    </div>
                    <Form.Item
                      name="offers_items_text"
                      label="Sản phẩm / Dịch vụ (mỗi dòng: service|Tên|Giá|Khuyến mại|verified/unverified)"
                    >
                      <Input.TextArea rows={4} placeholder="service|Gói Wi-Fi Gia đình|Chưa xác nhận|Không|unverified" />
                    </Form.Item>
                  </div>
                )
              },
              {
                key: 'sources',
                label: '5. Nguồn thông tin',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                    <Form.Item name="approved_sources_verified" label="Nguồn cố định đã xác nhận?" valuePropName="checked" className="md:col-span-2">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="approved_domains" label="Website được phép tham khảo">
                      <Input.TextArea rows={3} />
                    </Form.Item>
                    <Form.Item name="preferred_sources" label="Nguồn tin ưu tiên">
                      <Input.TextArea rows={3} />
                    </Form.Item>
                    <Form.Item name="blocked_sources" label="Nguồn bị cấm">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="verification_rule" label="Quy tắc kiểm chứng">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                  </div>
                )
              },
              {
                key: 'schedule',
                label: '6. Lịch nội dung',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4">
                    <Form.Item name="posts_per_day" label="Số bài mỗi ngày">
                      <InputNumber min={1} max={10} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="suggested_times_verified" label="Lịch đã xác nhận?" valuePropName="checked">
                      <Switch />
                    </Form.Item>
                    <Form.Item name="active_days" label="Ngày hoạt động">
                      <Select
                        mode="multiple"
                        options={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => ({ value: d, label: d }))}
                      />
                    </Form.Item>
                    <Form.Item name="mix_promo" label="Tỷ lệ Quảng cáo (%)">
                      <InputNumber min={0} max={100} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="mix_evergreen" label="Tỷ lệ Tương tác (%)">
                      <InputNumber min={0} max={100} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="mix_news" label="Tỷ lệ Tin tức (%)">
                      <InputNumber min={0} max={100} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="suggested_slots" label="Khung giờ đề xuất (mỗi dòng HH:mm)" className="md:col-span-3">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                    <Form.Item name="notes" label="Ghi chú nội bộ" className="md:col-span-3">
                      <Input.TextArea rows={2} />
                    </Form.Item>
                  </div>
                )
              }
            ]}
          />
        </Form>
      </Modal>
    </div>
  );
};
