export interface TopicItem {
  code: string;
  label: string;
  description?: string;
}

export interface ContentCategoryItem {
  code: string;
  label: string;
  description?: string;
  status: 'active' | 'inactive';
}

export interface PublicationMode {
  mode: 'dry_run';
  live_publish_enabled: false;
  facebook_connected: false;
  background_scheduler_enabled: false;
  network_requests_allowed: false;
}

export interface PublicationDryRunItem {
  uid: string;
  post_id: string;
  page_id: string;
  scheduled_at: string;
  content_eligible: boolean;
  outcome: 'would_publish_if_live_enabled' | 'blocked';
  reasons: string[];
}

export interface PublicationDryRunResult extends PublicationMode {
  checked_at: string;
  due_count: number;
  future_count: number;
  checked_count: number;
  published_count: 0;
  network_requests: 0;
  items: PublicationDryRunItem[];
}

export interface PosterTemplateCatalog {
  sizes: Array<{ code: string; width: number; height: number; label: string }>;
  templates: Array<{ code: string; label: string; kicker: string; output: string }>;
}

export interface ActivityEvent {
  event_uid?: string;
  timestamp: string;
  run_id: string;
  task_id: string;
  staff: string;
  role: string;
  execution_mode: string;
  agent_conversation_id: string | null;
  summary: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped';
  outputs: string[];
  error: string | null;
}

export interface StaffMember {
  id: string;
  skillDir: string;
  name: string;
  roleTitle: string;
  shortRole: string;
  avatarColor: string;
  initials: string;
  skill_name: string;
  skill_description: string;
  skill_path: string;
  mission: string;
  permissions: string;
  inputs: string;
  outputs_spec: string;
  tools: string;
  completion_criteria: string;
  handoff: string;
  error_handling: string;
  status_info: {
    code: 'no_tasks' | 'pending' | 'running_in_log' | 'completed' | 'failed' | 'skipped' | 'unknown';
    label: string;
  };
  latest_task: ActivityEvent | null;
  started_at?: string | null;
  ended_at?: string | null;
  latest_error?: string | null;
  execution_mode_label?: string;
  has_independent_subagent_proof?: boolean;
  latest_job_id?: string | null;
  completed_count: number;
  failed_count: number;
  skipped_count: number;
  total_events: number;
  created_files: string[];
  history: ActivityEvent[];
}

export interface VerifiedContact {
  type: string;
  value: string;
  label: string;
  verified: boolean;
}

export interface OfferItem {
  name: string;
  type: 'product' | 'service';
  price?: string;
  promotion?: string;
  verified?: boolean;
}

export interface FanpageCompleteness {
  score_percent: number;
  verified_count: number;
  total_checks: number;
  missing_fields: string[];
}

export interface FanpageConfig {
  schema_version?: string;
  id: string;
  name: string;
  group?: string;
  name_verified: boolean;
  status: 'active' | 'sample' | 'inactive' | 'template';
  facebook_url: string | null;
  facebook_page_id?: string | null;
  facebook_avatar_url?: string | null;
  timezone: string;
  topics: Array<{ code: string; label: string }>;
  audience: {
    verified: boolean;
    summary: string | null;
    segments: string[];
    notes?: string;
  };
  tone: {
    language: string;
    voice: string;
    post_length?: string;
    headline_style?: string;
    notes?: string | null;
  };
  formatting_rules: {
    forbid_markdown_bold: boolean;
    hashtags_before_footer: boolean;
    max_hashtags: number;
    default_hashtags?: string[];
    forbidden_words?: string[];
    notes?: string;
  };
  cta_rules: {
    required_for_topics: string[];
    verified_contacts: VerifiedContact[];
    cta_templates?: string[];
    guidelines: string;
  };
  footer: {
    text: string;
    scope: string[] | string;
    position: string;
    exact_match: boolean;
  };
  brand_colors: {
    primary: string | null;
    secondary: string | null;
    accent?: string | null;
    palette?: string[];
    font_family?: string;
    design_style?: string;
    verified: boolean;
    notes?: string;
  };
  logo: {
    path: string | null;
    rights_verified: boolean;
    usage_policy?: string;
  };
  approved_sources: {
    verified: boolean;
    domains: string[];
    preferred_sources?: string[];
    blocked_sources?: string[];
    verification_rule?: string;
    notes?: string;
  };
  suggested_times: {
    verified: boolean;
    slots: string[];
    posts_per_day?: number;
    active_days?: string[];
    content_mix?: {
      promo: number;
      evergreen: number;
      news: number;
    };
    notes?: string;
  };
  review_rules?: {
    require_verified_sources_for_news: boolean;
    max_revision_rounds: number;
    allowed_statuses: string[];
    forbid_unverified_claims: boolean;
    require_asset_rights_check: boolean;
  };
  deduplication_rules?: {
    check_within_run: boolean;
    check_across_previous_runs: boolean;
    scope: string;
    normalize_whitespace_and_case: boolean;
  };
  prohibited_content: string[];
  service_area: {
    verified: boolean;
    areas: string[];
  };
  offers: {
    verified: boolean;
    validity_period?: string | null;
    items: OfferItem[];
  };
  notes?: string;
  post_count?: number;
  examples_count?: number;
  completeness?: FanpageCompleteness;
}

