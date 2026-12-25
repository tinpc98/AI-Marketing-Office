import React, { useState } from 'react';
import { Layout, Menu, Button, Tag, Space, Typography, Drawer, Grid, message } from 'antd';
import {
  DashboardOutlined,
  TeamOutlined,
  FacebookOutlined,
  CarryOutOutlined,
  MessageOutlined,
  FileTextOutlined,
  PictureOutlined,
  CalendarOutlined,
  BarChartOutlined,
  SettingOutlined,
  ControlOutlined,
  SyncOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MenuOutlined
} from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client';

const { Header, Sider, Content } = Layout;
const { useBreakpoint } = Grid;

const desktop = Boolean(document.querySelector('meta[name="aimo-desktop"]'));
const MENU_ITEMS = [
  { key: '/', icon: <DashboardOutlined />, label: 'Tổng quan' },
  { key: '/dispatch', icon: <MessageOutlined />, label: 'Giao việc Trưởng phòng' },
  { key: '/team', icon: <TeamOutlined />, label: 'Phòng Marketing AI' },
  { key: '/fanpages', icon: <FacebookOutlined />, label: 'Quản lý Fanpage' },
  { key: '/facebook', icon: <FacebookOutlined />, label: 'Trung tâm Facebook' },
  { key: '/tasks', icon: <CarryOutOutlined />, label: 'Nhiệm vụ & Hàng loạt' },
  { key: '/content', icon: <FileTextOutlined />, label: 'Kho Content' },
  { key: '/media', icon: <PictureOutlined />, label: 'Kho hình ảnh & video' },
  { key: '/calendar', icon: <CalendarOutlined />, label: 'Lịch nội dung' },
  { key: '/analytics', icon: <BarChartOutlined />, label: 'Thống kê cơ bản' },
  ...(desktop ? [{ key: '/service', icon: <ControlOutlined />, label: 'Quản lý dịch vụ' }] : []),
  { key: '/settings', icon: <SettingOutlined />, label: 'Cài đặt' }
];

interface AppLayoutProps {
  children: React.ReactNode;
  onSyncCompleted?: () => void;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children, onSyncCompleted }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const screens = useBreakpoint();
  const isMobile = !screens.lg;

  const handleSync = async () => {
    setSyncing(true);
    try {
      const { report } = await api.syncV1();
      if (report.rejected_runs.length > 0) {
        message.warning(
          `Đồng bộ xong ${report.imported_runs.length} run; từ chối ${report.rejected_runs.length} run lỗi schema.`
        );
      } else {
        message.success(
          `Đồng bộ V1 thành công: +${report.posts_added} bài mới, ${report.posts_unchanged} bài giữ nguyên.`
        );
      }
      onSyncCompleted?.();
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Đồng bộ thất bại');
    } finally {
      setSyncing(false);
    }
  };

  const menuContent = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[location.pathname]}
      items={MENU_ITEMS}
      onClick={({ key }) => {
        navigate(key);
        setMobileOpen(false);
      }}
    />
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!isMobile ? (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          trigger={null}
          width={252}
          style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}
        >
          <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-800">
            {desktop ? <img src="/icon.svg" alt="" className="shrink-0 w-10 h-10" /> : <div
              className="flex items-center justify-center rounded-lg font-bold text-white shrink-0"
              style={{ width: 36, height: 36, backgroundColor: '#F37021' }}
            >
              AI
            </div>}
            {!collapsed && (
              <div className="overflow-hidden">
                <div className="text-white font-semibold text-sm truncate">AI Marketing Office</div>
                <div className="text-slate-400 text-xs truncate">Phiên bản V3 · Local</div>
              </div>
            )}
          </div>
          <div className="py-2">{menuContent}</div>
        </Sider>
      ) : (
        <Drawer
          placement="left"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          styles={{ body: { padding: 0, background: '#0f172a' }, header: { background: '#0f172a', color: '#fff' } }}
          title={<span className="text-white font-semibold">AI Marketing Office V3</span>}
          width={256}
        >
          {menuContent}
        </Drawer>
      )}

      <Layout style={{ minWidth: 0 }}>
        <Header
          style={{
            background: '#ffffff',
            padding: isMobile ? '0 12px' : '0 20px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 20,
            height: 60
          }}
        >
          <Space>
            {isMobile ? (
              <Button icon={<MenuOutlined />} onClick={() => setMobileOpen(true)} />
            ) : (
              <Button
                type="text"
                icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
                onClick={() => setCollapsed(!collapsed)}
              />
            )}
            <Typography.Text strong className="text-slate-800 hidden sm:inline">
              {MENU_ITEMS.find((m) => m.key === location.pathname)?.label ?? 'AI Marketing Office V3'}
            </Typography.Text>
          </Space>

          <Space wrap size="small">
            <Tag color="default" className="hidden md:inline-block">
              Máy cục bộ
            </Tag>
            <Tag color="orange" className="hidden sm:inline-block">
              Giờ VN (+07:00)
            </Tag>
            <Button type="primary" icon={<SyncOutlined spin={syncing} />} loading={syncing} onClick={handleSync}>
              Đồng bộ V1
            </Button>
          </Space>
        </Header>

        <Content className="p-3 sm:p-4 md:p-6 max-w-[1440px] w-full mx-auto min-w-0 overflow-x-hidden">{children}</Content>
      </Layout>
    </Layout>
  );
};
