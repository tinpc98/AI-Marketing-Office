import type {
  AnalyticsData,
  CalendarData,
  DashboardData,
  FanpageConfig,
  MarketingTask,
  MediaItem,
  PostRecord,
  SettingsData,
  StaffMember,
  SyncReport,
  TopicItem
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const res = await fetch(url, {
    ...options,
    headers: isFormData
      ? options?.headers
      : {
          'Content-Type': 'application/json',
          ...(options?.headers ?? {})
        }
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(data.error || `Yêu cầu thất bại (HTTP ${res.status})`);
  }
  return data as T;
}

export const api = {
  getDashboard: () => request<DashboardData>('/api/dashboard'),
  getTeam: () => request<{ staff: StaffMember[] }>('/api/team'),
  getTopics: () => request<{ topics: TopicItem[] }>('/api/topics'),
  getFanpages: (params?: { q?: string; topic?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.topic) sp.set('topic', params.topic);
    if (params?.status) sp.set('status', params.status);
    const qs = sp.toString();
    return request<{ fanpages: FanpageConfig[]; template: FanpageConfig | null }>(`/api/fanpages${qs ? `?${qs}` : ''}`);
  },
  createFanpage: (payload: Partial<FanpageConfig>) =>
    request<{ fanpage: FanpageConfig }>('/api/fanpages', { method: 'POST', body: JSON.stringify(payload) }),
  updateFanpage: (id: string, payload: Partial<FanpageConfig>) =>
    request<{ fanpage: FanpageConfig }>(`/api/fanpages/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  cloneFanpage: (id: string, payload: { id: string; name: string }) =>
    request<{ fanpage: FanpageConfig }>(`/api/fanpages/${encodeURIComponent(id)}/clone`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  setFanpageStatus: (id: string, status: 'active' | 'sample' | 'inactive') =>
    request<{ fanpage: FanpageConfig }>(`/api/fanpages/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),
  getTasks: () => request<{ tasks: MarketingTask[] }>('/api/tasks'),
  createTask: (payload: {
    title: string;
    page_ids: string[];
    goal: string;
    topics: string[];
    post_count: number;
    date_from: string;
    date_to: string;
    formats: string[];
    visual_requirement?: string;
    video_requirement?: string;
    writing_style?: string;
    extra_notes?: string;
  }) => request<{ task: MarketingTask }>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  markTaskPromptCopied: (id: string) =>
    request<{ task: MarketingTask }>(`/api/tasks/${encodeURIComponent(id)}/prompt-copied`, { method: 'POST' }),
  syncV1: () => request<{ report: SyncReport }>('/api/sync/v1', { method: 'POST' }),
  getSyncRuns: () => request<{ runs: Array<Record<string, unknown>>; sync_logs: SyncReport[] }>('/api/sync/runs'),
  getPosts: (params?: { page_id?: string; v2_status?: string; topic?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page_id) sp.set('page_id', params.page_id);
    if (params?.v2_status) sp.set('v2_status', params.v2_status);
    if (params?.topic) sp.set('topic', params.topic);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<{ posts: PostRecord[] }>(`/api/posts${qs ? `?${qs}` : ''}`);
  },
  updatePost: (uid: string, payload: { edited_caption?: string; override_asset_id?: string | null }) =>
    request<{ post: PostRecord; validation: { ok: boolean; errors: string[] } }>(
      `/api/posts/${encodeURIComponent(uid)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  reschedulePost: (uid: string, scheduled_at: string | null) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduled_at })
    }),
  requestRevision: (uid: string, note: string) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/request-revision`, {
      method: 'POST',
      body: JSON.stringify({ note })
    }),
  markPostReviewed: (uid: string) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/mark-reviewed`, { method: 'POST' }),
  approvePost: (uid: string) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/approve`, { method: 'POST' }),
  rejectPost: (uid: string, reason: string) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    }),
  batchApprovePosts: (uids: string[]) =>
    request<{ approved: string[]; skipped: Array<{ uid: string; post_id?: string; reason: string }> }>(
      '/api/posts/batch-approve',
      { method: 'POST', body: JSON.stringify({ uids }) }
    ),
  getMedia: (params?: { page_id?: string; category?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page_id) sp.set('page_id', params.page_id);
    if (params?.category) sp.set('category', params.category);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<{ media: MediaItem[] }>(`/api/media${qs ? `?${qs}` : ''}`);
  },
  uploadMedia: (formData: FormData) =>
    request<{ media: MediaItem }>('/api/media/upload', { method: 'POST', body: formData }),
  updateMedia: (id: string, payload: { rights_status?: string; source_attribution?: string; title?: string; page_id?: string | null }) =>
    request<{ media: MediaItem }>(`/api/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  getMediaFileUrl: (id: string, download = false) =>
    `/api/media/${encodeURIComponent(id)}/file${download ? '?download=1' : ''}`,
  getCalendar: (params?: { page_id?: string; v2_status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page_id) sp.set('page_id', params.page_id);
    if (params?.v2_status) sp.set('v2_status', params.v2_status);
    const qs = sp.toString();
    return request<CalendarData>(`/api/calendar${qs ? `?${qs}` : ''}`);
  },
  getAnalytics: () => request<AnalyticsData>('/api/analytics'),
  getSettings: () => request<SettingsData>('/api/settings')
};
