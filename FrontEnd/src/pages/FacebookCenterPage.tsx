import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Avatar, Button, Card, Divider, Form, Input, Modal, Select, Space, Statistic, Switch,
  Table, Tabs, Tag, Typography, Upload, message
} from 'antd';
import {
  CheckCircleOutlined, DisconnectOutlined, FacebookOutlined, LinkOutlined, LoginOutlined, SendOutlined, UploadOutlined,
  SyncOutlined
} from '@ant-design/icons';
import { api } from '../api/client';
import type { FanpageConfig, MediaItem, MetaAccountConnection, MetaConnectionStatus, MetaPageConnection } from '../types';
import type { UploadFile } from 'antd/es/upload/interface';

const statusLabels: Record<string, string> = {
  not_configured: 'Chưa cấu hình Meta App', not_connected: 'Chưa kết nối', connected: 'Đã kết nối',
  missing_permissions: 'Thiếu quyền', token_expired: 'Token hết hạn', token_revoked: 'Token bị thu hồi',
  reauth_required: 'Cần xác thực lại', token_invalid: 'Token không hợp lệ', connection_error: 'Lỗi kết nối',
  missing_page_task: 'Thiếu task đăng', unavailable: 'Không khả dụng'
};

function statusTag(value: string) {
  const color = value === 'connected' || value === 'available' ? 'success'
    : ['missing_permissions', 'missing_page_task', 'token_expired', 'reauth_required'].includes(value) ? 'warning' : 'default';
  return <Tag color={color}>{statusLabels[value] ?? value}</Tag>;
}

function nowRequestId() {
  return `composer-${crypto.randomUUID()}`;
}

