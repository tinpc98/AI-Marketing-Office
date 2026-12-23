import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Select, Space, Table, Tag, Typography, Modal, message } from 'antd';
import { LinkOutlined, LoginOutlined, SyncOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import type { FanpageConfig, MetaConnectionStatus, MetaPageConnection } from '../types';

const STATUS_LABELS: Record<string, string> = {
  not_configured: 'Chưa cấu hình',
  not_connected: 'Chưa kết nối',
  connected: 'Đã kết nối',
  missing_permissions: 'Thiếu quyền',
  token_expired: 'Token hết hạn',
  token_revoked: 'Token bị thu hồi',
  reauth_required: 'Cần xác thực lại',
  token_invalid: 'Token không hợp lệ',
  connection_error: 'Lỗi kết nối'
};

export const MetaConnectionPanel: React.FC = () => {
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [fanpages, setFanpages] = useState<FanpageConfig[]>([]);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const result = await api.getMetaStatus();
    setStatus(result);
    setSelected(Object.fromEntries(result.pages.filter((page) => page.linked_profile_id).map((page) => [page.page_id, page.linked_profile_id as string])));
  };

  useEffect(() => {
    void Promise.all([api.getMetaStatus(), api.getFanpages()]).then(([meta, local]) => {
      setStatus(meta);
      setFanpages(local.fanpages);
      setSelected(Object.fromEntries(meta.pages.filter((page) => page.linked_profile_id).map((page) => [page.page_id, page.linked_profile_id as string])));
    }).catch((error) => message.error(error instanceof Error ? error.message : 'Không tải được trạng thái Meta'));
  }, []);

  const connect = async () => {
    setBusy(true);
    try {
      const result = await api.startMetaOAuth();
      window.location.assign(result.authorization_url);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không khởi tạo được Meta OAuth');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      setStatus(await api.verifyMeta());
      message.success('Đã kiểm tra kết nối và quyền Meta.');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không xác minh được Meta');
    } finally {
      setBusy(false);
    }
  };

  const linkPage = async (pageId: string) => {
    const profileId = selected[pageId];
    if (!profileId) return;
    setBusy(true);
    try {
      setStatus(await api.linkMetaPage(pageId, profileId));
      message.success(`Đã liên kết Meta Page với hồ sơ ${profileId}. Hồ sơ thương hiệu không bị ghi đè.`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không liên kết được Page');
    } finally {
      setBusy(false);
    }
  };

  const syncPage = async (page: MetaPageConnection) => {
    setBusy(true);
    try {
      const result = await api.syncMetaPage(page.page_id);
      message.info(`${result.note} Meta Page: ${String(result.page.name ?? page.name)} (${page.page_id}).`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không đọc được thông tin Meta Page');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = () => {
    Modal.confirm({
      title: 'Ngắt kết nối Meta?',
      content: 'Token đã lưu sẽ bị xóa cục bộ và ứng dụng sẽ yêu cầu Meta thu hồi quyền nếu có thể.',
      okText: 'Ngắt kết nối',
      cancelText: 'Hủy',
      onOk: async () => {
        setBusy(true);
        try {
          const result = await api.disconnectMeta();
          await refresh();
          message.success(result.remote_revoked ? 'Đã ngắt kết nối và yêu cầu Meta thu hồi quyền.' : 'Đã xóa token cục bộ khỏi ứng dụng.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không ngắt được Meta');
        } finally {
          setBusy(false);
        }
      }
    });
  };

  const columns = [
    { title: 'Meta Page', render: (_: unknown, page: MetaPageConnection) => <span>{page.name} <Typography.Text type="secondary">({page.page_id})</Typography.Text></span> },
    { title: 'Quyền Page', dataIndex: 'tasks', render: (tasks: string[]) => tasks?.join(', ') || 'Không có task' },
    { title: 'Hồ sơ local', render: (_: unknown, page: MetaPageConnection) => (
      <Space wrap>
        <Select
          style={{ minWidth: 220 }}
          placeholder="Chọn hồ sơ Fanpage"
          value={selected[page.page_id]}
          onChange={(value) => setSelected((current) => ({ ...current, [page.page_id]: value }))}
          options={fanpages.map((local) => ({ value: local.id, label: local.id }))}
        />
        <Button icon={<LinkOutlined />} disabled={!selected[page.page_id]} loading={busy} onClick={() => void linkPage(page.page_id)}>Liên kết</Button>
      </Space>
    ) },
    { title: 'Đối chiếu', render: (_: unknown, page: MetaPageConnection) => (
      <Space>
        <Tag color={page.status === 'available' ? 'green' : 'warning'}>{page.status}</Tag>
        <Button size="small" icon={<SyncOutlined />} loading={busy} onClick={() => void syncPage(page)}>Đọc thông tin Meta</Button>
      </Space>
    ) }
  ];

  if (!status) return <Card title="Kết nối Meta" loading />;
  const connected = status.status === 'connected';
  const alertType = connected ? 'success' : status.status === 'missing_permissions' ? 'warning' : 'info';

  return (
    <Card
      title="Kết nối Meta / Facebook"
      extra={<Tag color={connected ? 'success' : 'default'}>{STATUS_LABELS[status.status] ?? status.status}</Tag>}
    >
      <Alert
        type={alertType}
        showIcon
        className="mb-4"
        message={status.user ? `Meta user: ${status.user.name} (${status.user.id})` : 'Meta OAuth chưa kết nối'}
        description={status.configuration.reason ?? `Quyền được cấp: ${status.granted_permissions.join(', ') || 'chưa có'}. Bài đăng live và scheduler vẫn do biến môi trường điều khiển; giao diện này không tự đăng bài.`}
      />
      <Space wrap className="mb-4">
        {!connected && <Button type="primary" icon={<LoginOutlined />} disabled={!status.configured} loading={busy} onClick={() => void connect()}>Kết nối bằng OAuth</Button>}
        {status.user && <Button icon={<SyncOutlined />} loading={busy} onClick={() => void verify()}>Kiểm tra quyền / token</Button>}
        {status.user && <Button danger onClick={disconnect} loading={busy}>Ngắt kết nối</Button>}
        <Typography.Text type="secondary">Graph API {status.configuration.graph_api_version} · Token không hiển thị trong giao diện.</Typography.Text>
      </Space>
      {status.missing_permissions.length > 0 && <Alert type="warning" className="mb-4" message={`Thiếu permission: ${status.missing_permissions.join(', ')}`} />}
      <Table<MetaPageConnection>
        rowKey="page_id"
        size="small"
        pagination={false}
        dataSource={status.pages}
        columns={columns}
        locale={{ emptyText: 'Chưa có Meta Page được cấp quyền. Kết nối OAuth để tải danh sách Page và quyền tác vụ.' }}
      />
      <Typography.Paragraph type="secondary" className="mt-3 mb-0">
        Nút “Đọc thông tin Meta” chỉ trả dữ liệu để đối chiếu; không cập nhật tên, màu sắc hay hotline hồ sơ local. Chỉ liên kết Page có task đăng phù hợp.
      </Typography.Paragraph>
    </Card>
  );
};