export interface SourceRecord {
  id: string;
  title: string;
  url: string;
  publisher: string;
  published_at: string;
  accessed_at: string;
  verified: boolean;
  summary?: string;
}

export interface MediaItem {
  id: string;
  source_origin: 'v1_output' | 'v2_upload';
  run_id: string | null;
  task_id: string | null;
  page_id: string | null;
  post_uid: string | null;
  category: 'ai_image' | 'poster' | 'banner' | 'logo' | 'product' | 'video_script' | 'video';
  format_type: string;
  title: string;
  storage_root: 'output' | 'uploads';
  relative_path: string;
  size_bytes: number;
  dimensions: { width: number; height: number } | null;
  is_rendered_video: boolean;
  is_script_only: boolean;
  rights_status: 'verified' | 'unverified' | 'needs_check';
  source_attribution: string;
  generation_method?: string | null;
  created_at: string;
}

export type V2PostStatus =
  | 'draft'
  | 'ready_for_review'
  | 'revision_requested'
  | 'approved'
  | 'rejected'
  | 'blocked';

export interface DuplicateIssue {
  uid: string;
  other_uid: string;
  type: 'exact_same_page' | 'exact_cross_page' | 'near_duplicate' | 'same_topic_same_day';
  similarity: number;
  message: string;
}

export interface ReviewChecklist {
  category: 'football_news' | 'promo' | 'evergreen';
  conflict_detected: boolean;
  verified_content_matches_source: boolean;
  notes: string;
  items: Record<string, boolean | 'pass' | 'fail' | 'not_checked' | 'not_applicable'>;
  item_reasons?: Record<string, string>;
}

export interface PostRecord {
  uid: string;
  post_id: string;
  run_id: string;
  task_id: string | null;
  page_id: string;
  page_name: string;
  topic: string;
  topic_label: string;
  content_type: 'news' | 'evergreen' | 'promo';
  content_category_code?: string | null;
  v1_status: 'draft' | 'ready_for_review' | 'blocked';
  v2_status: V2PostStatus;
  blocked_reason: string | null;
  original_proposed_at: string;
  scheduled_at: string | null;
  original_caption: string;
  edited_caption: string | null;
  effective_caption: string;
  source_ids: string[];
  sources: SourceRecord[];
  v1_visual: {
    kind: 'none' | 'brief' | 'asset';
    description: string;
    asset_path: string | null;
  };
  override_asset_id: string | null;
  override_asset_ids?: string[];
  override_asset_path: string | null;
  effective_asset_path: string | null;
  effective_media: MediaItem | null;
  effective_media_items?: MediaItem[];
  v1_video_script_path: string | null;
  video_script_media: MediaItem | null;
  approved_at: string | null;
  publication?: {
    status: 'not_scheduled' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'cancelled' | 'unknown_outcome' | 'overdue' | string;
    facebook_post_id?: string;
    permalink_url?: string | null;
    published_at?: string;
    error_code?: string;
    error?: string;
    attempts?: number;
    source?: string;
  };
  requires_rereview: boolean;
  revision_note: string | null;
  rejection_reason: string | null;
  version?: number;
  review_checklist?: ReviewChecklist;
  duplicate_issues?: DuplicateIssue[];
  synced_at: string;
  history: Array<{ at: string; action: string; status: string; note: string }>;
}

