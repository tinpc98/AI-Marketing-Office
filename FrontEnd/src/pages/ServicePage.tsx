import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Modal, Row, Select, Space, Switch, Tag, Typography, message } from 'antd';
import {
  CloudOutlined, DatabaseOutlined, FacebookOutlined, PauseCircleOutlined, PlayCircleOutlined,
  PoweroffOutlined, ReloadOutlined, RobotOutlined, ScheduleOutlined, SyncOutlined
} from '@ant-design/icons';
import type { ProviderHealth } from '../types';

type Status = {
  version: string; pid: number; busy: boolean; codex: ProviderHealth; facebook: string; autostart: boolean;
  scheduler: boolean; schedulerConfigured: boolean; publishing: boolean; paused: boolean;
  browser: boolean; vietnamese: boolean; backupDir: string; backups: string[]; boot: string;
};

type ChatGPTAccountStatus = {
  available: boolean;
  authenticated: boolean;
  auth_method?: string | null;
  version?: string | null;
  account?: { email: string | null; plan_type: string | null } | null;
  models: Array<{ slug: string; display_name: string; description: string | null }>;
  default_model?: string | null;
  rate_limits: null | {
    limit_name: string | null;
    plan_type: string | null;
    spend_control_reached: boolean | null;
    windows: Array<{ label: string; used_percent: number | null; remaining_percent: number | null; window_duration_minutes: number | null; resets_at: number | null }>;
    credits: { has_credits: boolean; unlimited: boolean; balance: string | null } | null;
  };
  rate_limits_error?: string | null;
  message?: string;
  error_code?: string;
  checked_at?: string;
};

type ChatGPTLoginState = {
  login_id?: string | null;
  status: 'idle' | 'pending' | 'completed' | 'failed' | 'cancelled';
  success?: boolean | null;
  auth_url?: string | null;
};

type AISchedulerStatus = { running: boolean; interval_ms: number; timezone: string; scheduled_jobs: number; policy: string };

const actions = {
  pause: ['Tạm dừng đăng bài', 'Chặn yêu cầu đăng mới và dừng Scheduler. Yêu cầu đã gửi tới Meta có thể vẫn hoàn tất.'],
  resume: ['Tiếp tục đăng bài', 'Áp dụng lại cấu hình xuất bản và lịch đã bật. Bài quá hạn cần được kiểm tra riêng.'],
  backup: ['Tạo bản sao', 'Lưu dữ liệu, hồ sơ thương hiệu, lịch đăng, media và kết nối đã mã hóa trên máy này.'],
  restore: ['Phục hồi bản sao', 'Dữ liệu hiện tại sẽ được sao lưu trước khi thay thế. Sau khi khởi động lại, hệ thống tạm dừng đăng bài.'],
  restart: ['Khởi động lại dịch vụ', 'Lưu công việc đang sửa trước khi tiếp tục. Giao diện sẽ nạp lại khi Backend sẵn sàng.'],
  stop: ['Dừng hệ thống an toàn', 'Backend và Scheduler sẽ dừng đến khi mở lại ứng dụng hoặc khởi động lại máy.']
};
type Action = keyof typeof actions;

