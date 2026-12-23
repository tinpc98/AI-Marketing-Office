import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Col, Modal, Row, Select, Space, Tag, Typography, message } from 'antd';
import {
  CloudOutlined, DatabaseOutlined, FacebookOutlined, PauseCircleOutlined, PlayCircleOutlined,
  PoweroffOutlined, ReloadOutlined, RobotOutlined, ScheduleOutlined, SyncOutlined
} from '@ant-design/icons';
import type { ProviderHealth } from '../types';

type Status = {
  version: string; pid: number; busy: boolean; codex: ProviderHealth; facebook: string;
  scheduler: boolean; schedulerConfigured: boolean; publishing: boolean; paused: boolean;
  browser: boolean; vietnamese: boolean; backupDir: string; backups: string[]; boot: string;
};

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
  const [stopped, setStopped] = useState(false);
  const [selected, setSelected] = useState<string>();

  const refresh = useCallback(async () => {
    try {
      setStatus(await request<Status>());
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
    <Card title="Dịch vụ trên máy" extra={<Button icon={<SyncOutlined />} onClick={refresh} disabled={!!busy}>Làm mới</Button>}>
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
        <Typography.Text type="secondary">Manual Antigravity luôn có sẵn để xuất brief và prompt thủ công.</Typography.Text>
      </Space>
    </Card>
  </div>;
}
