import React, { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { TeamPage } from './pages/TeamPage';
import { FanpagesPage } from './pages/FanpagesPage';
import { TasksPage } from './pages/TasksPage';
import { ContentPage } from './pages/ContentPage';
import { MediaPage } from './pages/MediaPage';
import { CalendarPage } from './pages/CalendarPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  const [refreshSignal, setRefreshSignal] = useState(0);
  const bumpRefresh = () => setRefreshSignal((n) => n + 1);

  return (
    <AppLayout onSyncCompleted={bumpRefresh}>
      <Routes>
        <Route path="/" element={<DashboardPage refreshSignal={refreshSignal} />} />
        <Route path="/team" element={<TeamPage refreshSignal={refreshSignal} />} />
        <Route path="/fanpages" element={<FanpagesPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        <Route path="/tasks" element={<TasksPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        <Route path="/content" element={<ContentPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        <Route path="/media" element={<MediaPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        <Route path="/calendar" element={<CalendarPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
        <Route path="/analytics" element={<AnalyticsPage refreshSignal={refreshSignal} />} />
        <Route path="/settings" element={<SettingsPage refreshSignal={refreshSignal} onDataChanged={bumpRefresh} />} />
      </Routes>
    </AppLayout>
  );
};

export default App;