async function request<T>(path = '', body?: object): Promise<T> {
  const response = await fetch('/api/service' + path, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    : { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Không thể kết nối dịch vụ.');
  return data;
}

async function codexRequest<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch('/api/providers/codex' + path, {
    method,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Không thể kết nối Codex App Server.');
  return data;
}

function backupDate(id: string) {
  const time = id.replace(/^backup-(....)(..)(..)T(..)(..)(..)Z-.+$/, '$1-$2-$3T$4:$5:$6Z');
  return new Date(time).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + ' · ' + id.slice(-6);
}

export function ServicePage() {
  const [status, setStatus] = useState<Status>();
  const [failure, setFailure] = useState('');
  const [internet, setInternet] = useState<boolean>();
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState<Action>();
  const [changingAutostart, setChangingAutostart] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [aiStatus, setAiStatus] = useState<ChatGPTAccountStatus>();
  const [checkingAi, setCheckingAi] = useState(false);
  const [loginState, setLoginState] = useState<ChatGPTLoginState>({ status: 'idle' });
  const [loginBusy, setLoginBusy] = useState(false);
  const [savingModel, setSavingModel] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>();
  const [aiScheduler, setAiScheduler] = useState<AISchedulerStatus>();

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, schedulerResponse] = await Promise.all([
        request<Status>(),
        fetch('/api/ai-scheduler/status', { cache: 'no-store' })
      ]);
      setStatus(nextStatus);
      if (schedulerResponse.ok) setAiScheduler(await schedulerResponse.json() as AISchedulerStatus);
      setFailure('');
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Không thể đọc trạng thái.');
    }
  }, []);

  useEffect(() => {
    if (busy || stopped) return;
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [refresh, busy, stopped]);

  async function checkInternet() {
    setChecking(true);
    try { setInternet((await request<{reachable: boolean}>('/internet')).reachable); }
    catch { setInternet(false); }
    finally { setChecking(false); }
  }

  const checkChatGPT = useCallback(async () => {
    setCheckingAi(true);
    try {
      const response = await fetch('/api/providers/codex/account-status', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Không đọc được trạng thái Codex.');
      setAiStatus(data as ChatGPTAccountStatus);
      const modelSlugs = (data.models ?? []).map((model: { slug: string }) => model.slug);
      const preferredModel = modelSlugs.includes(data.default_model) ? data.default_model : modelSlugs[0];
      setSelectedModel(current => current && modelSlugs.includes(current) ? current : preferredModel);
      if (data.available && !data.rate_limits) message.info('Đã kiểm tra provider; app-server chưa trả hạn mức cho tài khoản này.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không kiểm tra được tài khoản ChatGPT.');
    } finally { setCheckingAi(false); }
  }, []);

  const refreshLoginState = useCallback(async () => {
    try {
      const data = await codexRequest<{ login: ChatGPTLoginState }>('/login');
      setLoginState(data.login);
      if (data.login.status === 'completed' && data.login.success) {
        void checkChatGPT();
        void refresh();
      }
    } catch {
      // A running backend may not expose the Codex protocol on this build; keep the service card usable.
    }
  }, [checkChatGPT, refresh]);

  useEffect(() => { void refreshLoginState(); }, [refreshLoginState]);
  useEffect(() => {
    if (loginState.status !== 'pending') return;
    const timer = setInterval(() => { void refreshLoginState(); }, 1500);
    return () => clearInterval(timer);
  }, [loginState.status, refreshLoginState]);

  async function startChatGPTLogin() {
    const popup = window.open('about:blank', '_blank');
    setLoginBusy(true);
    try {
      const data = await codexRequest<{ login: ChatGPTLoginState }>('/login', 'POST');
      setLoginState(data.login);
      if (data.login.auth_url && popup) popup.location.href = data.login.auth_url;
      else if (popup) popup.close();
      if (data.login.auth_url && !popup) message.info('Cho phép cửa sổ bật lên để mở trang đăng nhập OpenAI, hoặc dùng liên kết đăng nhập bên dưới.');
    } catch (error) {
      popup?.close();
      message.error(error instanceof Error ? error.message : 'Không thể bắt đầu đăng nhập ChatGPT.');
    } finally { setLoginBusy(false); }
  }

  async function cancelChatGPTLogin() {
    if (!loginState.login_id) return;
    setLoginBusy(true);
    try {
      const data = await codexRequest<{ login: ChatGPTLoginState }>('/login/cancel', 'POST', { login_id: loginState.login_id });
      setLoginState(data.login);
      message.info('Đã hủy phiên đăng nhập ChatGPT.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không hủy được phiên đăng nhập.');
    } finally { setLoginBusy(false); }
  }

  function changeChatGPTAccount() {
    Modal.confirm({
      title: 'Đăng xuất và đổi tài khoản ChatGPT?',
      content: 'Thao tác này dùng account/logout chính thức của Codex App Server. Nó có thể ảnh hưởng các ứng dụng khác đang dùng cùng hồ sơ Codex trên Windows.',
      okText: 'Đăng xuất và tiếp tục',
      cancelText: 'Giữ tài khoản hiện tại',
      onOk: async () => {
        setLoginBusy(true);
        try {
          await codexRequest('/logout', 'POST');
          setAiStatus(undefined);
          await startChatGPTLogin();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không đăng xuất được Codex.');
        } finally { setLoginBusy(false); }
      }
    });
  }

  async function saveDefaultModel() {
    const modelToSave = selectedModel ?? aiStatus?.default_model ?? aiStatus?.models[0]?.slug;
    if (!modelToSave) return;
    setSavingModel(true);
    try {
      await codexRequest('/default-model', 'PUT', { model: modelToSave });
      setSelectedModel(modelToSave);
      setAiStatus(current => current ? { ...current, default_model: modelToSave } : current);
      message.success('Đã lưu model mặc định cho các nhiệm vụ Codex mới.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được model mặc định.');
    } finally { setSavingModel(false); }
  }

  async function changeAutostart(enabled: boolean) {
    setChangingAutostart(true);
    try {
      await request<{ok: boolean; autostart: boolean}>('/autostart', { confirm: 'autostart', enabled });
      setStatus(current => current ? { ...current, autostart: enabled } : current);
      message.success(enabled ? 'Đã bật khởi động cùng Windows sau khi đăng nhập.' : 'Đã tắt khởi động cùng Windows.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không đổi được tùy chọn khởi động.');
      void refresh();
    } finally { setChangingAutostart(false); }
  }

  function confirm(action: Action) {
    Modal.confirm({
      title: actions[action][0] + '?',
      content: <>{actions[action][1]} {action === 'restore' && selected && <strong>{backupDate(selected)}</strong>}</>,
      okText: actions[action][0], cancelText: 'Hủy', okButtonProps: { danger: ['stop', 'restore'].includes(action) },
      onOk: async () => {
        setBusy(action);
        try {
          const result = await request<{id?: string}>('/' + action, { confirm: action, id: selected });
          if (action === 'stop') return setStopped(true);
          if (action === 'restart' || action === 'restore') {
            for (let i = 0; i < 40; i++) {
              await new Promise(resolve => setTimeout(resolve, 1000));
              try {
                const next = await request<Status>();
                if (next.pid !== status?.pid) return location.reload();
              } catch { /* The process is being replaced. */ }
            }
            throw Error('Chưa kết nối lại được. Mở lại ứng dụng từ biểu tượng và kiểm tra nhật ký nếu cần.');
          }
          if (result.id) setSelected(result.id);
          message.success(result.id ? 'Đã lưu bản sao ' + backupDate(result.id) : 'Đã cập nhật chế độ đăng bài.');
        } catch (error) { message.error(error instanceof Error ? error.message : 'Thao tác thất bại.'); }
        finally { setBusy(undefined); }
      }
    });
  }

  if (stopped) return <Alert type="info" showIcon message="Đã yêu cầu dừng hệ thống" description="Bạn có thể đóng cửa sổ này. Mở lại từ biểu tượng ứng dụng để khởi động Backend." />;
  if (failure) return <Alert type="error" showIcon message="Chưa kết nối được Backend" description={failure + ' Mở lại từ biểu tượng ứng dụng nếu dịch vụ đã dừng.'} action={<Button onClick={refresh}>Thử lại</Button>} />;
  if (!status) return <Card loading />;
  const { scheduler, paused, publishing, facebook, codex, schedulerConfigured } = status;
  const fbText: Record<string, string> = { connected: 'Đã kết nối', not_connected: 'Chưa kết nối', not_configured: 'Chưa cấu hình', missing_permissions: 'Thiếu quyền', token_expired: 'Token hết hạn', reauth_required: 'Cần đăng nhập lại', token_invalid: 'Token không hợp lệ', token_revoked: 'Đã thu hồi', connection_error: 'Lỗi kết nối' };
  const reports = [
    { name: 'Backend', icon: <DatabaseOutlined />, ok: true, text: status.busy ? 'Đang xử lý' : 'Đang chạy', detail: 'V' + status.version + ' · PID ' + status.pid },
    { name: 'Scheduler', icon: <ScheduleOutlined />, ok: scheduler, text: paused ? 'Tạm dừng' : scheduler ? 'Đang chạy' : 'Đã tắt',
      detail: !publishing ? 'Chưa bật xuất bản' : !schedulerConfigured ? 'Chưa bật lịch tự động' : 'Giờ Việt Nam · UTC+7' },
    { name: 'Codex CLI', icon: <RobotOutlined />, ok: codex.ready, text: codex.ready ? 'Đã xác thực ChatGPT' : 'Chưa sẵn sàng', detail: codex.version || codex.auth_status },
    { name: 'Facebook', icon: <FacebookOutlined />, ok: facebook === 'connected', text: fbText[facebook] ?? facebook, detail: 'Xác minh quyền tại Cài đặt' },
    { name: 'Internet', icon: <CloudOutlined />, ok: internet === true, text: internet === undefined ? (navigator.onLine ? 'Chưa kiểm tra HTTPS' : 'Ngoại tuyến') : internet ? 'Có kết nối' : 'Không xác minh được',
      detail: <Button type="link" size="small" style={{ padding: 0 }} loading={checking} onClick={checkInternet}>Kiểm tra qua Google</Button> }
  ];
  const button = (action: Action, icon: React.ReactNode, disabled = false) => (
    <Button icon={icon} danger={action === 'stop'} loading={busy === action} disabled={disabled || !!busy} onClick={() => confirm(action)}>{actions[action][0]}</Button>
  );

  return <div className="space-y-4">
    <Card title="Tài khoản ChatGPT và provider AI" extra={<Button icon={<ReloadOutlined />} loading={checkingAi} onClick={checkChatGPT}>Kiểm tra model và hạn mức</Button>}>
      <Space direction="vertical" size="middle" className="w-full">
        <Alert type={codex.ready ? 'success' : 'warning'} showIcon
          message={codex.ready ? 'Codex CLI đã đăng nhập bằng tài khoản ChatGPT' : 'Codex CLI chưa sẵn sàng'}
          description={codex.ready
            ? 'Một tài khoản ChatGPT dùng chung được cho cả 7 nhân viên AI; mỗi job có thể điều phối các vai trò phù hợp. Provider hiện tại dùng Codex CLI, không dùng API key.'
            : codex.guidance} />
        {aiStatus && <>
          {aiStatus.account?.email && <Typography.Text>Tài khoản: <Typography.Text strong>{aiStatus.account.email}</Typography.Text></Typography.Text>}
          {aiStatus.account?.plan_type && <Typography.Text>Gói: {aiStatus.account.plan_type}</Typography.Text>}
          <Typography.Text type="secondary">{aiStatus.message}</Typography.Text>
          {aiStatus.models.length > 0
            ? <div><Typography.Text strong>Model mặc định cho nhiệm vụ mới:</Typography.Text><Space className="mt-2" wrap>
                <Select aria-label="Model mặc định Codex" style={{ minWidth: 280 }} value={selectedModel ?? aiStatus.models[0]?.slug}
                  onChange={setSelectedModel} options={aiStatus.models.map(model => ({ value: model.slug, label: `${model.display_name} (${model.slug})` }))} />
                <Button loading={savingModel} onClick={saveDefaultModel}>Lưu model</Button>
              </Space></div>
            : <Typography.Text type="secondary">App-server không trả catalog model ở lần kiểm tra này.</Typography.Text>}
          {aiStatus.rate_limits?.windows?.length
            ? <div><Typography.Text strong>Hạn mức tài khoản:</Typography.Text><div className="mt-2 flex flex-wrap gap-2">
                {aiStatus.rate_limits.windows.map((window, index) => <Tag key={`${window.label}-${index}`} color={window.remaining_percent !== null && window.remaining_percent < 15 ? 'orange' : 'blue'}>
                  {window.window_duration_minutes ? `${Math.round(window.window_duration_minutes / 60)} giờ` : `Cửa sổ ${index + 1}`}: còn {window.remaining_percent === null ? 'chưa rõ' : `${window.remaining_percent}%`}
                  {window.resets_at ? ` · reset ${new Date(window.resets_at * 1000).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` : ''}
                </Tag>)}
              </div></div>
            : aiStatus.rate_limits_error && <Alert type="info" showIcon message="Hạn mức chưa đọc được từ app-server" description="Mở Usage trong ChatGPT để xem hạn mức hiện hành. Hệ thống không tự đổi sang API tính phí." />}
          {aiStatus.checked_at && <Typography.Text type="secondary" className="text-xs">Kiểm tra lúc {new Date(aiStatus.checked_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.</Typography.Text>}
        </>}
        <Space wrap>
          <Button href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Mở Usage trong ChatGPT</Button>
          {loginState.status === 'pending' ? <>
            {loginState.auth_url && <Button href={loginState.auth_url} target="_blank" rel="noreferrer">Mở trang đăng nhập OpenAI</Button>}
            <Button loading={loginBusy} onClick={cancelChatGPTLogin}>Hủy đăng nhập</Button>
            <Typography.Text type="secondary">Đang chờ hoàn tất đăng nhập trong trình duyệt; ứng dụng sẽ tự kiểm tra kết quả.</Typography.Text>
          </> : <>
            <Button type="primary" icon={<RobotOutlined />} loading={loginBusy} onClick={codex.ready ? changeChatGPTAccount : startChatGPTLogin}>
              {codex.ready ? 'Đổi tài khoản ChatGPT' : 'Đăng nhập với ChatGPT'}
            </Button>
            {loginState.status === 'failed' && <Typography.Text type="danger">Đăng nhập chưa hoàn tất. Bạn có thể thử lại.</Typography.Text>}
          </>}
        </Space>
        <Alert type="info" showIcon message="Ảnh AI và poster là hai khả năng khác nhau"
          description="Codex CLI có thể tạo poster bằng SVG/HTML và render PNG cục bộ. Luồng ChatGPT plan hiện không cung cấp công cụ image generation cho app; không báo poster renderer là AI tạo ảnh." />
      </Space>
    </Card>
    <Card title="Dịch vụ trên máy" extra={<Button icon={<SyncOutlined />} onClick={refresh} disabled={!!busy}>Làm mới</Button>}>
      {aiScheduler && <Alert className="mb-4" type={aiScheduler.running ? 'success' : 'warning'} showIcon
        message={`Scheduler AI ${aiScheduler.running ? 'đang chạy' : 'đang dừng'} · ${aiScheduler.scheduled_jobs} job đã đặt lịch · ${aiScheduler.timezone}`}
        description={aiScheduler.policy} />}
      <Row gutter={[16, 20]}>
        {reports.map(item => <Col xs={24} sm={12} xl={item.name === 'Internet' ? 4 : 5} key={item.name}>
          <Space direction="vertical" size={5}>
            <Typography.Text strong>{item.icon} {item.name}</Typography.Text>
            <Tag color={item.ok ? 'green' : 'default'}>{item.text}</Tag>
            <Typography.Text type="secondary" className="text-xs">{item.detail}</Typography.Text>
          </Space>
        </Col>)}
      </Row>
      <div className="mt-6 pt-4 border-t border-slate-100">
        <Typography.Paragraph>Đóng cửa sổ vẫn giữ dịch vụ nền. Hệ thống chỉ đăng bài đã duyệt khi đủ quyền và đã bật xuất bản.</Typography.Paragraph>
        <Space wrap>
          {paused ? button('resume', <PlayCircleOutlined />) : button('pause', <PauseCircleOutlined />)}
          {button('restart', <ReloadOutlined />)}
          {button('stop', <PoweroffOutlined />)}
        </Space>
      </div>
    </Card>
    <Card title="Khởi động cùng Windows">
      <Space align="start">
        <Switch checked={status.autostart} loading={changingAutostart} disabled={!!busy} onChange={changeAutostart} />
        <div>
          <Typography.Text strong>{status.autostart ? 'Đang bật' : 'Đang tắt'}</Typography.Text>
          <Typography.Paragraph type="secondary" className="mb-0">
            Khi bật, Backend và Scheduler khởi động sau khi tài khoản Windows của bạn đăng nhập. Tùy chọn này không lưu mật khẩu.
          </Typography.Paragraph>
        </div>
      </Space>
    </Card>
    {status.boot === 'login' && <Alert type="warning" showIcon message="Ubuntu chưa cho phép chạy trước đăng nhập. Dịch vụ sẽ khởi động khi bạn đăng nhập." />}
    {paused && <Alert type="warning" showIcon message="Đã tạm dừng cả đăng ngay và đăng theo lịch. Hãy kiểm tra lịch trước khi tiếp tục." />}
    <Card title="Sao lưu và phục hồi">
      <Typography.Paragraph type="secondary">Bản sao nằm tại <Typography.Text code copyable>{status.backupDir}</Typography.Text>. Giữ khóa mã hóa Meta ở nơi an toàn riêng.</Typography.Paragraph>
      <Space wrap>
        {button('backup', <DatabaseOutlined />)}
        <Select aria-label="Bản sao" style={{ width: 256 }} placeholder="Chọn bản sao để phục hồi" value={selected} onChange={setSelected}
          options={status.backups.map(id => ({ value: id, label: backupDate(id) }))} />
        {button('restore', <ReloadOutlined />, !selected)}
      </Space>
    </Card>
    <Card title="Kiểm tra cấu hình">
      <Space direction="vertical" size="middle">
        <Space wrap><Tag color={status.browser ? 'green' : 'orange'}>Chromium / Chrome / Edge · {status.browser ? 'Đã tìm thấy' : 'Chưa tìm thấy'}</Tag>
          <Tag color={status.vietnamese ? 'green' : 'orange'}>Font tiếng Việt · {status.vietnamese ? 'Có sẵn' : 'Chưa xác minh'}</Tag></Space>
        <div><Typography.Text strong>Codex CLI</Typography.Text> · {codex.guidance} Xác thực tài khoản chưa xác nhận một nhiệm vụ AI đã chạy thành công.</div>
        <Typography.Text type="secondary">Chế độ Prompt thủ công luôn có sẵn khi Codex CLI chưa sẵn sàng.</Typography.Text>
      </Space>
    </Card>
  </div>;
}