export const FacebookCenterPage: React.FC = () => {
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedProfiles, setSelectedProfiles] = useState<Record<string, string>>({});
  const [appId, setAppId] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [pageToken, setPageToken] = useState('');
  const [composerPages, setComposerPages] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [captionsByPage, setCaptionsByPage] = useState<Record<string, string>>({});
  const [linkUrl, setLinkUrl] = useState('');
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const [uploadFileList, setUploadFileList] = useState<UploadFile[]>([]);
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [composerResults, setComposerResults] = useState<Array<{ page_id: string; status: string; error?: string; uid?: string }>>([]);
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [schedulerEnabled, setSchedulerEnabled] = useState(false);

  const refresh = async () => {
    const [meta, local, library, live] = await Promise.all([
      api.getMetaStatus(), api.getFanpages(), api.getMedia(), api.getLivePublishingStatus()
    ]);
    setStatus(meta);
    setFanpages(local.fanpages);
    setMedia(library.media.filter((item) => ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'tif', 'tiff'].includes(item.format_type.toLowerCase())));
    setLiveEnabled(live.publishing_enabled);
    setSchedulerEnabled(live.scheduler_enabled);
    setSelectedProfiles(Object.fromEntries(meta.pages.filter((page) => page.linked_profile_id).map((page) => [page.page_id, page.linked_profile_id as string])));
  };

  useEffect(() => {
    void refresh().catch((error) => message.error(error instanceof Error ? error.message : 'Không tải được Trung tâm Facebook'))
      .finally(() => setLoading(false));
  }, []);

  const activeFanpages = fanpages.filter((page) => page.status === 'active');
  const pagesByProfile = useMemo(() => new Map((status?.pages ?? []).filter((page) => page.linked_profile_id).map((page) => [page.linked_profile_id as string, page])), [status]);
  const selectedMedia = assetIds.map((id) => media.find((item) => item.id === id)).filter((item): item is MediaItem => Boolean(item));
  const accounts = status?.accounts ?? [];
  const publishReadyCount = (status?.pages ?? []).filter((page) => page.status === 'available' && !page.paused_for_publishing).length;
  const reconnectCount = accounts.filter((account) => !['connected', 'not_configured'].includes(account.status)).length;

  const connectAccount = async () => {
    const popup = window.open('about:blank', '_blank');
    if (!popup) return message.error('Trình duyệt đã chặn cửa sổ đăng nhập. Cho phép popup rồi thử lại.');
    try {
      const { authorization_url } = await api.startMetaOAuth();
      popup.opener = null;
      popup.location.replace(authorization_url);
      message.info('Đã mở Facebook trong trình duyệt hệ thống. Hoàn tất đăng nhập và quay lại ứng dụng.');
    } catch (error) {
      popup.close();
      message.error(error instanceof Error ? error.message : 'Không mở được Facebook Login');
    }
  };

  const verifyAccount = async (account: MetaAccountConnection) => {
    setBusy(true);
    try { setStatus(await api.verifyMeta(account.account_id)); message.success(`Đã đồng bộ lại ${account.user.name}.`); }
    catch (error) { message.error(error instanceof Error ? error.message : 'Không xác minh được tài khoản'); }
    finally { setBusy(false); }
  };

  const disconnectAccount = (account: MetaAccountConnection) => Modal.confirm({
    title: `Ngắt ${account.user.name}?`,
    content: 'Chỉ kết nối này và token của nó sẽ bị xóa. Page còn được tài khoản khác quản lý vẫn giữ nguyên.',
    okText: 'Ngắt kết nối', cancelText: 'Hủy', okButtonProps: { danger: true },
    onOk: async () => {
      setBusy(true);
      try { await api.disconnectMeta(account.account_id); await refresh(); message.success('Đã ngắt riêng tài khoản này.'); }
      catch (error) { message.error(error instanceof Error ? error.message : 'Không ngắt được tài khoản'); }
      finally { setBusy(false); }
    }
  });

  const linkPage = async (page: MetaPageConnection) => {
    const profileId = selectedProfiles[page.page_id];
    if (!profileId) return;
    setBusy(true);
    try { setStatus(await api.linkMetaPage(page.page_id, profileId)); message.success('Đã liên kết hồ sơ local, không ghi đè cấu hình thương hiệu.'); }
    catch (error) { message.error(error instanceof Error ? error.message : 'Không liên kết được Page'); }
    finally { setBusy(false); }
  };

  const syncPage = async (page: MetaPageConnection) => {
    setBusy(true);
    try {
      await api.syncMetaPage(page.page_id, page.account_ids?.[0]);
      setStatus(await api.verifyMeta(page.account_ids?.[0]));
      message.success(`Đã làm mới quyền và thông tin Meta cho ${page.name}.`);
    } catch (error) { message.error(error instanceof Error ? error.message : 'Không đồng bộ được Page'); }
    finally { setBusy(false); }
  };

  const pausePage = async (page: MetaPageConnection, paused: boolean) => {
    setBusy(true);
    try { setStatus(await api.pauseMetaPage(page.page_id, paused)); }
    catch (error) { message.error(error instanceof Error ? error.message : 'Không cập nhật được trạng thái Page'); }
    finally { setBusy(false); }
  };

  const saveConfig = async () => {
    setBusy(true);
    try {
      const config = await api.saveMetaConfig({ app_id: appId, redirect_uri: redirectUri, ...(appSecret ? { app_secret: appSecret } : {}) });
      setAppSecret('');
      setStatus(await api.getMetaStatus());
      message.success(config.configured ? 'Đã lưu cấu hình Meta an toàn.' : 'Đã lưu. Hãy bổ sung trường còn thiếu để bật OAuth.');
    } catch (error) { message.error(error instanceof Error ? error.message : 'Không lưu được cấu hình Meta'); }
    finally { setBusy(false); }
  };

  const addPageToken = () => Modal.confirm({
    title: 'Lưu Page Access Token kiểm thử?',
    content: 'Chỉ nhập token Page do công cụ chính thức của Meta cấp. Token sẽ được bảo vệ bằng DPAPI trong tài khoản Windows hiện tại; không nhập mật khẩu hoặc cookie Facebook.',
    okText: 'Xác minh và lưu token', cancelText: 'Hủy',
    onOk: async () => {
      setBusy(true);
      try { setStatus(await api.addMetaPageToken(pageToken)); setPageToken(''); message.success('Đã xác minh Page token và lưu an toàn.'); }
      catch (error) { message.error(error instanceof Error ? error.message : 'Token không hợp lệ hoặc thiếu quyền'); }
      finally { setBusy(false); }
    }
  });

  const uploadComposerImage = async () => {
    const file = uploadFileList[0]?.originFileObj;
    if (!file) return message.warning('Chọn ảnh từ máy tính trước.');
    if (assetIds.length >= 10) return message.warning('Mỗi bài hỗ trợ tối đa 10 ảnh.');
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('category', 'poster');
      formData.append('rights_status', 'needs_check');
      const { media: uploaded } = await api.uploadMedia(formData);
      setMedia((current) => [uploaded, ...current.filter((item) => item.id !== uploaded.id)]);
      setAssetIds((current) => current.includes(uploaded.id) ? current : [...current, uploaded.id]);
      setUploadFileList([]);
      message.success('Đã lưu ảnh vào Kho Media; kiểm tra quyền sử dụng trước khi phê duyệt bài.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không tải được ảnh vào Kho Media.');
    } finally { setBusy(false); }
  };

  const submitComposer = (action: 'draft' | 'publish_now' | 'schedule') => {
    if (!composerPages.length) return message.warning('Chọn ít nhất một Fanpage.');
    const confirmationText = action === 'publish_now'
      ? `Đăng ngay lên ${composerPages.length} Page? Mỗi Page sẽ có một kết quả độc lập.`
      : action === 'schedule'
        ? `Xác nhận lên lịch cho ${composerPages.length} Page vào ${scheduledLocal} (+07:00)?`
        : 'Lưu nội dung thành bản nháp?';
    const run = async () => {
      setBusy(true);
      try {
        const result = await api.createFacebookComposerPosts({
          request_id: nowRequestId(),
          page_ids: composerPages,
          caption,
          captions_by_page: captionsByPage,
          asset_ids: assetIds,
          link_url: linkUrl,
          action,
          ...(action === 'schedule' ? { scheduled_at: `${scheduledLocal}:00+07:00` } : {}),
          ...(action === 'draft' ? {} : { confirm: true })
        });
        setComposerResults(result.results.map((item) => ({ page_id: item.page_id, status: item.status, error: item.error, uid: item.uid })));
        const ok = result.results.filter((item) => !['blocked', 'failed'].includes(item.status)).length;
        const blocked = result.results.length - ok;
        if (blocked) message.warning(`Xong ${ok}; ${blocked} Page bị chặn hoặc lỗi. Xem kết quả từng Page bên dưới.`);
        else message.success(action === 'draft' ? `Đã lưu ${ok} bản nháp.` : action === 'schedule' ? `Đã tạo ${ok} lịch (+07:00).` : `Đã gửi ${ok} yêu cầu đăng.`);
        if (action === 'draft') {
          setCaption(''); setCaptionsByPage({}); setAssetIds([]); setLinkUrl('');
        }
        await refresh();
      } catch (error) { message.error(error instanceof Error ? error.message : 'Không tạo được publication'); }
      finally { setBusy(false); }
    };
    if (action === 'draft') void run();
    else Modal.confirm({
      title: action === 'publish_now' ? 'Xác nhận đăng Facebook' : 'Xác nhận lịch đăng Facebook',
      content: <div><p>{confirmationText}</p><pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3">{caption}</pre><p>{selectedMedia.length} ảnh · {linkUrl || 'Không có liên kết'}</p><p>Chỉ Page thành công mới được đánh dấu đã đăng; Page lỗi không làm hỏng kết quả khác.</p></div>,
      okText: action === 'publish_now' ? 'Đăng ngay' : 'Lên lịch', cancelText: 'Hủy',
      okButtonProps: action === 'publish_now' ? { danger: true, disabled: !liveEnabled } : undefined,
      onOk: run
    });
  };

  if (loading || !status) return <Card loading title="Trung tâm Facebook" />;

  const accountColumns = [
    { title: 'Tài khoản', render: (_: unknown, account: MetaAccountConnection) => <Space><Avatar icon={<FacebookOutlined />} /><div><Typography.Text strong>{account.user.name}</Typography.Text><div className="text-xs text-slate-500">{account.user.id} · {account.connection_type === 'page_token_test' ? 'Page token kiểm thử' : 'Facebook Login'}</div></div></Space> },
    { title: 'Trạng thái', render: (_: unknown, account: MetaAccountConnection) => statusTag(account.status) },
    { title: 'Fanpage', dataIndex: 'page_count', width: 90 },
    { title: 'Quyền được cấp', render: (_: unknown, account: MetaAccountConnection) => account.granted_permissions.join(', ') || (account.connection_type === 'page_token_test' ? 'Page token riêng' : 'Chưa có') },
    { title: 'Đồng bộ gần nhất', dataIndex: 'last_verified_at', render: (value: string | null) => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : 'Chưa đồng bộ' },
    { title: 'Thao tác', render: (_: unknown, account: MetaAccountConnection) => <Space><Button size="small" icon={<SyncOutlined />} loading={busy} onClick={() => void verifyAccount(account)}>Đồng bộ lại</Button><Button size="small" danger icon={<DisconnectOutlined />} loading={busy} onClick={() => disconnectAccount(account)}>Ngắt riêng</Button></Space> }
  ];

  const pageColumns = [
    { title: 'Fanpage', render: (_: unknown, page: MetaPageConnection) => <Space>{page.facebook_avatar_url ? <Avatar src={page.facebook_avatar_url} /> : <Avatar icon={<FacebookOutlined />} />}<div><Typography.Text strong>{page.name}</Typography.Text><div className="text-xs text-slate-500">ID {page.page_id}</div></div></Space> },
    { title: 'Tài khoản có quyền', render: (_: unknown, page: MetaPageConnection) => page.account_ids?.length ? page.account_ids.map((id) => <Tag key={id}>{accounts.find((account) => account.account_id === id)?.user.name ?? id}</Tag>) : '—' },
    { title: 'Task đăng', render: (_: unknown, page: MetaPageConnection) => <>{statusTag(page.status)}<div className="text-xs text-slate-500">{page.tasks.join(', ') || 'Không có task'}</div></> },
    { title: 'Hồ sơ local', render: (_: unknown, page: MetaPageConnection) => <Space><Select allowClear placeholder="Chọn hồ sơ" style={{ minWidth: 190 }} value={selectedProfiles[page.page_id]} options={activeFanpages.map((local) => ({ value: local.id, label: local.name }))} onChange={(value) => setSelectedProfiles((current) => ({ ...current, [page.page_id]: value }))} /><Button icon={<LinkOutlined />} loading={busy} disabled={!selectedProfiles[page.page_id]} onClick={() => void linkPage(page)}>Liên kết</Button></Space> },
    { title: 'Thao tác', render: (_: unknown, page: MetaPageConnection) => <Space wrap><Button size="small" icon={<SyncOutlined />} loading={busy} onClick={() => void syncPage(page)}>Đồng bộ</Button>{page.facebook_url && <Button size="small" href={page.facebook_url} target="_blank" rel="noreferrer">Mở Facebook</Button>}<Switch size="small" checked={page.paused_for_publishing === true} checkedChildren="Tạm dừng" unCheckedChildren="Đang hoạt động" onChange={(value) => void pausePage(page, value)} /></Space> }
  ];

  const tabs = [
    {
      key: 'overview', label: 'Tổng quan', children: <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Card><Statistic title="Tài khoản Facebook" value={accounts.length} /></Card><Card><Statistic title="Fanpage đồng bộ" value={status.pages.length} /></Card><Card><Statistic title="Đủ task đăng" value={publishReadyCount} /></Card><Card><Statistic title="Cần xác thực lại" value={reconnectCount} /></Card></div>
        <Alert showIcon type={liveEnabled ? 'success' : 'warning'} message={liveEnabled ? 'Xuất bản live đã bật' : 'Xuất bản live đang tắt'} description={liveEnabled ? (schedulerEnabled ? 'Đăng ngay và Scheduler đang sẵn sàng.' : 'Đăng ngay sẵn sàng; Scheduler đang tắt.') : 'Kết nối Meta và đồng bộ Page chưa tự bật xuất bản. PUBLISHING_ENABLED và SCHEDULER_ENABLED mặc định tắt để ngăn đăng ngoài ý muốn.'} />
        <Alert showIcon type={status.configured ? 'success' : 'info'} message={status.configuration.configured ? 'Meta App đã cấu hình' : 'OAuth Facebook chưa được cấu hình'} description={status.configuration.reason ?? 'Kết nối thêm tài khoản sẽ mở trình duyệt hệ thống.'} />
      </div>
    },
    {
      key: 'accounts', label: 'Tài khoản Facebook', children: <div className="space-y-4">
        <Space wrap><Button type="primary" icon={<LoginOutlined />} disabled={!status.configured} onClick={() => void connectAccount()}>Kết nối thêm tài khoản</Button><Button icon={<SyncOutlined />} loading={busy} onClick={() => void refresh()}>Tải lại</Button></Space>
        {!status.configured && <Alert type="warning" showIcon message="Cấu hình Meta App trước khi dùng Facebook Login." description="Có thể thêm Page Access Token do Meta cấp ở tab Thiết lập Meta để kiểm thử một Page." />}
        <Table rowKey="account_id" size="small" scroll={{ x: 900 }} dataSource={accounts} columns={accountColumns} pagination={{ pageSize: 10 }} locale={{ emptyText: 'Chưa có kết nối Facebook nào.' }} />
        <Card size="small" title="Kết nối Page bằng token chính thức của Meta (kiểm thử)"><Space.Compact className="w-full"><Input.Password value={pageToken} onChange={(event) => setPageToken(event.target.value)} placeholder="Page Access Token do Meta cấp" autoComplete="new-password" /><Button type="primary" icon={<CheckCircleOutlined />} disabled={!pageToken} loading={busy} onClick={addPageToken}>Xác minh Page token</Button></Space.Compact><Typography.Paragraph type="secondary" className="mt-2 mb-0">Dùng Graph API Explorer chính thức của Meta và token có `pages_manage_posts`. Không nhập mật khẩu Facebook, cookie hoặc token phiên đăng nhập.</Typography.Paragraph></Card>
      </div>
    },
    { key: 'pages', label: 'Fanpage', children: <><Alert className="mb-3" type="info" showIcon message="Một Page ID chỉ xuất hiện một lần. Nếu nhiều tài khoản cùng quản lý, danh sách sẽ hiển thị tất cả kết nối có quyền." /><Table rowKey="page_id" size="small" scroll={{ x: 1100 }} dataSource={status.pages} columns={pageColumns} pagination={{ pageSize: 10 }} locale={{ emptyText: 'Chưa có Fanpage Meta. Kết nối tài khoản hoặc nhập token kiểm thử.' }} /></> },
    {
      key: 'compose', label: 'Tạo bài viết', children: <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
        <Card title="Soạn bài thủ công" extra={<Tag color="blue">Không cần AI</Tag>}>
          <Typography.Paragraph type="secondary">Mỗi Page nhận một publication record và một trạng thái riêng. Khi đăng hoặc lên lịch, bạn xác nhận rõ ở bước cuối. Thời gian dùng Asia/Ho_Chi_Minh (+07:00).</Typography.Paragraph>
          <Form layout="vertical">
            <Form.Item label="Fanpage đích" required><Select mode="multiple" value={composerPages} onChange={setComposerPages} options={activeFanpages.map((page) => { const meta = pagesByProfile.get(page.id); return { value: page.id, label: `${page.name}${meta ? ` · ${meta.name} · ${statusLabels[meta.status] ?? meta.status}` : ' · chưa liên kết Meta'}` }; })} placeholder="Chọn một hoặc nhiều Fanpage" /></Form.Item>
            <Form.Item label="Caption chung"><Input.TextArea rows={5} maxLength={10000} showCount value={caption} onChange={(event) => setCaption(event.target.value)} placeholder="Viết caption dùng chung; có thể chỉnh riêng bên dưới cho từng Page." /></Form.Item>
            {composerPages.length > 1 && <Card size="small" title="Nội dung riêng theo Page" className="mb-4">{composerPages.map((id) => { const page = activeFanpages.find((item) => item.id === id); return <Form.Item key={id} label={page?.name ?? id}><Input.TextArea rows={3} value={captionsByPage[id] ?? caption} onChange={(event) => setCaptionsByPage((current) => ({ ...current, [id]: event.target.value }))} /></Form.Item>; })}</Card>}
            <Form.Item label="Liên kết (không bắt buộc)"><Input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://..." /></Form.Item>
            <Form.Item label="Ảnh trong Kho Media"><Select mode="multiple" maxCount={10} value={assetIds} onChange={setAssetIds} options={media.map((item) => ({ value: item.id, label: `${item.title} · ${item.format_type.toUpperCase()} · quyền ${item.rights_status}` }))} placeholder="Chọn 1 ảnh hoặc 2–10 ảnh cho album" /></Form.Item>
            <Space.Compact className="mb-4 w-full">
              <Upload
                accept="image/png,image/jpeg,image/gif,image/bmp,image/tiff"
                beforeUpload={() => false}
                maxCount={1}
                fileList={uploadFileList}
                onChange={({ fileList }) => setUploadFileList(fileList)}
              >
                <Button icon={<UploadOutlined />}>Chọn ảnh từ máy tính</Button>
              </Upload>
              <Button loading={busy} disabled={!uploadFileList.length || assetIds.length >= 10} onClick={() => void uploadComposerImage()}>
                Tải vào Kho Media
              </Button>
            </Space.Compact>
            <Typography.Paragraph type="secondary">Ảnh tải lên được ghi nhận `needs_check`; xác minh quyền sử dụng trong Kho Media trước khi duyệt đăng.</Typography.Paragraph>
            <Form.Item label="Giờ đăng theo Việt Nam"><Input type="datetime-local" value={scheduledLocal} onChange={(event) => setScheduledLocal(event.target.value)} /></Form.Item>
            <Space wrap><Button loading={busy} onClick={() => submitComposer('draft')}>Lưu nháp</Button><Button loading={busy} disabled={!scheduledLocal} onClick={() => submitComposer('schedule')}>Lên lịch</Button><Button type="primary" danger icon={<SendOutlined />} loading={busy} disabled={!liveEnabled} onClick={() => submitComposer('publish_now')}>Đăng ngay</Button></Space>
            {!liveEnabled && <Typography.Paragraph type="secondary" className="mt-3 mb-0">Nút đăng ngay bị khóa khi Facebook chưa sẵn sàng hoặc PUBLISHING_ENABLED đang tắt.</Typography.Paragraph>}
          </Form>
        </Card>
        <div className="space-y-4"><Card title="Xem trước">{composerPages.length === 0 ? <Typography.Text type="secondary">Chọn Fanpage để xem trước.</Typography.Text> : composerPages.map((id) => { const local = activeFanpages.find((page) => page.id === id); const meta = pagesByProfile.get(id); return <Card key={id} size="small" className="mb-3" title={local?.name ?? id} extra={meta ? statusTag(meta.status) : statusTag('not_connected')}><div className="whitespace-pre-wrap">{(captionsByPage[id] ?? caption) || 'Caption trống'}</div>{linkUrl && <Typography.Link href={linkUrl} target="_blank" rel="noreferrer">{linkUrl}</Typography.Link>}{selectedMedia.map((item) => <img key={item.id} src={api.getMediaFileUrl(item.id)} alt={item.title} className="mt-3 max-h-40 max-w-full rounded object-contain" />)}</Card>; })}</Card>
          {composerResults.length > 0 && <Card title="Kết quả theo Page">{composerResults.map((item) => <Alert key={`${item.page_id}-${item.uid ?? item.status}`} className="mb-2" type={['blocked', 'failed'].includes(item.status) ? 'error' : item.status === 'published' ? 'success' : 'info'} message={`${activeFanpages.find((page) => page.id === item.page_id)?.name ?? item.page_id} · ${item.status}`} description={item.error ?? (item.uid ? `Publication ${item.uid}` : undefined)} showIcon />)}</Card>}
        </div>
      </div>
    },
    {
      key: 'setup', label: 'Thiết lập Meta', children: <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Thông tin Meta App"><Form layout="vertical" onFinish={() => void saveConfig()}><Form.Item label="Meta App ID"><Input value={appId} onChange={(event) => setAppId(event.target.value)} autoComplete="off" placeholder={status.configuration.app_id_configured ? 'Đã cấu hình' : 'Nhập App ID'} /></Form.Item><Form.Item label="App Secret"><Input.Password value={appSecret} onChange={(event) => setAppSecret(event.target.value)} autoComplete="new-password" placeholder={status.configuration.app_secret_configured ? 'Đã lưu trong DPAPI; để trống nếu không đổi' : 'Nhập một lần; được mã hóa bằng DPAPI'} /></Form.Item><Form.Item label="Redirect URI HTTPS đã khai báo với Meta"><Input value={redirectUri} onChange={(event) => setRedirectUri(event.target.value)} placeholder="https://your-domain.example/api/meta/oauth/callback" /></Form.Item><Button type="primary" htmlType="submit" loading={busy}>Lưu cấu hình an toàn</Button></Form><Divider /><Alert showIcon type={status.configuration.configured ? 'success' : 'warning'} message={status.configuration.configured ? `Graph API ${status.configuration.graph_api_version}` : status.configuration.reason ?? 'Cấu hình chưa đủ'} description={<>App Secret và OAuth token mới được lưu bằng Windows DPAPI CurrentUser. App ID và Redirect URI được lưu trong hồ sơ ứng dụng. Quyền tối thiểu: {status.configuration.required_permissions.join(', ')}.</>} /></Card>
        <Card title="Thiết lập một lần"><Typography.Paragraph>1. Tạo một Meta App cho sản phẩm này, không tạo riêng cho từng Facebook account hoặc Page.</Typography.Paragraph><Typography.Paragraph>2. Bật Facebook Login và dùng callback HTTPS chính xác được Meta chấp nhận.</Typography.Paragraph><Typography.Paragraph>3. Xin `pages_show_list`, `pages_read_engagement` và `pages_manage_posts`; Page cần task `CREATE_CONTENT` hoặc `MANAGE` để đăng.</Typography.Paragraph><Typography.Paragraph>4. Trong Development mode chỉ App role dùng được; người ngoài role cần Advanced Access/App Review phù hợp.</Typography.Paragraph><Typography.Paragraph>5. Chưa có Meta App/redirect trong máy này. Không bật tunnel, public backend hoặc đăng thật tự động.</Typography.Paragraph><Alert type="info" showIcon message="Facebook Login cần callback HTTPS mà Meta đã cho phép." description="Backend hiện chạy cục bộ trên loopback. Nếu Meta App chưa chấp nhận callback cấu hình được, dùng Page Access Token từ Graph API Explorer ở chế độ kiểm thử; không giả lập OAuth thành công." /></Card>
      </div>
    }
  ];

  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><Typography.Title level={2} className="mb-1">Trung tâm Facebook</Typography.Title><Typography.Text type="secondary">Quản lý nhiều kết nối, đồng bộ Page, soạn nội dung và theo dõi trạng thái đăng.</Typography.Text></div><Space>{statusTag(status.status)}<Button icon={<SyncOutlined />} loading={busy} onClick={() => void refresh()}>Làm mới</Button></Space></div><Tabs items={tabs} /></div>;
};
