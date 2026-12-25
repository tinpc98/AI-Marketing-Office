import { useEffect, useState } from 'react';
import { Alert, Avatar, Button, Form, Input, Modal, Space, Steps, Table, Tag, Typography, message } from 'antd';
import { CheckCircleOutlined, FacebookFilled, LoginOutlined, ReloadOutlined, SafetyOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { FanpageConfig, MetaConnectionStatus, MetaPageConnection } from '../types';

type Props = { onAdded: () => void };
type PageSnapshot = { fanpages: FanpageConfig[] };

const problems: Record<string, string> = {
  token_expired: 'Phiên Facebook đã hết hạn. Hãy đăng nhập lại.',
  token_revoked: 'Quyền truy cập đã bị thu hồi. Hãy cấp quyền lại.',
  token_invalid: 'Token không hợp lệ. Hãy đăng nhập lại.',
  reauth_required: 'Facebook yêu cầu xác thực lại.',
  connection_error: 'Không tải được quyền Facebook. Kiểm tra kết nối và thử lại.'
};

function inferredStep(status: MetaConnectionStatus) {
  const config = status.configuration;
  if (!config.app_id_configured) return 0;
  if (!config.configured || !config.token_encryption_configured) return 1;
  if (!status.accounts?.length) return 2;
  return status.pages.some((page) => page.linked_profile_id) ? 4 : 3;
}

async function loadMetaState(): Promise<[MetaConnectionStatus, PageSnapshot]> {
  const [status, local] = await Promise.all([api.getMetaStatus(), api.getFanpages()]);
  if (!status.configuration) throw new Error('Backend chưa hỗ trợ trình hướng dẫn Facebook mới. Hãy kiểm tra phiên bản ứng dụng.');
  return [status, local];
}

export function FacebookConnectionWizard({ onAdded }: Props) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.has('meta') || params.has('meta_error'));
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [localFanpages, setLocalFanpages] = useState<FanpageConfig[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [pageToken, setPageToken] = useState('');
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.has('meta_error')
    ? 'Facebook chưa hoàn tất cấp quyền. Kiểm tra Meta App, callback HTTPS đã đăng ký và quyền được cấp.' : '');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setBusy(true);
    void loadMetaState().then(async ([initial, local]) => {
      const meta = params.has('meta') && initial.accounts?.length ? await api.verifyMeta() : initial;
      if (!active) return;
      setStatus(meta);
      setLocalFanpages(local.fanpages);
      setStep(inferredStep(meta));
      if (params.has('meta') && meta.accounts?.length) message.success('Đã nhận kết quả Facebook Login và kiểm tra lại quyền Page.');
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'Không kiểm tra được cấu hình Windows.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [open, params]);

  const close = () => {
    setOpen(false);
    setStatus(null); setSelected([]); setError(''); setAppSecret(''); setPageToken(''); setImportedCount(null);
    if (params.has('meta') || params.has('meta_error')) setParams({}, { replace: true });
  };

  const refreshStatus = async () => {
    const [meta, local] = await loadMetaState();
    setStatus(meta); setLocalFanpages(local.fanpages);
    return meta;
  };

  const saveConfiguration = async () => {
    setError(''); setBusy(true);
    try {
      const current = status?.configuration;
      if (!current) throw new Error('Chưa đọc được trạng thái Meta App.');
      if (!current.token_encryption_configured) throw new Error('DPAPI CurrentUser chưa sẵn sàng. Cấu hình Meta chưa được gửi và không có credential nào được lưu.');
      if (!current.app_id_configured && !appId.trim()) throw new Error('Cần nhập Meta App ID.');
      if (!current.app_secret_configured && !appSecret.trim()) throw new Error('Cần nhập App Secret từ Meta App.');
      if (!current.redirect_uri_configured && !redirectUri.trim()) throw new Error('Cần nhập callback HTTPS đã khai báo với Meta.');
      const saved = await api.saveMetaConfig({
        ...(appId.trim() ? { app_id: appId.trim() } : {}),
        ...(redirectUri.trim() ? { redirect_uri: redirectUri.trim() } : {}),
        ...(appSecret.trim() ? { app_secret: appSecret } : {})
      });
      setAppSecret('');
      const meta = await refreshStatus();
      if (!saved.configured || !meta.configured) {
        setError(saved.reason ?? meta.configuration.reason ?? 'Cấu hình Meta App chưa đủ.');
        return;
      }
      setStep(2);
      message.success('Đã lưu cấu hình Meta. App Secret được bảo vệ bằng DPAPI CurrentUser.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không lưu được cấu hình Meta.');
    } finally { setBusy(false); }
  };

  const authorize = async () => {
    setError(''); setBusy(true);
    try {
      if (!status?.configured) throw new Error(status?.configuration.reason ?? 'Meta App chưa cấu hình hợp lệ.');
      if (!status.configuration.token_encryption_configured) throw new Error('DPAPI CurrentUser chưa sẵn sàng; đăng nhập bị khóa.');
      await api.openMetaLoginFromFanpages();
      message.info('Đã mở Facebook Login bằng trình duyệt mặc định Windows. Hoàn tất cấp quyền rồi quay lại ứng dụng.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không mở được Facebook Login.');
    } finally { setBusy(false); }
  };

  const verifyAccount = async () => {
    setError(''); setBusy(true);
    try {
      const meta = await api.verifyMeta();
      setStatus(meta);
      if (meta.accounts?.length) setStep(3);
      if (!meta.can_import) setError('Chưa tải được danh sách Page. Cần quyền pages_show_list và vai trò phù hợp trên Page.');
      else message.success('Đã xác minh tài khoản và quyền Page.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không kiểm tra được quyền Facebook.'); }
    finally { setBusy(false); }
  };

  const importPages = async () => {
    setError(''); setBusy(true);
    try {
      const result = await api.importMetaPages(selected);
      setImportedCount(result.imported_count);
      setSelected([]);
      await refreshStatus();
      setStep(4);
      message.success(`Đã đồng bộ ${result.imported_count} Fanpage vào hồ sơ local.`);
      onAdded();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không đồng bộ được Fanpage.'); }
    finally { setBusy(false); }
  };

  const connectTestPageToken = () => {
    if (!status?.configuration.token_encryption_configured) {
      setError('DPAPI CurrentUser chưa sẵn sàng. Page token chưa được gửi hoặc lưu.');
      return;
    }
    Modal.confirm({
      title: 'Xác minh Page Access Token kiểm thử?',
      content: 'Chỉ dùng token Page lấy từ Graph API Explorer chính thức cho Meta App mà bạn quản lý. Token được xác minh với Graph API rồi mã hóa bằng DPAPI CurrentUser. Không nhập mật khẩu, cookie hoặc token phiên trình duyệt.',
      okText: 'Xác minh và lưu an toàn', cancelText: 'Hủy',
      onOk: async () => {
        setBusy(true); setError('');
        try {
          const meta = await api.addMetaPageToken(pageToken);
          setPageToken(''); setStatus(meta); setStep(4);
          message.success('Đã xác minh Page token kiểm thử bằng Graph API.');
        } catch (reason) { setError(reason instanceof Error ? reason.message : 'Page token không hợp lệ hoặc thiếu quyền.'); }
        finally { setBusy(false); }
      }
    });
  };

  const existingProfile = (page: MetaPageConnection) => page.linked_profile_id || localFanpages.find((profile) =>
    profile.facebook_page_id === page.page_id || (page.facebook_url && profile.facebook_url === page.facebook_url))?.id;
  const config = status?.configuration;
  const accounts = status?.accounts ?? [];
  const missing = config ? [
    !config.app_id_configured && 'Meta App ID',
    !config.app_secret_configured && 'App Secret',
    !config.redirect_uri_configured && 'callback HTTPS hợp lệ',
    !config.token_encryption_configured && 'DPAPI CurrentUser'
  ].filter(Boolean) : [];
  const stepItems = [
    { title: 'Meta App' }, { title: 'Cấu hình & vault' }, { title: 'Tài khoản Facebook' },
    { title: 'Chọn Fanpage' }, { title: 'Quyền đăng' }, { title: 'Hoàn tất' }
  ];

  const pageColumns = [
    { title: 'Fanpage', render: (_: unknown, page: MetaPageConnection) => <Space><Avatar src={page.facebook_avatar_url || undefined}>{page.name.slice(0, 1)}</Avatar>{page.name}</Space> },
    { title: 'Page ID', dataIndex: 'page_id' },
    { title: 'Quyền đăng', render: (_: unknown, page: MetaPageConnection) => page.status === 'available' ? <Tag color="success">Có CREATE_CONTENT / MANAGE</Tag> : <Tag color="warning">Thiếu task đăng</Tag> },
    { title: 'Tài khoản', render: (_: unknown, page: MetaPageConnection) => page.account_ids?.map((id) => accounts.find((account) => account.account_id === id)?.user.name ?? id).join(', ') || '—' },
    { title: 'Hồ sơ local', render: (_: unknown, page: MetaPageConnection) => existingProfile(page) ? <Tag>Đã liên kết · {existingProfile(page)}</Tag> : <Tag color="blue">Chưa nhập</Tag> }
  ];

  return <>
    <Button icon={<FacebookFilled />} onClick={() => setOpen(true)}>Kết nối Facebook</Button>
    <Modal open={open} title="Trình hướng dẫn kết nối Facebook — Windows" width={900} onCancel={() => !busy && close()}
      footer={<Space wrap>
        <Button disabled={busy} onClick={close}>Đóng</Button>
        {step === 0 && <Button type="primary" onClick={() => setStep(1)}>Tiếp tục cấu hình Meta App</Button>}
        {step === 1 && <Button type="primary" disabled={!config?.token_encryption_configured} loading={busy} onClick={() => void saveConfiguration()}>Kiểm tra DPAPI và lưu</Button>}
        {step === 2 && <Button type="primary" icon={<LoginOutlined />} disabled={!status?.configured || !config?.token_encryption_configured} loading={busy} onClick={() => void authorize()}>{accounts.length ? 'Thêm tài khoản Facebook' : 'Đăng nhập với Facebook'}</Button>}
        {step === 3 && <><Button icon={<ReloadOutlined />} loading={busy} onClick={() => void verifyAccount()}>Tải lại danh sách Page</Button><Button type="primary" disabled={!selected.length || busy} onClick={() => void importPages()}>Đồng bộ Fanpage đã chọn ({selected.length})</Button></>}
        {step === 4 && <Button type="primary" icon={<CheckCircleOutlined />} onClick={() => setStep(5)}>Hoàn tất kiểm tra quyền</Button>}
        {step === 5 && <Button type="primary" onClick={close}>Đóng trình hướng dẫn</Button>}
        {status?.configured && step >= 3 && <Button icon={<LoginOutlined />} disabled={!config?.token_encryption_configured || busy} loading={busy} onClick={() => void authorize()}>Thêm tài khoản</Button>}
      </Space>}>
      <div className="space-y-4 py-2">
        {error && <Alert type="error" showIcon message={error} />}
        {!status && busy && <p>Đang kiểm tra cấu hình và DPAPI trên Windows…</p>}
        {status && <Steps current={step} size="small" items={stepItems} />}

        {status && step === 0 && <div className="space-y-3">
          <Alert showIcon type="warning" message="Cần tạo Meta App một lần"
            description="Bạn cần tài khoản Meta Developer và vai trò admin, developer hoặc tester trên App. Tạo App, bật Facebook Login, ghi lại App ID và App Secret. Người ngoài vai trò App có thể cần App Review/Advanced Access." />
          <Typography.Paragraph><a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">Mở Meta for Developers</a>. Không gửi App Secret trong ChatGPT, email hoặc log; nhập trực tiếp ở bước kế tiếp.</Typography.Paragraph>
          <Typography.Paragraph type="secondary">Hiện thiếu: {missing.join(', ') || 'không có trường cấu hình nào thiếu'}.</Typography.Paragraph>
        </div>}

        {status && step === 1 && <div className="space-y-3">
          <Alert showIcon type={config?.token_encryption_configured ? 'success' : 'error'} icon={<SafetyOutlined />}
            message={config?.token_encryption_configured ? 'DPAPI CurrentUser sẵn sàng' : 'DPAPI CurrentUser chưa sẵn sàng'}
            description={config?.token_encryption_configured
              ? 'App Secret và Facebook token sẽ được mã hóa trong profile Windows hiện tại. Giá trị bí mật không được trả lại giao diện.'
              : 'Không thể gửi/lưu credential trong phiên Backend này. Hãy mở ứng dụng dưới tài khoản Windows có profile đã nạp. Không lưu plaintext.'} />
          {missing.length > 0 && <Alert showIcon type="warning" message={'Đang thiếu: ' + missing.join(', ')} />}
          <Form layout="vertical">
            <Form.Item label="Meta App ID" extra={config?.app_id_configured ? 'Đã có cấu hình; để trống để giữ nguyên.' : 'Lấy trong Meta App Dashboard.'}>
              <Input value={appId} onChange={(event) => setAppId(event.target.value)} autoComplete="off" placeholder="Nhập App ID" />
            </Form.Item>
            <Form.Item label="App Secret" extra={config?.app_secret_configured ? 'Đã lưu bằng DPAPI; để trống nếu không đổi.' : 'Chỉ gửi tới Backend cục bộ sau khi DPAPI kiểm tra thành công.'}>
              <Input.Password value={appSecret} onChange={(event) => setAppSecret(event.target.value)} autoComplete="new-password" disabled={!config?.token_encryption_configured} placeholder="Nhập App Secret" />
            </Form.Item>
            <Form.Item label="Callback HTTPS đã khai báo trong Meta App" extra="Cần hostname HTTPS công khai đã khai báo đúng trong Meta và chuyển tiếp về /api/meta/oauth/callback. Không dùng localhost/địa chỉ IP; ứng dụng không thể xác nhận thay đổi trong Meta Dashboard.">
              <Input value={redirectUri} onChange={(event) => setRedirectUri(event.target.value)} autoComplete="url" placeholder="https://ten-mien-cua-ban/api/meta/oauth/callback" />
            </Form.Item>
          </Form>
          <Typography.Text type="secondary">Quyền cần thiết: {config?.required_permissions.join(', ')}.</Typography.Text>
          <Alert showIcon type="info" message="Phương án đăng nhập" description={<div className="space-y-1">
            <p>Tài liệu Meta nêu Desktop Login với webview nhúng, `login_success.html` và `response_type=token`; đồng thời chỉ ra `code` phù hợp khi server xử lý token. Bản này mở browser hệ thống và xử lý Authorization Code qua callback HTTPS server. Meta chưa xác nhận cấu hình/callback thực tế này cho App của bạn; không coi localhost là hợp lệ.</p>
            <p>Nếu chưa có callback HTTPS, chưa thể mở OAuth thật. Graph API Explorer chỉ hỗ trợ kiểm thử token cho App mà bạn có vai trò.</p>
          </div>} />
        </div>}

        {status && step === 2 && <div className="space-y-3">
          <Alert showIcon type={status.can_import ? 'success' : 'info'}
            message={accounts.length ? `${accounts.length} tài khoản Meta đã lưu` : 'Chưa kết nối tài khoản Facebook'}
            description={status.configured ? 'Đăng nhập mở browser mặc định Windows. Có thể thêm nhiều tài khoản vào cùng Meta App; kết nối cũ vẫn được giữ.' : (config?.reason ?? 'Meta App chưa cấu hình.')} />
          {accounts.map((account) => <Alert key={account.account_id} showIcon type={account.status === 'connected' ? 'success' : 'warning'}
            message={`${account.user.name} · ${account.status}`} description={`Quyền: ${account.granted_permissions.join(', ') || 'chưa cấp'}${account.missing_permissions.length ? ` · Thiếu: ${account.missing_permissions.join(', ')}` : ''}`} />)}
          <details className="rounded border border-slate-200 p-3">
            <summary className="cursor-pointer font-medium">Graph API Explorer — kiểm thử một Page token</summary>
            <div className="mt-3 space-y-2">
              <Typography.Paragraph>Đăng nhập công cụ bằng tài khoản có vai trò admin/developer/tester trên cùng Meta App. Chọn quyền Pages cần kiểm tra, chuyển sang Page token rồi dán token. Đây là kết nối kiểm thử theo Page, không phải Facebook Login của tài khoản; token có thể hết hạn.</Typography.Paragraph>
              <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener noreferrer">Mở Graph API Explorer chính thức</a>
              <Input.Password value={pageToken} onChange={(event) => setPageToken(event.target.value)} autoComplete="off" disabled={!config?.token_encryption_configured} placeholder="Page Access Token — chỉ dùng kiểm thử" />
              <Button icon={<SafetyOutlined />} disabled={!pageToken.trim() || !config?.token_encryption_configured || busy} loading={busy} onClick={connectTestPageToken}>Xác minh Page token kiểm thử</Button>
            </div>
          </details>
          {!config?.token_encryption_configured && <Alert showIcon type="error" message="DPAPI CurrentUser chưa sẵn sàng; đăng nhập và lưu token đang khóa." />}
        </div>}

        {status && step === 3 && <div className="space-y-3">
          <Alert showIcon type={status.can_import ? 'success' : 'warning'}
            message={status.can_import ? 'Danh sách Page đã được xác minh' : problems[status.status] ?? 'Chưa đủ quyền đọc danh sách Page'}
            description="Chọn Page để tạo hồ sơ local. Page ID trùng hồ sơ hiện có sẽ không tạo bản sao." />
          {status.can_import ? <Table<MetaPageConnection> size="small" dataSource={status.pages} rowKey="page_id" pagination={{ pageSize: 6, hideOnSinglePage: true }}
            rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys.map(String)), getCheckboxProps: (page) => ({ disabled: Boolean(existingProfile(page)) || busy }) }}
            locale={{ emptyText: 'Meta chưa trả về Page nào. Kiểm tra quyền pages_show_list và vai trò quản trị Page.' }}
            columns={[
              { title: 'Fanpage', render: (_: unknown, page: MetaPageConnection) => <Space><Avatar src={page.facebook_avatar_url || undefined}>{page.name.slice(0, 1)}</Avatar>{page.name}</Space> },
              { title: 'Page ID', dataIndex: 'page_id' },
              { title: 'Quyền đăng', render: (_: unknown, page: MetaPageConnection) => page.status === 'available' ? <Tag color="success">Có task đăng</Tag> : <Tag color="warning">Cần kiểm tra</Tag> },
              { title: 'Hồ sơ local', render: (_: unknown, page: MetaPageConnection) => existingProfile(page) ? <Tag>Đã có · {existingProfile(page)}</Tag> : <Tag color="blue">Mới</Tag> }
            ]} /> : <Alert showIcon type="warning" message="Thiếu quyền đọc Page" description={'Cần cấp ' + config?.import_permissions.join(', ') + ' rồi tải lại danh sách.'} />}
          <Typography.Text type="secondary">Đồng bộ chỉ tạo/liên kết hồ sơ local. Không chọn Page thì không ghi hồ sơ mới.</Typography.Text>
        </div>}

        {status && step === 4 && <div className="space-y-3">
          <Alert showIcon type="success" message={importedCount === null ? 'Kiểm tra quyền từng Page' : `Đã đồng bộ ${importedCount} Fanpage`}
            description="Quyền đăng được lấy từ task Meta trả về. Page thiếu CREATE_CONTENT/MANAGE vẫn hiện cảnh báo, không được đánh dấu thành công giả." />
          {accounts.some((account) => account.missing_permissions.length > 0) && <Alert showIcon type="warning" message="Tài khoản còn thiếu quyền Meta" description={accounts.filter((account) => account.missing_permissions.length > 0).map((account) => `${account.user.name}: ${account.missing_permissions.join(", ")}`).join(" · ")} />}
                    <Table<MetaPageConnection> size="small" dataSource={status.pages} rowKey="page_id" pagination={{ pageSize: 6, hideOnSinglePage: true }} columns={pageColumns} />
          {status.pages.some((page) => page.status !== 'available') && <Alert showIcon type="warning" message="Một số Page chưa có task đăng" description="Kiểm tra vai trò tài khoản trên Page và quyền đã cấp cho Meta App." />}
        </div>}

        {status && step === 5 && <Alert showIcon type="success" icon={<CheckCircleOutlined />} message="Đã hoàn tất kiểm tra kết nối"
          description={`Đã lưu ${accounts.length} tài khoản và ${status.pages.length} Page được Meta trả về. Mọi Page thiếu quyền vẫn được ghi rõ; đăng bài cần xác nhận riêng.`} />}
      </div>
    </Modal>
  </>;
}
