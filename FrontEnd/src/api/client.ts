import type {
  ActivityEvent,
  AnalyticsData,
  CalendarData,
  ChatDispatchMessage,
  ContentCategoryItem,
  ContentExampleItem,
  ContentFeedbackItem,
  DashboardData,
  DuplicateIssue,
  ExecutionJob,
  FanpageConfig,
  MarketingTask,
  MediaItem,
  MetaConnectionStatus,
  PostRecord,
  PosterTemplateCatalog,
  PublicationDryRunResult,
  PublicationMode,
  ProviderHealth,
  ReviewChecklist,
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
  getTeam: () => request<{ staff: StaffMember[]; timeline: ActivityEvent[] }>('/api/team'),
  getTopics: () => request<{ topics: TopicItem[] }>('/api/topics'),
  getContentCategories: () => request<{ categories: ContentCategoryItem[] }>('/api/content-categories'),
  createContentCategory: (payload: Pick<ContentCategoryItem, 'code' | 'label' | 'description'>) =>
    request<{ category: ContentCategoryItem }>('/api/content-categories', { method: 'POST', body: JSON.stringify(payload) }),
  updateContentCategory: (code: string, payload: Pick<ContentCategoryItem, 'label' | 'description' | 'status'>) =>
    request<{ category: ContentCategoryItem }>(`/api/content-categories/${encodeURIComponent(code)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteContentCategory: (code: string) =>
    request<{ ok: boolean }>(`/api/content-categories/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  getPosterTemplates: () => request<PosterTemplateCatalog>('/api/poster-templates'),
  renderPoster: async (payload: {
    template_code: string;
    size_code: string;
    title: string;
    body?: string;
    kicker?: string;
    cta?: string;
    hotline?: string;
    footer?: string;
    primary_color?: string;
    secondary_color?: string;
    background_color?: string;
  }) => {
    const response = await fetch('/api/poster-templates/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Không tạo được poster (HTTP ${response.status})`);
    }
    return response.blob();
  },
  renderPosterPng: async (payload: {
    template_code: string;
    size_code: string;
    title: string;
    body?: string;
    kicker?: string;
    cta?: string;
    hotline?: string;
    footer?: string;
    primary_color?: string;
    secondary_color?: string;
    background_color?: string;
  }) => {
    const response = await fetch('/api/poster-templates/render-png', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || `Không render được PNG (HTTP ${response.status})`);
    }
    return response.blob();
  },
  savePosterPng: (payload: {
    template_code: string;
    size_code: string;
    title: string;
    body?: string;
    kicker?: string;
    cta?: string;
    hotline?: string;
    footer?: string;
    primary_color?: string;
    secondary_color?: string;
    background_color?: string;
    post_uid?: string;
  }) => request<{ media: MediaItem; post: PostRecord | null }>('/api/poster-templates/save-png', {
    method: 'POST',
    body: JSON.stringify(payload)
  }),
  getProviders: () => request<{ providers: ProviderHealth[] }>('/api/providers'),
  getJobs: () => request<{ jobs: ExecutionJob[]; active_job_id: string | null }>('/api/jobs'),
  confirmJob: (id: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  scheduleJob: (id: string, scheduledFor: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/schedule`, {
    method: 'POST', body: JSON.stringify({ scheduled_for: scheduledFor })
  }),
  cancelJob: (id: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  pauseJob: (id: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/pause`, { method: 'POST' }),
  resumeJob: (id: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/resume`, { method: 'POST' }),
  retryJob: (id: string) => request<{ job: ExecutionJob }>(`/api/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' }),
  getChatHistory: () => request<{ messages: ChatDispatchMessage[] }>('/api/chat-dispatch/history'),
  submitChatDispatch: (payload: {
    request_text: string;
    page_ids: string[];
    topics: string[];
    content_category_codes?: string[];
    post_count: number;
    date_from?: string;
    date_to?: string;
    formats?: string[];
    visual_requirement?: string;
    video_requirement?: string;
    writing_style?: string;
    attachments?: Array<{ id: string; title: string }>;
    provider_id?: string;
    confirm_immediately?: boolean;
  }) =>
    request<{ message_record: ChatDispatchMessage; task: MarketingTask; job: ExecutionJob }>('/api/chat-dispatch', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  createBatchCampaign: (payload: {
    title: string;
    page_ids: string[];
    posts_per_day: number;
    days: number;
    date_from: string;
    content_mix: { news: number; evergreen: number; promo: number };
    visual_requirement?: string;
    video_requirement?: string;
    provider_id?: string;
    max_posts_per_batch?: number;
    content_category_codes?: string[];
  }) =>
    request<{
      total_planned_posts: number;
      batch_size_cap: number;
      batches_created: number;
      tasks: MarketingTask[];
      jobs: ExecutionJob[];
    }>('/api/campaigns/batch-plan', { method: 'POST', body: JSON.stringify(payload) }),
  getFanpages: (params?: { q?: string; topic?: string; status?: string; group?: string; incomplete?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.topic) sp.set('topic', params.topic);
    if (params?.status) sp.set('status', params.status);
    if (params?.group) sp.set('group', params.group);
    if (params?.incomplete) sp.set('incomplete', 'true');
    const qs = sp.toString();
    return request<{ fanpages: FanpageConfig[]; groups: string[]; reserved_ids: string[]; template: FanpageConfig | null }>(
      `/api/fanpages${qs ? `?${qs}` : ''}`
    );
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
  importFanpages: (payload: { format: 'csv' | 'json'; content: string }) =>
    request<{
      imported_count: number;
      rejected_count: number;
      imported: FanpageConfig[];
      rejected: Array<{ row: number; id?: string; errors: string[] }>;
    }>('/api/fanpages/import', { method: 'POST', body: JSON.stringify(payload) }),
  batchUpdateFanpages: (page_ids: string[], patch: Record<string, unknown>) =>
    request<{ updated_count: number }>('/api/fanpages/batch-update', {
      method: 'PATCH',
      body: JSON.stringify({ page_ids, patch })
    }),
  getFanpageExportUrl: (format: 'json' | 'csv') => `/api/fanpages/export?format=${format}`,
  getFanpageTemplateUrl: (format: 'json' | 'csv') => `/api/fanpages/import-template?format=${format}`,
  getTasks: () => request<{ tasks: MarketingTask[] }>('/api/tasks'),
  createTask: (payload: {
    title: string;
    page_ids: string[];
    goal: string;
    topics: string[];
    content_category_codes?: string[];
    post_count: number;
    date_from: string;
    date_to: string;
    formats: string[];
    visual_requirement?: string;
    video_requirement?: string;
    writing_style?: string;
    extra_notes?: string;
    provider_id?: string;
  }) => request<{ task: MarketingTask; job: ExecutionJob }>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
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
  checkDuplicates: (allowCrossPost = false) =>
    request<{ issues_count: number; issues: DuplicateIssue[] }>('/api/posts/check-duplicates', {
      method: 'POST',
      body: JSON.stringify({ allow_cross_post: allowCrossPost })
    }),
  updatePost: (uid: string, payload: { edited_caption?: string; override_asset_id?: string | null; edit_reason?: string }) =>
    request<{ post: PostRecord; validation: { ok: boolean; errors: string[] } }>(
      `/api/posts/${encodeURIComponent(uid)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    ),
  updateReviewChecklist: (uid: string, payload: Partial<ReviewChecklist>) =>
    request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/review-checklist`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  submitPostFeedback: (
    uid: string,
    payload: {
      rating: 'good' | 'needs_improvement' | 'not_suitable' | 'favorite_sample';
      feedback_note?: string;
      edit_reason?: string;
      save_as_example?: boolean;
    }
  ) =>
    request<{ feedback: ContentFeedbackItem; examples_count: number }>(`/api/posts/${encodeURIComponent(uid)}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getContentMemory: (params?: { page_id?: string; rating?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page_id) sp.set('page_id', params.page_id);
    if (params?.rating) sp.set('rating', params.rating);
    const qs = sp.toString();
    return request<{ feedback: ContentFeedbackItem[]; examples: ContentExampleItem[] }>(
      `/api/content-memory${qs ? `?${qs}` : ''}`
    );
  },
  deleteContentExample: (id: string) =>
    request<{ ok: boolean }>(`/api/content-memory/examples/${encodeURIComponent(id)}`, { method: 'DELETE' }),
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
  getCalendar: (params?: { page_id?: string; v2_status?: string; publication_status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.page_id) sp.set('page_id', params.page_id);
    if (params?.v2_status) sp.set('v2_status', params.v2_status);
    if (params?.publication_status) sp.set('publication_status', params.publication_status);
    const qs = sp.toString();
    return request<CalendarData>(`/api/calendar${qs ? `?${qs}` : ''}`);
  },
  schedulePostsBatch: (uids: string[], startsAt: string, intervalMinutes = 60) => request<{ posts: PostRecord[]; scheduled_count: number }>('/api/calendar/schedule-batch', {
    method: 'PATCH',
    body: JSON.stringify({ uids, starts_at: startsAt, interval_minutes: intervalMinutes })
  }),
  getAnalytics: () => request<AnalyticsData>('/api/analytics'),
  getPublicationStatus: () => request<PublicationMode>('/api/publication/status'),
  getLivePublishingStatus: () => request<{ publishing_enabled: boolean; scheduler_enabled: boolean; meta_status: string; api_requests_allowed: boolean }>('/api/publication/live-status'),
  publishNow: (uid: string) => request<{ post: PostRecord }>(`/api/posts/${encodeURIComponent(uid)}/publish-now`, {
    method: 'POST',
    body: JSON.stringify({ confirm: true })
  }),
  dryRunPublication: (uids?: string[]) => request<PublicationDryRunResult>('/api/publication/dry-run', {
    method: 'POST',
    body: JSON.stringify(uids ? { uids } : {})
  }),
  getSettings: () => request<SettingsData>('/api/settings'),
  getMetaStatus: () => request<MetaConnectionStatus>('/api/meta/status'),
  saveMetaConfig: (payload: { app_id?: string; redirect_uri?: string; app_secret?: string; clear_app_secret?: boolean }) =>
    request<MetaConnectionStatus['configuration']>('/api/meta/config', { method: 'PUT', body: JSON.stringify(payload) }),
  startMetaOAuth: (forFanpages = false) => request<{ authorization_url: string }>('/api/meta/oauth/start' + (forFanpages ? '?for=fanpages' : '')),
  openMetaLoginFromFanpages: () => request<{ opened: true }>('/api/meta/oauth/open', {
    method: 'POST', body: JSON.stringify({ for: 'fanpages' })
  }),
  addMetaPageToken: (page_access_token: string) => request<MetaConnectionStatus>('/api/meta/test-token', {
    method: 'POST', body: JSON.stringify({ page_access_token, confirm: true })
  }),
  importMetaPages: (page_ids: string[]) => request<{ imported_count: number; imported: FanpageConfig[] }>('/api/meta/pages/import', {
    method: 'POST', body: JSON.stringify({ page_ids, confirmed: true })
  }),
  verifyMeta: (account_id?: string) => request<MetaConnectionStatus>('/api/meta/verify', {
    method: 'POST', body: JSON.stringify(account_id ? { account_id } : {})
  }),
  linkMetaPage: (pageId: string, localProfileId: string) => request<MetaConnectionStatus>(`/api/meta/pages/${encodeURIComponent(pageId)}/link`, {
    method: 'POST',
    body: JSON.stringify({ local_profile_id: localProfileId })
  }),
  syncMetaPage: (pageId: string, account_id?: string) => request<{ page: Record<string, unknown>; synced: boolean; note: string }>(`/api/meta/pages/${encodeURIComponent(pageId)}/sync`, {
    method: 'POST', body: JSON.stringify(account_id ? { account_id } : {})
  }),
  pauseMetaPage: (pageId: string, paused: boolean) => request<MetaConnectionStatus>(`/api/meta/pages/${encodeURIComponent(pageId)}/pause`, {
    method: 'POST', body: JSON.stringify({ paused })
  }),
  disconnectMeta: (account_id?: string) => request<{ connected: boolean; remote_revoked: boolean; revoke_error: string | null }>('/api/meta/disconnect', {
    method: 'POST', body: JSON.stringify(account_id ? { account_id } : {})
  }),
  createFacebookComposerPosts: (payload: {
    request_id: string;
    page_ids: string[];
    caption: string;
    captions_by_page?: Record<string, string>;
    asset_ids?: string[];
    link_url?: string;
    action: 'draft' | 'publish_now' | 'schedule';
    scheduled_at?: string;
    confirm?: boolean;
  }) => request<{
    request_id: string;
    action: 'draft' | 'publish_now' | 'schedule';
    live_publishing_enabled: boolean;
    scheduler_enabled: boolean;
    idempotent_replay?: boolean;
    results: Array<{ page_id: string; uid?: string; status: string; error?: string; post?: PostRecord }>;
  }>('/api/facebook/composer', { method: 'POST', body: JSON.stringify(payload) })
};
