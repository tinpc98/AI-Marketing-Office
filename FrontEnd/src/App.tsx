import React, { Suspense, lazy, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Card, Skeleton } from 'antd';
import { AppLayout } from './components/AppLayout';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ChatDispatchPage = lazy(() => import('./pages/ChatDispatchPage').then((m) => ({ default: m.ChatDispatchPage })));
const TeamPage = lazy(() => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })));
const FanpagesPage = lazy(() => import('./pages/FanpagesPage').then((m) => ({ default: m.FanpagesPage })));
const FacebookCenterPage = lazy(() => import('./pages/FacebookCenterPage').then((m) => ({ default: m.FacebookCenterPage })));
const TasksPage = lazy(() => import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const ContentPage = lazy(() => import('./pages/ContentPage').then((m) => ({ default: m.ContentPage })));
const MediaPage = lazy(() => import('./pages/MediaPage').then((m) => ({ default: m.MediaPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const ServicePage = lazy(() => import('./pages/ServicePage').then((m) => ({ default: m.ServicePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

export const App: React.FC = () => {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const bumpRefresh = () => setRefreshSignal((n) => n + 1);

  return (
    <AppLayout onSyncCompleted={bumpRefresh}>
      <Suspense
        fallback={
          <Card>
            <Skeleton active paragraph={{ rows: 8 }} />
          </Card>
        }
      >
        <Routes>
          <Route path="/" element={<DashboardPage refreshSignal={refreshSignal} />} />
          <Route path="/dispatch" element={<ChatDispatchPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/team" element={<TeamPage refreshSignal={refreshSignal} />} />
          <Route path="/fanpages" element={<FanpagesPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/facebook" element={<FacebookCenterPage />} />
          <Route path="/tasks" element={<TasksPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/content" element={<ContentPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/media" element={<MediaPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/calendar" element={<CalendarPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
          <Route path="/analytics" element={<AnalyticsPage refreshSignal={refreshSignal} />} />
          <Route path="/service" element={<ServicePage />} />
          <Route path="/settings" element={<SettingsPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        </Routes>
      </Suspense>
    </AppLayout>
  );
};

export default App;
