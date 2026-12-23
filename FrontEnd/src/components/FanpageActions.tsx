import { useEffect, useState } from 'react';
import { Alert, Avatar, Button, Form, Input, Modal, Space, Table, Tag, Typography, message } from 'antd';
import { FacebookFilled, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { normalizeFacebookUrl, suggestFanpageId } from '../../../shared/facebook.js';
import { api } from '../api/client';
import type { FanpageConfig, MetaConnectionStatus, MetaPageConnection } from '../types';

type Props = { onAdded: () => void };

export function AddFanpage({ reservedIds, onAdded }: Props & { reservedIds: string[] }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<{ name: string; id?: string; facebook_url?: string }>();
  const [custom, setCustom] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (busy) return;
    setError('');
    try {
      const values = await form.validateFields();
      setBusy(true);
      const { fanpage } = await api.createFanpage({
        name: values.name.trim(), id: values.id?.trim() || undefined, facebook_url: values.facebook_url?.trim() || null
      });
      setOpen(false);
      message.success('Đã thêm ' + fanpage.name + '. Chọn Sửa để bổ sung bộ nhớ thương hiệu.');
      onAdded();
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally { setBusy(false); }
  };
  return <>
    <Button type="primary" icon={<PlusOutlined />} onClick={() => {
      setError(''); setCustom(false); form.resetFields(); setOpen(true);
    }}>Thêm Fanpage</Button>
    <Modal forceRender open={open} title="Thêm Fanpage" okText="Tạo Fanpage" confirmLoading={busy}
      onCancel={() => !busy && setOpen(false)} onOk={save}>
      <Form form={form} name="quick" layout="vertical" onFinish={save}
        onValuesChange={(changed, all) => {
          setError('');
          if ('id' in changed) setCustom(Boolean(changed.id?.trim()));
          if ('name' in changed && !custom) {
            form.setFieldValue('id', all.name?.trim() ? suggestFanpageId(all.name, new Set(reservedIds)) : '');
          }
        }}>
        <Form.Item name="name" label="Tên Fanpage" rules={[{ required: true, whitespace: true, message: 'Nhập tên Fanpage.' }]}>
          <Input placeholder="Tên chính thức hoặc tên nháp" />
        </Form.Item>
        <Form.Item name="id" label="ID nội bộ" extra="Tự đề xuất theo tên. Có thể sửa trước khi tạo."
          rules={[{ pattern: /^[a-z0-9][a-z0-9-]{1,48}$/, message: 'Dùng 2–49 chữ thường, số hoặc gạch nối, bắt đầu bằng chữ hoặc số.' }]}>
          <Input placeholder="Tự động" />
        </Form.Item>
        <Form.Item name="facebook_url" label="URL Facebook (tùy chọn)" rules={[{
          validator: async (_, value) => {
            if (value?.trim() && !normalizeFacebookUrl(value)) throw new Error('Dùng facebook.com/ten.trang hoặc facebook.com/profile.php?id=123.');
          }
        }]}>
          <Input placeholder="facebook.com/profile.php?id=…" onBlur={e => {
            const normalized = normalizeFacebookUrl(e.target.value);
            if (normalized) form.setFieldValue('facebook_url', normalized);
          }} />
        </Form.Item>
        <Typography.Paragraph type="secondary">
          Bạn có thể soạn nội dung khi chưa kết nối Facebook. Chọn Sửa sau khi tạo để thêm chủ đề, hotline và quy tắc nội dung.
        </Typography.Paragraph>
        {error && <Alert type="error" showIcon message={error} />}
      </Form>
    </Modal>
  </>;
}

function MetaSetup({ status }: { status: MetaConnectionStatus }) {
  const config = status.configuration;
  const missing = [
    !config.app_id_configured && 'META_APP_ID',
    !config.app_secret_configured && 'META_APP_SECRET',
    !config.redirect_uri_configured && 'META_REDIRECT_URI (HTTPS)',
    !config.token_encryption_configured && 'khóa mã hóa token'
  ].filter(Boolean);
  return <Alert type="warning" showIcon message={'Chưa cấu hình Meta · Thiếu ' + missing.join(', ')}
    description={<div className="space-y-2">
      <p>Trong Meta for Developers, chọn ứng dụng và cấu hình Facebook Login. Khai báo URL HTTPS chính xác trong <b>Valid OAuth Redirect URIs</b>.</p>
      <p>Trên Ubuntu, mở <code>~/.local/share/ai-marketing-office/settings.env</code>. Điền META_APP_ID và META_APP_SECRET từ phần cài đặt cơ bản của ứng dụng. Đặt META_REDIRECT_URI trùng URL đã khai báo.</p>
      <p>Chỉ chuyển tiếp GET <code>/api/meta/oauth/callback</code> qua HTTPS đến cùng đường dẫn trên <code>127.0.0.1:39831</code> với Host nội bộ. Giữ kín App Secret và khóa <code>meta.key</code> do bản cài tạo.</p>
      <p>Khởi động lại trong Quản lý dịch vụ. Cấp {config.import_permissions.join(' và ')} cho các trang cần nhập.</p>
      <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">Mở Meta for Developers</a>
    </div>} />;
}

const problems: Record<string, string> = {
  token_expired: 'Phiên Facebook đã hết hạn. Hãy kết nối lại.',
  token_revoked: 'Quyền truy cập đã bị thu hồi. Hãy cấp quyền lại.',
  token_invalid: 'Token không hợp lệ. Hãy kết nối lại.',
  reauth_required: 'Facebook yêu cầu đăng nhập lại.',
  connection_error: 'Không đọc được danh sách. Kiểm tra mạng, quyền của ứng dụng và thử tải lại.'
};

export function ImportFacebookPages({ onAdded }: Props) {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.has('meta') || params.has('meta_error'));
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [local, setLocal] = useState<FanpageConfig[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.has('meta_error')
    ? 'Chưa hoàn tất cấp quyền. Kiểm tra URL chuyển hướng, quyền và cấu hình ứng dụng trước khi thử lại.' : '');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setBusy(true);
    void Promise.all([api.getMetaStatus(), api.getFanpages()]).then(([meta, profiles]) => {
      if (active) { setStatus(meta); setLocal(profiles.fanpages); }
    }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [open]);

  const close = () => {
    setOpen(false); setSelected([]); setStatus(null); setError('');
    if (params.has('meta') || params.has('meta_error')) setParams({}, { replace: true });
  };
  const act = async (action: 'authorize' | 'refresh' | 'import') => {
    setError(''); setBusy(true);
    try {
      if (action === 'authorize') {
        const { authorization_url } = await api.startMetaOAuth(true);
        const url = new URL(authorization_url);
        if (url.origin !== 'https://www.facebook.com') throw new Error('Địa chỉ OAuth không hợp lệ.');
        window.location.assign(url.href);
      } else if (action === 'refresh') {
        setSelected([]);
        const [meta, profiles] = await Promise.all([api.verifyMeta(), api.getFanpages()]);
        setStatus(meta); setLocal(profiles.fanpages);
      } else {
        const result = await api.importMetaPages(selected);
        message.success('Đã nhập ' + result.imported_count + ' Fanpage. Chọn Sửa để thêm chủ đề, hotline và quy tắc nội dung.');
        close(); onAdded();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thực hiện được thao tác.');
    } finally { setBusy(false); }
  };
  const existing = (page: MetaPageConnection) => page.linked_profile_id || local.find(fp =>
    fp.facebook_page_id === page.page_id || (page.facebook_url && fp.facebook_url === page.facebook_url))?.id;
  const missing = status?.configuration.import_permissions.filter(p => !status.granted_permissions.includes(p)) ?? [];
  return <>
    <Button icon={<FacebookFilled />} onClick={() => setOpen(true)}>Kết nối Facebook</Button>
    <Modal open={open} title="Kết nối Facebook" width={740} onCancel={() => !busy && close()}
      footer={<Space wrap>
        <Button disabled={busy} onClick={close}>Đóng</Button>
        {status?.configured && status.user && <Button icon={<ReloadOutlined />} loading={busy} onClick={() => act('refresh')}>Tải lại danh sách</Button>}
        {status?.configured && <Button type={status.can_import ? 'default' : 'primary'} loading={busy} onClick={() => act('authorize')}>
          {status.user ? 'Cấp quyền lại' : 'Tiếp tục với Facebook'}
        </Button>}
        {status?.can_import && <Button type="primary" disabled={!selected.length} loading={busy} onClick={() => act('import')}>
          Xác nhận nhập ({selected.length})
        </Button>}
      </Space>}>
      <div className="space-y-3 py-2">
        {error && <Alert type="error" showIcon message={error} />}
        {!status && busy && <p>Đang kiểm tra cấu hình…</p>}
        {status && !status.configured && <MetaSetup status={status} />}
        {status?.configured && <>
          <Alert type={status.can_import ? 'success' : status.user ? 'warning' : 'info'} showIcon
            message={status.user ? 'Tài khoản Facebook · ' + status.user.name : 'Chưa kết nối Facebook'}
            description={problems[status.status] ?? (status.can_import
              ? 'Chọn các trang muốn nhập và liên kết. Hệ thống sẽ xác minh lại quyền trước khi lưu. Thao tác này không đăng bài.'
              : 'Cho phép ' + missing.join(' và ') + ' trên Facebook và chọn các trang bạn quản lý. Chỉ yêu cầu quyền đọc để nhập trang.')} />
          {status.can_import && <>
            <Table<MetaPageConnection> size="small" dataSource={status.pages} rowKey="page_id" pagination={{ pageSize: 6, hideOnSinglePage: true }}
              rowSelection={{ selectedRowKeys: selected, onChange: keys => setSelected(keys.map(String)),
                getCheckboxProps: row => ({ disabled: Boolean(existing(row)) || busy }) }}
              locale={{ emptyText: 'Facebook chưa trả về trang nào. Kiểm tra quyền quản lý trang và lựa chọn khi cấp quyền.' }}
              columns={[
                { title: 'Fanpage', render: (_, page) => <Space>
                  <Avatar src={page.facebook_avatar_url || undefined}>{page.name.slice(0, 1)}</Avatar>
                  {page.facebook_url ? <a target="_blank" rel="noopener noreferrer" href={page.facebook_url}>{page.name}</a> : page.name}
                </Space> },
                { title: 'Page ID', dataIndex: 'page_id' },
                { title: 'Hồ sơ', render: (_, page) => existing(page) ? <Tag>Đã có · {existing(page)}</Tag> : <Tag color="blue">Mới</Tag> }
              ]} />
            <Typography.Text type="secondary">Với trang đã có hồ sơ, vào Cài đặt để liên kết. Bạn có thể thêm hotline, chủ đề và quy tắc nội dung bằng nút Sửa.</Typography.Text>
          </>}
        </>}
      </div>
    </Modal>
  </>;
}