export type JobStatus =
  | 'pending'
  | 'queued'
  | 'scheduled'
  | 'running'
  | 'paused'
  | 'pause_requested'
  | 'waiting_for_user'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'rate_limited';

export interface ExecutionLog {
  id: string;
  timestamp: string;
  job_id: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface ExecutionJob {
  job_id: string;
  task_id: string;
  run_id: string;
  title: string;
  page_ids: string[];
  goal: string;
  topics: string[];
  post_count: number;
  date_from: string;
  date_to: string;
  formats: string[];
  provider_id: string;
  status: JobStatus;
  created_at: string;
  confirmed_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
  error_code: string | null;
  scheduled_for?: string | null;
  scheduler_claimed_at?: string | null;
  pause_requested?: boolean;
  revision_request?: string | null;
  agent_steps?: Array<{
    step_id: string;
    agent_id: string;
    staff: string;
    role: string;
    status: 'running' | 'completed' | 'failed' | 'skipped';
    execution_mode: string;
    started_at: string | null;
    finished_at: string | null;
    input_files: string[];
    output_files: string[];
    summary: string | null;
    error_code: string | null;
  }>;
  brief_markdown?: string;
  prompt_text?: string;
  logs?: ExecutionLog[];
}

export interface ProviderHealth {
  provider_id: string;
  name: string;
  mode: string;
  installed: boolean;
  authenticated: boolean;
  ready: boolean;
  requires_paid_api: boolean;
  version?: string | null;
  auth_status?: string;
  status_label?: string;
  guidance?: string;
  notes?: string;
  supported_features?: string[];
}

export interface ChatDispatchMessage {
  id: string;
  timestamp: string;
  sender: 'user';
  request_text: string;
  task_id: string;
  job_id: string;
  run_id: string;
  provider_id: string;
  page_ids: string[];
  post_count: number;
  status: JobStatus;
  prompt_text: string;
}

export interface ContentFeedbackItem {
  id: string;
  post_uid: string;
  post_id: string;
  page_id: string;
  topic: string;
  rating: 'good' | 'needs_improvement' | 'not_suitable' | 'favorite_sample';
  original_caption: string;
  edited_caption: string | null;
  effective_caption: string;
  edit_reason: string;
  feedback_note: string;
  version: number;
  created_at: string;
}

export interface ContentExampleItem {
  id: string;
  post_uid: string;
  page_id: string;
  topic: string;
  rating: string;
  caption: string;
  note: string;
  created_at: string;
}

export interface MarketingTask {
  task_id: string;
  run_id: string;
  linked_run_id: string | null;
  title: string;
  page_ids: string[];
  goal: string;
  topics: string[];
  content_category_codes?: string[];
  post_count: number;
  date_from: string;
  date_to: string;
  formats: string[];
  visual_requirement: string;
  video_requirement: string;
  writing_style: string;
  extra_notes: string;
  provider_id?: string;
  latest_job_id?: string;
  latest_job_status?: JobStatus;
  job?: ExecutionJob | null;
  status: 'created' | 'prompt_copied' | 'completed';
  created_at: string;
  prompt_copied_at: string | null;
  completed_at: string | null;
  validated_post_count: number;
  brief_markdown: string;
  prompt_text: string;
  linked_run: {
    run_id: string;
    synced_at: string;
    post_count: number;
    report_md: string | null;
    review_md: string | null;
    brief_md: string | null;
    research_md: string | null;
    calendar_md: string | null;
  } | null;
}

export interface SyncReport {
  synced_at: string;
  fanpages_count: number;
  scanned_runs: number;
  imported_runs: string[];
  rejected_runs: Array<{ run_id: string; errors: string[] }>;
  posts_added: number;
  posts_updated: number;
  posts_unchanged: number;
  approvals_invalidated: number;
  media_added: number;
  media_updated: number;
  activity_events_synced: number;
  tasks_completed: string[];
}

export interface DashboardData {
  fanpages_total: number;
  fanpages_active: number;
  staff_total: number;
  tasks_total: number;
  tasks_completed: number;
  v2_tasks_total: number;
  v2_tasks_completed: number;
  jobs_queued?: number;
  jobs_running?: number;
  jobs_waiting_for_user?: number;
  v1_task_events_total: number;
  v1_task_events_completed: number;
  posts_total: number;
  posts_pending_review: number;
  posts_approved: number;
  posts_blocked: number;
  posts_draft: number;
  posts_revision_requested: number;
  posts_rejected: number;
  publication_statuses?: Array<{ status: string; count: number }>;
  media_images_count: number;
  video_scripts_count: number;
  uploaded_videos_count: number;
  content_examples_count?: number;
  upcoming_posts: PostRecord[];
  recent_activities: ActivityEvent[];
  last_sync: SyncReport | null;
}

export interface CalendarConflict {
  page_id: string;
  post_a: string;
  post_b: string;
  reason: string;
}

export interface CalendarData {
  timezone: string;
  auto_publish_enabled: boolean;
  scheduled: PostRecord[];
  unscheduled: PostRecord[];
  conflicts: CalendarConflict[];
  publication_statuses?: Array<{ status: string; count: number }>;
  overdue?: PostRecord[];
}

export interface AnalyticsData {
  by_status: Array<{ status: string; count: number }>;
  by_topic: Array<{ code: string; label: string; count: number }>;
  by_fanpage: Array<{
    id: string;
    name: string;
    status: string;
    total_posts: number;
    approved_posts: number;
    ready_posts: number;
    blocked_posts: number;
  }>;
  by_staff: Array<{
    id: string;
    name: string;
    roleTitle: string;
    completed_count: number;
    failed_count: number;
    skipped_count: number;
  }>;
}

export interface SettingsData {
  workspace_root: string;
  data_dir: string;
  repository_driver: string;
  host: string;
  timezone: string;
  facebook_integration: {
    connected: boolean;
    auto_publish: boolean;
    scheduler_enabled?: boolean;
    status?: string;
    configured?: boolean;
    configuration?: {
      configured: boolean;
      app_id_configured: boolean;
      app_secret_configured: boolean;
      redirect_uri_configured: boolean;
      token_encryption_configured: boolean;
      graph_api_version: string;
      required_permissions: string[];
      import_permissions: string[];
      reason: string | null;
    };
    missing_permissions?: string[];
    pages?: MetaPageConnection[];
    note: string;
  };
  ai_api_mode: string;
  providers?: ProviderHealth[];
  sync_logs: SyncReport[];
}

export interface MetaPageConnection {
  facebook_url: string | null;
  facebook_avatar_url: string | null;
  page_id: string;
  name: string;
  category: string | null;
  tasks: string[];
  status: string;
  account_ids?: string[];
  paused_for_publishing?: boolean;
  linked_profile_id: string | null;
}

export interface MetaAccountConnection {
  account_id: string;
  connection_type: 'facebook_login' | 'page_token_test' | string;
  user: { id: string; name: string };
  status: string;
  granted_permissions: string[];
  missing_permissions: string[];
  connected_at: string | null;
  last_verified_at: string | null;
  user_token_expires_at: string | null;
  page_count: number;
  can_import: boolean;
}

export interface MetaConnectionStatus {
  can_import: boolean;
  status: string;
  configured: boolean;
  configuration: NonNullable<SettingsData['facebook_integration']['configuration']>;
  user: { id: string; name: string } | null;
  accounts?: MetaAccountConnection[];
  granted_permissions: string[];
  missing_permissions: string[];
  connected_at: string | null;
  last_verified_at: string | null;
  pages: MetaPageConnection[];
}
