import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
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
  EditOutlined,
  CopyOutlined,
  EyeOutlined,
  StopOutlined,
  CheckCircleOutlined,
  UploadOutlined,
  DownloadOutlined,
  SettingOutlined
} from '@ant-design/icons';
import { AddFanpage } from '../components/FanpageActions';
import { FacebookConnectionWizard as ImportFacebookPages } from '../components/FacebookConnectionWizard';
import { api } from '../api/client';
import type { ContentExampleItem, FanpageConfig, TopicItem } from '../types';

interface FanpagesPageProps {
  refreshSignal: number;
  onDataChanged: () => void;
}

function splitLines(text?: string): string[] {
  return (typeof text === 'string' ? text : '')
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function joinLines(arr?: string[]): string {
  return (Array.isArray(arr) ? arr : []).join('\n');
}

// Send only changed fields. A round trip through the form can otherwise flatten
// custom offers, contacts, or formatting information from older profiles.
function changedFields(original: Partial<FanpageConfig>, edited: Partial<FanpageConfig>) {
  const patch: Record<string, unknown> = {};
  for (const [key, next] of Object.entries(edited)) {
    const prev = original[key as keyof FanpageConfig];
    if (JSON.stringify(prev) === JSON.stringify(next)) continue;
    if (next && typeof next === 'object' && !Array.isArray(next) && prev && typeof prev === 'object') {
      patch[key] = Object.fromEntries(Object.entries(next).filter(([field, value]) =>
        JSON.stringify(value) !== JSON.stringify(Reflect.get(prev, field))));
    } else patch[key] = next;
  }
  return patch;
}

export const FanpagesPage: React.FC<FanpagesPageProps> = ({ refreshSignal, onDataChanged }) => {
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [topics, setTopics] = useState<TopicItem[]>([]);
  const [reservedIds, setReservedIds] = useState<string[]>([]);
  const initialValues = useRef<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [topicFilter, setTopicFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [detailPage, setDetailPage] = useState<FanpageConfig | null>(null);
  const [detailExamples, setDetailExamples] = useState<ContentExampleItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<FanpageConfig | null>(null);
  const [cloneSource, setCloneSource] = useState<FanpageConfig | null>(null);
  const [cloneId, setCloneId] = useState('');
  const [cloneName, setCloneName] = useState('');
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm] = Form.useForm();
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fpRes, topicRes] = await Promise.all([
        api.getFanpages({
          q: q || undefined,
          topic: topicFilter || undefined,
          status: statusFilter || undefined,
          group: groupFilter || undefined,
          incomplete: incompleteOnly || undefined
        }),
        api.getTopics()
      ]);
      setFanpages(fpRes.fanpages);
      setGroups(fpRes.groups ?? []);
      setReservedIds(fpRes.reserved_ids ?? fpRes.fanpages.map(fp => fp.id));
      setTopics(topicRes.topics);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi tải danh sách Fanpage');
    } finally {
      setLoading(false);
    }
  }, [q, topicFilter, statusFilter, groupFilter, incompleteOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshSignal]);

  const openDetail = async (fp: FanpageConfig) => {
    setDetailPage(fp);
    try {
      const mem = await api.getContentMemory({ page_id: fp.id });
      setDetailExamples(mem.examples);
    } catch {
      setDetailExamples([]);
    }
  };

  const afterAdd = () => {
    setQ('');
    setTopicFilter('');
    setStatusFilter('');
    setGroupFilter('');
    setIncompleteOnly(false);
    onDataChanged();
  };

  const openEditModal = (fp: FanpageConfig) => {
    setEditingPage(fp);
    form.resetFields();
    const primaryHotline = fp.cta_rules?.verified_contacts?.find((c) => c.type === 'hotline')?.value ?? '';
    const offersLines = (fp.offers?.items ?? [])
      .map((it) => `${it.type}|${it.name}|${it.price ?? ''}|${it.promotion ?? ''}|${it.verified ? 'verified' : 'unverified'}`)
      .join('\n');

    initialValues.current = {
      id: fp.id,
      name: fp.name,
      group: fp.group || 'Chung',
      name_verified: fp.name_verified,
      status: fp.status,
      facebook_url: fp.facebook_url ?? '',
      topic_codes: (fp.topics ?? []).map(t => typeof t === 'string' ? t : t.code),
      audience_summary: fp.audience?.summary ?? '',
      audience_segments: joinLines(fp.audience?.segments),
      audience_verified: fp.audience?.verified ?? false,
      service_areas: joinLines(fp.service_area?.areas),
      service_area_verified: fp.service_area?.verified ?? false,
      hotline: primaryHotline,
      logo_path: fp.logo?.path ?? '',
      logo_rights_verified: fp.logo?.rights_verified ?? false,
      primary_color: fp.brand_colors?.primary ?? '',
      secondary_color: fp.brand_colors?.secondary ?? '',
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
      footer_scope: fp.footer?.scope === 'all' ? ['all'] : Array.isArray(fp.footer?.scope) ? fp.footer.scope : [],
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
    };
    form.setFieldsValue(initialValues.current);
    setModalOpen(true);
  };

  const handleSave = async () => {
    try {
      if (!editingPage) return;
      await form.validateFields();
      // Ant Design only validates mounted tabs. Preserve values from every unvisited tab.
      const values = form.getFieldsValue(true);
      setSaving(true);
      const topicMap = new Map(topics.map((t) => [t.code, t.label]));
      const toPayload = (vals: typeof values) => {
        const scope: string[] = Array.isArray(vals.footer_scope) ? vals.footer_scope : [];
        const codes: string[] = Array.isArray(vals.topic_codes) ? vals.topic_codes : [];
        const contacts = [...(editingPage.cta_rules?.verified_contacts ?? [])];
        const index = contacts.findIndex(c => c.type === 'hotline');
        const hotline = String(vals.hotline ?? '').trim();
        if (index >= 0) contacts.splice(index, 1);
        if (hotline) contacts.unshift({ type: 'hotline', value: hotline, label: 'Hotline liên hệ', verified: true });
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
          group: vals.group?.trim() || 'Chung',
          name_verified: Boolean(vals.name_verified),
          status: vals.status,
          facebook_url: vals.facebook_url?.trim() || null,
          timezone: 'Asia/Ho_Chi_Minh',
          topics: codes.map((c) => ({ code: c, label: topicMap.get(c) ?? c })),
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
            font_family: vals.font_family?.trim() || '',
            design_style: vals.design_style?.trim() || '',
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
            verified_contacts: contacts,
            cta_templates: splitLines(vals.cta_templates),
            guidelines: vals.cta_guidelines?.trim() || ''
          },
          footer: {
            text: vals.footer_text ?? '',
            scope: scope.includes('all') ? 'all' : scope,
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
        return payload;
      };
      const patch = changedFields(toPayload(initialValues.current), toPayload(values));
      await api.updateFanpage(editingPage.id, patch);
      message.success(`Đã cập nhật Fanpage "${editingPage.id}"`);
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

  const handleImportSubmit = async () => {
    if (!importText.trim()) {
      message.error('Vui lòng dán nội dung CSV hoặc JSON');
      return;
    }
    setImporting(true);
    try {
      const res = await api.importFanpages({ format: importFormat, content: importText });
      if (res.rejected_count > 0) {
        message.warning(
          `Đã nhập ${res.imported_count} Fanpage; từ chối ${res.rejected_count} dòng (${res.rejected
            .map((r) => `Dòng ${r.row}: ${r.errors.join(', ')}`)
            .join(' | ')})`
        );
      } else {
        message.success(`Nhập thành công ${res.imported_count} Fanpage.`);
      }
      setImportOpen(false);
      setImportText('');
      await loadData();
      onDataChanged();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Lỗi nhập danh sách Fanpage');
    } finally {
      setImporting(false);
    }
  };

  const handleBatchUpdate = async () => {
    try {
      const vals = await batchForm.validateFields();
      const patch: Record<string, unknown> = {};
      if (vals.group) patch.group = vals.group;
      if (vals.status) patch.status = vals.status;
      if (typeof vals.posts_per_day === 'number') patch.posts_per_day = vals.posts_per_day;
      if (typeof vals.max_hashtags === 'number') patch.max_hashtags = vals.max_hashtags;
      if (vals.forbid_markdown_bold !== undefined) patch.forbid_markdown_bold = vals.forbid_markdown_bold;

      const res = await api.batchUpdateFanpages(selectedRowKeys.map(String), patch);
      message.success(`Đã cập nhật hàng loạt ${res.updated_count} Fanpage.`);
      setBatchOpen(false);
      batchForm.resetFields();
      setSelectedRowKeys([]);
      await loadData();
      onDataChanged();
    } catch (err) {
      if (err instanceof Error) message.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <Alert
        type="info"
        showIcon
        message="Thêm Fanpage bằng tên hoặc nhập từ Facebook"
        description="Chọn Sửa để thêm hotline, chủ đề và quy tắc nội dung. Cần chọn chủ đề phù hợp trước khi giao việc."
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <Space wrap>
            <Input.Search
              placeholder="Tìm theo ID, tên, nhóm..."
              allowClear
              style={{ width: 220 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <Select
              allowClear
              placeholder="Nhóm Fanpage"
              style={{ width: 160 }}
              value={groupFilter || undefined}
              onChange={(v) => setGroupFilter(v ?? '')}
              options={groups.map((g) => ({ value: g, label: g }))}
            />
            <Select
              allowClear
              placeholder="Lọc chủ đề"
              style={{ width: 160 }}
              value={topicFilter || undefined}
              onChange={(v) => setTopicFilter(v ?? '')}
              options={topics.map((t) => ({ value: t.code, label: `${t.label} (${t.code})` }))}
            />
            <Select
              allowClear
              placeholder="Trạng thái"
              style={{ width: 140 }}
              value={statusFilter || undefined}
              onChange={(v) => setStatusFilter(v ?? '')}
              options={[
                { value: 'active', label: 'Đang dùng' },
                { value: 'sample', label: 'Mẫu V1' },
                { value: 'inactive', label: 'Ngừng sử dụng' }
              ]}
            />
            <Checkbox checked={incompleteOnly} onChange={(e) => setIncompleteOnly(e.target.checked)}>
              Thiếu thông tin
            </Checkbox>
          </Space>

          <Space wrap>
            {selectedRowKeys.length > 0 && (
              <Button icon={<SettingOutlined />} onClick={() => setBatchOpen(true)}>
                Sửa hàng loạt ({selectedRowKeys.length})
              </Button>
            )}
            <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
              Nhập CSV / JSON
            </Button>
            <Button icon={<DownloadOutlined />} href={api.getFanpageExportUrl('csv')}>
              Xuất CSV
            </Button>
            <ImportFacebookPages onAdded={afterAdd} />
            <AddFanpage reservedIds={reservedIds} onAdded={afterAdd} />
          </Space>
        </div>

        <Table<FanpageConfig>
          rowKey="id"
          loading={loading}
          dataSource={fanpages}
          pagination={{ pageSize: 10 }}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          scroll={{ x: 1060 }}
          columns={[
            {
              title: 'Fanpage & Phân nhóm',
              render: (_, fp) => (
                <div>
                  <div className="font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                    <span
                      className="inline-block w-3 h-3 rounded-full border border-slate-200"
                      style={{ backgroundColor: fp.brand_colors?.primary || '#cbd5e1' }}
                    />
                    {fp.facebook_avatar_url && <img alt="" width={32} height={32} referrerPolicy="no-referrer" className="rounded-full" src={fp.facebook_avatar_url} />}
                    {fp.name}
                    {!fp.name_verified && <Tag color="gold">Tên chưa xác nhận</Tag>}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {fp.facebook_url && <div><a href={fp.facebook_url} target="_blank" rel="noopener noreferrer">{fp.facebook_page_id ? 'Page ID ' + fp.facebook_page_id : 'Xem trên Facebook'}</a></div>}
                    {!fp.facebook_url && fp.facebook_page_id && <div>Page ID {fp.facebook_page_id}</div>}
                    <span className="font-mono">ID: {fp.id}</span> · <Tag>{fp.group || 'Chung'}</Tag>
                  </div>
                </div>
              )
            },
            {
              title: 'Hoàn thiện hồ sơ',
              width: 190,
              render: (_, fp) => (
                <div className="text-xs">
                  <Progress percent={fp.completeness?.score_percent ?? 0} size="small" strokeColor="#F37021" />
                  <div className="text-[11px] text-slate-500">
                    Thiếu {fp.completeness?.missing_fields?.length ?? 0} mục xác minh
                  </div>
                </div>
              )
            },
            {
              title: 'Chủ đề',
              render: (_, fp) => (
                <Space wrap size={[4, 4]}>
                  {!fp.topics?.length && <Button size="small" type="link" onClick={() => openEditModal(fp)}>Thêm chủ đề</Button>}
                  {(fp.topics ?? []).map((t) => (
                    <Tag key={t.code} color="orange">
                      {t.label} ({t.code})
                    </Tag>
                  ))}
                </Space>
              )
            },
            {
              title: 'Quy tắc & Bộ nhớ',
              render: (_, fp) => (
                <div className="text-xs space-y-1">
                  <div>
                    Markdown đậm: {fp.formatting_rules?.forbid_markdown_bold ? <Tag color="red">Cấm **</Tag> : <Tag>Cho phép</Tag>}
                  </div>
                  <div className="text-slate-500">
                    Bài sync: <strong>{fp.post_count ?? 0}</strong> · Mẫu hay: <strong>{fp.examples_count ?? 0}</strong>
                  </div>
                </div>
              )
            },
            {
              title: 'Trạng thái',
              dataIndex: 'status',
              width: 120,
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
              title: 'Thao tác',
              width: 240,
              render: (_, fp) => (
                <Space size="small" wrap>
                  <Button size="small" icon={<EyeOutlined />} onClick={() => openDetail(fp)}>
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
                  <Popconfirm
                    title={fp.status === 'inactive' ? 'Kích hoạt lại Fanpage?' : 'Ngừng sử dụng Fanpage này?'}
                    onConfirm={() => handleToggleStatus(fp)}
                  >
                    <Button
                      size="small"
                      danger={fp.status !== 'inactive'}
                      icon={fp.status === 'inactive' ? <CheckCircleOutlined /> : <StopOutlined />}
                    >
                      {fp.status === 'inactive' ? 'Bật lại' : 'Ngừng'}
                    </Button>
                  </Popconfirm>
                </Space>
              )
            }
          ]}
        />
      </Card>

      <Drawer
        width={780}
        open={Boolean(detailPage)}
        onClose={() => setDetailPage(null)}
        title={detailPage ? `Hồ sơ thương hiệu: ${detailPage.name}` : ''}
      >
        {detailPage && (
          <div className="space-y-5">
            {detailPage.completeness && detailPage.completeness.missing_fields.length > 0 && (
              <Alert
                type="warning"
                showIcon
                message={`Hồ sơ hoàn thiện ${detailPage.completeness.score_percent}% — Vẫn có thể tạo bản nháp nhưng cần cảnh báo các trường thiếu`}
                description={`Thiếu xác minh: ${detailPage.completeness.missing_fields.join(', ')}`}
              />
            )}

            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="ID & Nhóm">
                <code>{detailPage.id}</code> · <Tag>{detailPage.group || 'Chung'}</Tag>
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
              <Descriptions.Item label="Nội dung bị cấm">{detailPage.prohibited_content?.join(' | ') || 'Chưa có'}</Descriptions.Item>
            </Descriptions>

            <div>
              <Typography.Title level={5}>Kho Content Examples riêng của Fanpage ({detailExamples.length})</Typography.Title>
              {detailExamples.length === 0 ? (
                <Empty description="Chưa có bài mẫu yêu thích nào cho Fanpage này." />
              ) : (
                <div className="space-y-2">
                  {detailExamples.map((ex) => (
                    <Card key={ex.id} size="small">
                      <div className="flex justify-between items-center text-xs mb-1">
                        <Tag color="green">{ex.rating}</Tag>
                        <span className="font-mono text-slate-400">{ex.created_at}</span>
                      </div>
                      <div className="text-xs whitespace-pre-wrap">{ex.caption}</div>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        width={720}
        open={importOpen}
        title="Nhập nhiều Fanpage từ CSV hoặc JSON"
        onCancel={() => setImportOpen(false)}
        onOk={handleImportSubmit}
        confirmLoading={importing}
        okText="Kiểm tra & Nhập Fanpage"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select
              value={importFormat}
              onChange={(v) => setImportFormat(v)}
              style={{ width: 180 }}
              options={[
                { value: 'csv', label: 'Định dạng CSV' },
                { value: 'json', label: 'Định dạng JSON' }
              ]}
            />
            <Space>
              <Button size="small" icon={<DownloadOutlined />} href={api.getFanpageTemplateUrl('csv')}>
                Tải template CSV
              </Button>
              <Button size="small" icon={<DownloadOutlined />} href={api.getFanpageTemplateUrl('json')}>
                Tải template JSON
              </Button>
            </Space>
          </div>
          <Input.TextArea
            rows={10}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            className="font-mono text-xs"
            placeholder={
              importFormat === 'csv'
                ? 'id,name,name_verified,group,status,facebook_url,topics,hotline,primary_color,secondary_color,forbid_markdown_bold,footer_text,footer_scope,voice'
                : '[{"id":"page-01","name":"Tên page","topics":[{"code":"football","label":"Bóng đá"}]}]'
            }
          />
        </div>
      </Modal>

      <Modal
        open={batchOpen}
        title={`Chỉnh sửa hàng loạt (${selectedRowKeys.length} Fanpage)`}
        onCancel={() => setBatchOpen(false)}
        onOk={handleBatchUpdate}
        okText="Áp dụng"
      >
        <Form form={batchForm} layout="vertical" size="small">
          <Form.Item name="group" label="Đổi nhóm Fanpage (bỏ trống nếu giữ nguyên)">
            <Input placeholder="vd: Nhóm Bóng Đá" />
          </Form.Item>
          <Form.Item name="status" label="Đổi trạng thái">
            <Select
              allowClear
              options={[
                { value: 'active', label: 'Đang dùng' },
                { value: 'inactive', label: 'Ngừng sử dụng' }
              ]}
            />
          </Form.Item>
          <Form.Item name="posts_per_day" label="Số bài mỗi ngày">
            <InputNumber min={1} max={10} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="max_hashtags" label="Hashtag tối đa">
            <InputNumber min={0} max={30} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="forbid_markdown_bold" label="Cấm Markdown **in đậm**">
            <Select
              allowClear
              options={[
                { value: true, label: 'Cấm **' },
                { value: false, label: 'Cho phép **' }
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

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
        title={`Chỉnh sửa Fanpage · ${editingPage?.id ?? ''}`}
        onCancel={() => setModalOpen(false)}
        onOk={handleSave}
        confirmLoading={saving}
        okText="Lưu thay đổi"
      >
        <Form form={form} layout="vertical" size="small">
          <Tabs
            key={editingPage?.id}
            items={[
              {
                key: 'general',
                label: '1. Thông tin chung',
                children: (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
                    <Form.Item name="id" label="ID nội bộ (slug)" rules={[{ required: true }]}>
                      <Input disabled={Boolean(editingPage)} placeholder="vd: fpt-cong-nghe" />
                    </Form.Item>
                    <Form.Item name="name" label="Tên Fanpage" rules={[{ required: true, whitespace: true }]}>
                      <Input placeholder="Tên chính thức hoặc tên nháp" />
                    </Form.Item>
                    <Form.Item name="group" label="Nhóm Fanpage">
                      <Input placeholder="vd: Bóng đá, Viễn thông..." />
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
                    <Form.Item name="facebook_url" label="URL Facebook (kiểm tra trùng)">
                      <Input placeholder="https://facebook.com/..." />
                    </Form.Item>
                    <Form.Item name="hotline" label="Hotline xác nhận">
                      <Input placeholder="vd: 0342.582.999" />
                    </Form.Item>
                    <Form.Item name="topic_codes" label="Danh mục chủ đề">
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
