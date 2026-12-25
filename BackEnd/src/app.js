import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isValidVietnamDateTime } from '../../scripts/check.mjs';
import { JsonMarketingRepository } from './repositories/JsonMarketingRepository.js';
import {
  readTopics,
  readFanpageTemplate,
  readAllFanpageFiles
} from './services/v1Reader.js';
import {
  validateAndNormalizeFanpage,
  computeFanpageCompleteness,
  duplicateFacebook,
  fanpageView,
  parseFanpagesCsv,
  fanpagesToCsv
} from './services/fanpageValidator.js';
import {
  syncV1ToRepository,
  nowVietnamIso,
  computeEffectiveContentHash
} from './services/v1SyncService.js';
import {
  resolveSafeFile,
  sanitizeUploadFilename,
  ALLOWED_MEDIA_EXTENSIONS
} from './services/pathSecurity.js';
import { validateSingleEffectivePost } from './services/postRulesHelper.js';
import { createAIExecutionService } from './services/aiExecutionService.js';
import { analyzePostDuplicates } from './services/dedupService.js';
import { getReviewChecklistIssues } from './services/reviewChecklist.js';
import { validateCampaign, validateMarketingTask } from './services/taskValidation.js';
import {
  readContentCategories,
  validateContentCategory,
  writeContentCategories
} from './services/contentCategoryCatalog.js';
import { dryRunPublication, getPublicationMode } from './publishing/publicationService.js';
import { listPosterTemplates, renderPosterSvg } from './design/posterTemplateEngine.js';
import { renderSvgToPngBuffer } from './design/posterPngRenderer.js';
import { importManagedPages, localFanpages } from './services/fanpageImport.js';
import { MetaGraphClient } from './meta/MetaGraphClient.js';
import { TokenVault } from './meta/TokenVault.js';
import { ConnectionRepository } from './meta/ConnectionRepository.js';
import { FacebookPageService } from './meta/FacebookPageService.js';
import { MetaOAuthService, isValidMetaRedirectUri } from './meta/MetaOAuthService.js';
import { MetaConnectionService } from './meta/MetaConnectionService.js';
import { FacebookInsightsService } from './meta/FacebookInsightsService.js';
import { FacebookPublishingService } from './meta/FacebookPublishingService.js';
import { LivePublishingService } from './publishing/LivePublishingService.js';
import { SchedulerWorker } from './scheduler/SchedulerWorker.js';
import { AIJobScheduler } from './scheduler/AIJobScheduler.js';

function readPngDimensions(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(24);
    const bytesRead = fs.readSync(fd, buf, 0, 24, 0);
    fs.closeSync(fd);
    if (bytesRead < 24 || buf.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  } catch {
    return null;
  }
}

function validateUploadedMediaFile(filePath, ext) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size <= 0) return 'Tệp tải lên rỗng hoặc không phải tệp thường.';
  const header = Buffer.alloc(32);
  const fd = fs.openSync(filePath, 'r');
  let bytesRead;
  try {
    bytesRead = fs.readSync(fd, header, 0, header.length, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (ext === '.png' && (bytesRead < 24 || header.toString('hex', 0, 8) !== '89504e470d0a1a0a' || !readPngDimensions(filePath))) {
    return 'Nội dung tệp không phải PNG hợp lệ.';
  }
  if (['.jpg', '.jpeg'].includes(ext) && (bytesRead < 3 || header[0] !== 0xff || header[1] !== 0xd8 || header[2] !== 0xff)) {
    return 'Nội dung tệp không phải JPEG hợp lệ.';
  }
  if (ext === '.webp' && (bytesRead < 12 || header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WEBP')) {
    return 'Nội dung tệp không phải WebP hợp lệ.';
  }
  if (ext === '.mp4' && (bytesRead < 12 || header.toString('ascii', 4, 8) !== 'ftyp')) {
    return 'Nội dung tệp không phải MP4 hợp lệ.';
  }
  if (ext === '.webm' && (bytesRead < 4 || header.toString('hex', 0, 4) !== '1a45dfa3')) {
    return 'Nội dung tệp không phải WebM hợp lệ.';
  }
  if (ext === '.svg') {
    const svg = fs.readFileSync(filePath, 'utf8');
    if (!/^\uFEFF?\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(svg)) return 'Nội dung tệp không phải SVG hợp lệ.';
    if (/<script\b|<foreignObject\b|\son[a-z]+\s*=|(?:href|src)\s*=\s*["']\s*(?:javascript:|data:|https?:|\/\/)/i.test(svg)) {
      return 'SVG chứa script hoặc tài nguyên ngoài; tệp bị từ chối.';
    }
  }
  if (ext === '.md') {
    const sample = fs.readFileSync(filePath).subarray(0, Math.min(stat.size, 4096));
    if (sample.includes(0)) return 'Tệp Markdown chứa byte nhị phân không hợp lệ.';
  }
  return null;
}

function defaultReviewChecklist(post) {
  if (post.review_checklist) return post.review_checklist;
  if (post.content_type === 'news') {
    return {
      category: post.topic === 'football' ? 'football_news' : 'news',
      conflict_detected: false,
      verified_content_matches_source: false,
      notes: '',
      items: {
        team_names: false,
        player_names: false,
        tournament: false,
        season: false,
        match_datetime: false,
        score: false,
        standings: false,
        source_urls: (post.sources?.length ?? 0) > 0,
        verified_at: (post.sources ?? []).every((s) => Boolean(s.accessed_at))
      }
    };
  }
  if (post.content_type === 'promo' || post.topic === 'fpt-internet') {
    return {
      category: 'promo',
      conflict_detected: false,
      verified_content_matches_source: false,
      notes: '',
      items: {
        valid_price_promo: false,
        verified_hotline: false,
        service_area: false,
        service_commitments: false,
        asset_rights: false
      }
    };
  }
  return {
    category: 'evergreen',
    conflict_detected: false,
    verified_content_matches_source: true,
    notes: '',
    items: {
      brand_tone: true,
      formatting_and_footer: true,
      asset_rights: false
    }
  };
}

function enrichPost(post, mediaList, duplicateIssues = []) {
  const effectiveCaption =
    post.edited_caption !== null && post.edited_caption !== undefined
      ? post.edited_caption
      : post.original_caption;
  let effectiveMedia = null;
  const effectiveMediaItems = Array.isArray(post.override_asset_ids) && post.override_asset_ids.length
    ? post.override_asset_ids.map((id) => mediaList.find((media) => media.id === id)).filter(Boolean)
    : post.override_asset_id ? [mediaList.find((media) => media.id === post.override_asset_id)].filter(Boolean) : [];
  if (effectiveMediaItems.length) {
    effectiveMedia = effectiveMediaItems[0];
  } else if (post.override_asset_id) {
    effectiveMedia = mediaList.find((m) => m.id === post.override_asset_id) ?? null;
  } else if (post.v1_visual?.asset_path) {
    effectiveMedia =
      mediaList.find((m) => m.run_id === post.run_id && m.relative_path === `${post.run_id}/${post.v1_visual.asset_path}`) ??
      null;
  }
  const scriptMedia = post.v1_video_script_path
    ? mediaList.find((m) => m.run_id === post.run_id && m.relative_path === `${post.run_id}/${post.v1_video_script_path}`) ??
      null
    : null;

  return {
    ...post,
    effective_caption: effectiveCaption,
    effective_asset_path: post.override_asset_path ?? post.v1_visual?.asset_path ?? null,
    effective_media: effectiveMedia,
    effective_media_items: effectiveMediaItems,
    video_script_media: scriptMedia,
    review_checklist: defaultReviewChecklist(post),
    duplicate_issues: duplicateIssues.filter((iss) => iss.uid === post.uid)
  };
}

export async function createApp({
  workspaceRoot,
  dataDir,
  autoSyncOnStartup = false,
  customProviders,
  posterPngRenderer = renderSvgToPngBuffer,
  metaConfig,
  metaCredentialVault,
  saveMetaConfig,
  metaGraphClient,
  desktopOrigin = '',
  metaTokenVault,
  publishingEnabled = process.env.PUBLISHING_ENABLED === 'true',
  schedulerEnabled = process.env.SCHEDULER_ENABLED === 'true',
  allowedHosts = process.env.APP_ALLOWED_HOSTS,
  allowedOrigins = process.env.APP_ALLOWED_ORIGINS
} = {}) {
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedDataDir = path.resolve(dataDir ?? path.join(resolvedRoot, 'data'));
  const repository = new JsonMarketingRepository(resolvedDataDir);
  await repository.init();

  const connectionRepository = new ConnectionRepository(resolvedDataDir);
  await connectionRepository.init();
  const graphVersion = metaConfig?.graphVersion ?? process.env.META_GRAPH_API_VERSION ?? 'v27.0';
  const graphClient = metaGraphClient ?? new MetaGraphClient({ version: graphVersion });
  const tokenVault = metaTokenVault ?? new TokenVault();
  const pageService = new FacebookPageService({ graphClient });
  const appSecret = metaCredentialVault?.hasSecret?.()
    ? metaCredentialVault.read()
    : metaConfig?.appSecret ?? process.env.META_APP_SECRET ?? '';
  const oauthService = new MetaOAuthService({
    graphClient,
    repository: connectionRepository,
    pageService,
    tokenVault,
    config: { ...metaConfig, appSecret }
  });
  const connectionService = new MetaConnectionService({ repository: connectionRepository, tokenVault, graphClient, pageService, oauthService });
  const insightsService = new FacebookInsightsService({ graphClient });
  const facebookPublishingService = new FacebookPublishingService({ graphClient });
  const livePublishingService = new LivePublishingService({
    repository,
    workspaceRoot: resolvedRoot,
    dataDir: resolvedDataDir,
    connectionService,
    pageService,
    facebookPublishingService,
    enabled: publishingEnabled
  });
  const schedulerWorker = new SchedulerWorker({
    repository,
    publishingService: livePublishingService,
    enabled: schedulerEnabled,
    onEvent: (event) => console.log(JSON.stringify({ service: 'facebook_scheduler', ...event }))
  });

  if (autoSyncOnStartup) {
    const current = await repository.getState();
    if (current.runs.length === 0) {
      await syncV1ToRepository({ workspaceRoot: resolvedRoot, repository });
    }
  }

  const aiExec = await createAIExecutionService({
    workspaceRoot: resolvedRoot,
    dataDir: resolvedDataDir,
    repository,
    customProviders
  });
  const aiJobScheduler = new AIJobScheduler({ repository, queue: aiExec.queue });
  aiJobScheduler.start();
  await schedulerWorker.start();

  const app = express();
  app.disable('x-powered-by');
  const parseList = (value) => (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map((entry) => String(entry).trim())
    .filter(Boolean);
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  const configuredHosts = new Set(parseList(allowedHosts).map((value) => {
    try { return new URL(`http://${value}`).hostname.toLowerCase(); } catch { return ''; }
  }).filter(Boolean));
  const configuredOrigins = new Set(parseList(allowedOrigins).map((value) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol)
        && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash
        ? url.origin
        : '';
    } catch { return ''; }
  }).filter(Boolean));
  const isAllowedOrigin = (origin) => {
    if (!origin) return true;
    try {
      const originUrl = new URL(origin);
      return (originUrl.protocol === 'http:' && localHosts.has(originUrl.hostname)) || configuredOrigins.has(originUrl.origin);
    } catch { return false; }
  };
  app.use((req, res, next) => {
    const host = String(req.headers.host ?? '').toLowerCase();
    let hostname = '';
    try {
      hostname = new URL(`http://${host}`).hostname;
    } catch {
      return res.status(400).json({ error: 'Host header không hợp lệ.' });
    }
    if (!localHosts.has(hostname) && !configuredHosts.has(hostname)) {
      return res.status(403).json({ error: 'Backend chỉ nhận yêu cầu qua localhost.' });
    }

    const origin = req.headers.origin;
    if (origin) {
      let originUrl;
      try {
        originUrl = new URL(origin);
      } catch {
        return res.status(403).json({ error: 'Origin không hợp lệ.' });
      }
      if (!((originUrl.protocol === 'http:' && localHosts.has(originUrl.hostname)) || configuredOrigins.has(originUrl.origin))) {
        return res.status(403).json({ error: 'Origin ngoài ứng dụng cục bộ bị từ chối.' });
      }
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    next();
  });
  app.use(
    cors({
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin))
    })
  );
  app.use(express.json({ limit: '6mb' }));

  const uploadStorage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(repository.uploadsDir, { recursive: true });
      cb(null, repository.uploadsDir);
    },
    filename: (_req, file, cb) => {
      cb(null, sanitizeUploadFilename(file.originalname));
    }
  });

  const upload = multer({
    storage: uploadStorage,
    limits: { fileSize: 25 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!ALLOWED_MEDIA_EXTENSIONS.has(ext) || ext === '.html') {
        return cb(new Error(`Định dạng tệp "${ext}" không được phép tải lên.`));
      }
      return cb(null, true);
    }
  });

  const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const taskValidationContext = () => ({
    fanpages: readAllFanpageFiles(resolvedRoot).map((file) => file.data),
    topics: readTopics(resolvedRoot),
    contentCategories: readContentCategories(resolvedRoot),
    providers: new Set(aiExec.providers.keys())
  });
  const defaultProviderId = async () => {
    const codex = aiExec.providers.get('codex_cli');
    try {
      if (codex && (await codex.checkHealth()).ready) return 'codex_cli';
    } catch { /* Keep the manual prompt route available if Codex health cannot be checked. */ }
    return 'manual_antigravity';
  };

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const providers = await aiExec.getProvidersHealth();
      const metaStatus = await connectionService.getStatus();
      res.json({
        ok: true,
        mode: 'local-v3',
        facebook_connected: metaStatus.status === 'connected',
        ai_api_enabled: false,
        providers_ready: providers.filter((p) => p.ready).map((p) => p.provider_id),
        recovered_interrupted_jobs: aiExec.recoveredCount
      });
    })
  );

  app.get(
    '/api/dashboard',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const fanpages = readAllFanpageFiles(resolvedRoot).map((f) => f.data);
      const staff = aiExec.registry.getStaffRoster(state);
      const posts = state.posts ?? [];
      const media = state.media ?? [];
      const tasks = state.tasks ?? [];
      const jobs = state.jobs ?? [];
      const events = state.activity_events ?? [];

      const uniqueRunTasks = new Map();
      for (const ev of events) {
        uniqueRunTasks.set(`${ev.run_id}::${ev.task_id}`, ev);
      }
      const runTaskSnapshots = [...uniqueRunTasks.values()];
      const v1Completed = runTaskSnapshots.filter((e) => e.status === 'completed').length;
      const v2Completed = tasks.filter((t) => t.status === 'completed').length;

      const upcomingPosts = posts
        .filter((p) => p.scheduled_at && p.v2_status !== 'rejected' && p.v2_status !== 'blocked')
        .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
        .slice(0, 6)
        .map((p) => enrichPost(p, media));

      const recentActivities = [...events].reverse().slice(0, 10);
      const publicationStatuses = ['not_scheduled', 'scheduled', 'publishing', 'published', 'failed', 'cancelled', 'unknown_outcome', 'overdue'].map((status) => ({
        status,
        count: posts.filter((post) => (post.publication?.status ?? (post.scheduled_at ? 'scheduled' : 'not_scheduled')) === status).length
      }));

      res.json({
        fanpages_total: fanpages.length,
        fanpages_active: fanpages.filter((f) => f.status !== 'inactive').length,
        staff_total: staff.length,
        tasks_total: tasks.length + runTaskSnapshots.length,
        tasks_completed: v2Completed + v1Completed,
        v2_tasks_total: tasks.length,
        v2_tasks_completed: v2Completed,
        jobs_queued: jobs.filter((j) => j.status === 'queued').length,
        jobs_running: jobs.filter((j) => j.status === 'running').length,
        jobs_waiting_for_user: jobs.filter((j) => j.status === 'waiting_for_user').length,
        v1_task_events_total: runTaskSnapshots.length,
        v1_task_events_completed: v1Completed,
        posts_total: posts.length,
        posts_pending_review: posts.filter((p) => p.v2_status === 'ready_for_review').length,
        posts_approved: posts.filter((p) => p.v2_status === 'approved').length,
        posts_blocked: posts.filter((p) => p.v2_status === 'blocked').length,
        posts_draft: posts.filter((p) => p.v2_status === 'draft').length,
        posts_revision_requested: posts.filter((p) => p.v2_status === 'revision_requested').length,
        posts_rejected: posts.filter((p) => p.v2_status === 'rejected').length,
        publication_statuses: publicationStatuses,
        media_images_count: media.filter((m) => ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(m.format_type)).length,
        video_scripts_count: media.filter((m) => m.category === 'video_script').length,
        uploaded_videos_count: media.filter((m) => m.category === 'video' && m.is_rendered_video).length,
        content_examples_count: (state.content_examples ?? []).length,
        upcoming_posts: upcomingPosts,
        recent_activities: recentActivities,
        last_sync: state.sync_logs?.[0] ?? null
      });
    })
  );

  app.get(
    '/api/team',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      res.json({
        staff: aiExec.registry.getStaffRoster(state),
        timeline: [...(state.activity_events ?? [])].reverse().slice(0, 50)
      });
    })
  );

  app.get('/api/topics', (_req, res) => {
    res.json({ topics: readTopics(resolvedRoot) });
  });

  app.get('/api/content-categories', (_req, res) => {
    res.json({ categories: readContentCategories(resolvedRoot) });
  });

  app.post('/api/content-categories', (req, res) => {
    const categories = readContentCategories(resolvedRoot);
    const input = req.body ?? {};
    const errors = validateContentCategory(input, { existing: categories });
    if (errors.length) return res.status(400).json({ error: errors.join('; '), errors });
    const category = {
      code: String(input.code).trim(),
      label: String(input.label).trim(),
      description: String(input.description ?? '').trim(),
      status: input.status ?? 'active'
    };
    writeContentCategories(resolvedRoot, [...categories, category]);
    return res.status(201).json({ category });
  });

  app.put('/api/content-categories/:code', (req, res) => {
    const categories = readContentCategories(resolvedRoot);
    const current = categories.find((item) => item.code === req.params.code);
    if (!current) return res.status(404).json({ error: 'Không tìm thấy danh mục nội dung.' });
    const input = { ...req.body, code: current.code };
    const errors = validateContentCategory(input, { existing: categories, currentCode: current.code });
    if (errors.length) return res.status(400).json({ error: errors.join('; '), errors });
    const category = {
      ...current,
      label: String(input.label).trim(),
      description: String(input.description ?? '').trim(),
      status: input.status ?? current.status ?? 'active'
    };
    writeContentCategories(resolvedRoot, categories.map((item) => item.code === current.code ? category : item));
    return res.json({ category });
  });

  app.delete('/api/content-categories/:code', asyncHandler(async (req, res) => {
    const categories = readContentCategories(resolvedRoot);
    const category = categories.find((item) => item.code === req.params.code);
    if (!category) return res.status(404).json({ error: 'Không tìm thấy danh mục nội dung.' });
    const state = await repository.getState();
    const taskInUse = (state.tasks ?? []).some((task) => (task.content_category_codes ?? []).includes(category.code));
    const postInUse = (state.posts ?? []).some((post) => post.content_category_code === category.code);
    if (taskInUse || postInUse) return res.status(409).json({ error: 'Danh mục đã được dùng trong task hoặc bài viết; hãy chuyển sang inactive.' });
    writeContentCategories(resolvedRoot, categories.filter((item) => item.code !== category.code));
    return res.json({ ok: true });
  }));

  app.get('/api/poster-templates', (_req, res) => {
    res.json(listPosterTemplates());
  });

  app.post('/api/poster-templates/render', (req, res) => {
    try {
      const result = renderPosterSvg(req.body ?? {});
      res.setHeader('Content-Type', result.mime_type);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox; frame-ancestors 'none'");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(result.svg);
    } catch (error) {
      return res.status(error.statusCode ?? 400).json({ error: error.message || 'Không tạo được poster.' });
    }
  });

  app.post('/api/poster-templates/render-png', async (req, res) => {
    try {
      const result = renderPosterSvg(req.body ?? {});
      const png = await posterPngRenderer(result.svg);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename.replace(/\.svg$/i, '.png')}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.send(png);
    } catch (error) {
      return res.status(error.statusCode ?? 500).json({ error: error.message || 'Không render được poster PNG.' });
    }
  });

  app.post('/api/poster-templates/save-png', asyncHandler(async (req, res) => {
    const postUid = typeof req.body?.post_uid === 'string' && req.body.post_uid.trim()
      ? req.body.post_uid.trim()
      : null;
    const initialState = await repository.getState();
    if (postUid && !initialState.posts.some((post) => post.uid === postUid)) {
      return res.status(404).json({ error: 'Không tìm thấy bài viết cần gắn poster.' });
    }
    const result = renderPosterSvg(req.body ?? {});
    const png = await posterPngRenderer(result.svg);
    const bytes = Buffer.isBuffer(png) ? png : Buffer.from(png ?? []);
    if (bytes.length < 24 || bytes.length > 10 * 1024 * 1024 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a') {
      return res.status(415).json({ error: 'Renderer không trả PNG hợp lệ trong giới hạn 10 MB.' });
    }
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height || width > 12000 || height > 12000) {
      return res.status(415).json({ error: 'Kích thước poster PNG không hợp lệ.' });
    }
    const fileName = `poster-${crypto.randomUUID()}.png`;
    const filePath = path.resolve(repository.uploadsDir, fileName);
    const tempPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, bytes, { flag: 'wx', mode: 0o600 });
    try { fs.renameSync(tempPath, filePath); } catch (error) { fs.rmSync(tempPath, { force: true }); throw error; }
    try { fs.chmodSync(filePath, 0o600); } catch { /* Windows ACLs follow the account and filesystem. */ }

    const media = {
      id: `poster::${fileName}`,
      source_origin: 'v2_upload',
      run_id: null,
      task_id: null,
      page_id: null,
      post_uid: postUid,
      category: 'poster',
      format_type: 'png',
      title: String(req.body?.title ?? 'Poster tạo bằng Template Studio').trim().slice(0, 200) || 'Poster tạo bằng Template Studio',
      storage_root: 'uploads',
      relative_path: fileName,
      size_bytes: bytes.length,
      dimensions: { width, height },
      is_rendered_video: false,
      is_script_only: false,
      rights_status: 'needs_check',
      source_attribution: 'Tạo cục bộ từ Poster Template Studio; người dùng cần xác nhận nội dung và quyền sử dụng trước khi duyệt.',
      created_at: nowVietnamIso()
    };
    let updatedPost = null;
    try {
      await repository.updateState((state) => {
        state.media.unshift(media);
        if (!postUid) return;
        const index = state.posts.findIndex((post) => post.uid === postUid);
        if (index < 0) throw Object.assign(new Error('Bài viết đã bị xóa trước khi lưu poster.'), { statusCode: 409 });
        const previous = state.posts[index];
        const post = { ...previous, override_asset_id: media.id, override_asset_ids: [media.id], override_asset_path: media.relative_path, version: (previous.version ?? 1) + 1 };
        const contentHash = computeEffectiveContentHash(post, {
          workspaceRoot: resolvedRoot,
          dataDir: resolvedDataDir,
          mediaList: state.media
        });
        if (post.v2_status === 'approved' && post.approved_hash !== contentHash) {
          post.v2_status = 'revision_requested';
          post.approved_at = null;
          post.approved_hash = null;
          post.requires_rereview = true;
          if (post.publication?.status === 'scheduled') {
            post.publication = { ...post.publication, status: 'cancelled', cancelled_at: nowVietnamIso(), cancellation_reason: 'Poster thay đổi sau khi phê duyệt.' };
          }
        }
        post.history = [...(post.history ?? []), {
          at: nowVietnamIso(),
          action: post.v2_status === 'revision_requested' ? 'approval_invalidated' : 'poster_saved',
          status: post.v2_status,
          note: post.v2_status === 'revision_requested'
            ? 'Poster mới đã được gắn; hiệu lực phê duyệt cũ bị hủy và cần kiểm duyệt lại.'
            : 'Poster PNG đã được lưu vào Kho Media và gắn vào bài viết.'
        }];
        state.posts[index] = post;
        updatedPost = post;
      });
    } catch (error) {
      fs.rmSync(filePath, { force: true });
      throw error;
    }
    return res.status(201).json({ media, post: updatedPost ? enrichPost(updatedPost, await repository.getMedia()) : null });
  }));

  // --- AI Execution Engine & Job Queue APIs ---
  app.get(
    '/api/providers',
    asyncHandler(async (_req, res) => {
      const providers = await aiExec.getProvidersHealth();
      res.json({ providers });
    })
  );

  app.get(
    '/api/providers/codex/account-status',
    asyncHandler(async (_req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      if (!codex || typeof codex.getAccountStatus !== 'function') {
        return res.status(404).json({ error: 'Codex app-server không khả dụng.' });
      }
      const status = await codex.getAccountStatus();
      return res.json(status);
    })
  );

  app.get(
    '/api/providers/codex/login',
    asyncHandler(async (_req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      if (!codex || typeof codex.getLoginState !== 'function') {
        return res.status(404).json({ error: 'Codex App Server không khả dụng.' });
      }
      return res.json({ login: codex.getLoginState() });
    })
  );

  app.post(
    '/api/providers/codex/login',
    asyncHandler(async (_req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      if (!codex || typeof codex.startChatGPTLogin !== 'function') {
        return res.status(404).json({ error: 'Codex App Server không khả dụng.' });
      }
      try {
        const login = await codex.startChatGPTLogin();
        return res.json({ login });
      } catch (error) {
        if (error.message === 'CODEX_NOT_INSTALLED') return res.status(503).json({ error: 'Chưa tìm thấy Codex CLI.' });
        if (error.message === 'CHATGPT_LOGIN_URL_INVALID') return res.status(502).json({ error: 'Codex không trả URL đăng nhập ChatGPT hợp lệ.' });
        return res.status(503).json({ error: 'Không thể bắt đầu đăng nhập ChatGPT qua Codex App Server.' });
      }
    })
  );

  app.post(
    '/api/providers/codex/login/cancel',
    asyncHandler(async (req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      const loginId = typeof req.body?.login_id === 'string' ? req.body.login_id : '';
      if (!codex || typeof codex.cancelChatGPTLogin !== 'function') {
        return res.status(404).json({ error: 'Codex App Server không khả dụng.' });
      }
      if (!loginId) return res.status(400).json({ error: 'Thiếu mã đăng nhập đang chờ.' });
      try {
        return res.json({ login: await codex.cancelChatGPTLogin(loginId) });
      } catch {
        return res.status(409).json({ error: 'Không còn phiên đăng nhập ChatGPT đang chờ để hủy.' });
      }
    })
  );

  app.post(
    '/api/providers/codex/logout',
    asyncHandler(async (_req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      if (!codex || typeof codex.logoutChatGPT !== 'function') {
        return res.status(404).json({ error: 'Codex App Server không khả dụng.' });
      }
      try {
        return res.json(await codex.logoutChatGPT());
      } catch {
        return res.status(503).json({ error: 'Codex App Server chưa đăng xuất được tài khoản.' });
      }
    })
  );

  app.put(
    '/api/providers/codex/default-model',
    asyncHandler(async (req, res) => {
      const codex = aiExec.providers.get('codex_cli');
      if (!codex || typeof codex.setDefaultModel !== 'function') {
        return res.status(404).json({ error: 'Codex Provider không khả dụng.' });
      }
      try {
        return res.json(await codex.setDefaultModel(req.body?.model));
      } catch (error) {
        if (error.message === 'MODEL_NOT_AVAILABLE') return res.status(400).json({ error: 'Model không có trong catalog khả dụng của tài khoản hiện tại.' });
        return res.status(400).json({ error: 'Không thể lưu model mặc định.' });
      }
    })
  );

  app.get(
    '/api/jobs',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const logs = state.execution_logs ?? [];
      const jobs = (state.jobs ?? []).map((j) => ({
        ...j,
        logs: logs.filter((l) => l.job_id === j.job_id).slice(-50)
      }));
      res.json({ jobs, active_job_id: aiExec.queue.activeJobId });
    })
  );

  app.post(
    '/api/jobs',
    asyncHandler(async (req, res) => {
      const {
        title,
        page_ids,
        goal,
        topics,
        topics_by_page,
        content_category_codes,
        post_count,
        date_from,
        date_to,
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes,
        attachments,
        provider_id
      } = req.body ?? {};

      if (!title || !String(title).trim()) return res.status(400).json({ error: 'Tên nhiệm vụ là bắt buộc' });
      if (!goal || !String(goal).trim()) return res.status(400).json({ error: 'Mục tiêu Marketing là bắt buộc' });
      const defaultDate = nowVietnamIso().slice(0, 10);
      const taskInput = {
        title: String(title).trim(),
        page_ids,
        goal: String(goal).trim(),
        topics: topics_by_page ? undefined : Array.isArray(topics) && topics.length > 0 ? topics : ['football'],
        topics_by_page,
        content_category_codes,
        post_count: post_count === undefined ? 3 : post_count,
        date_from: date_from || defaultDate,
        date_to: date_to || date_from || defaultDate,
        formats,
        provider_id: provider_id || await defaultProviderId()
      };
      const errors = validateMarketingTask(taskInput, taskValidationContext());
      if (errors.length > 0) return res.status(400).json({ error: errors.join('; '), errors });

      const result = await aiExec.orchestrator.createSingleOrChatTask({
        ...taskInput,
        page_ids,
        post_count: Number(taskInput.post_count),
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes,
        attachments,
        provider_id: taskInput.provider_id
      });
      return res.status(201).json(result);
    })
  );

  app.post(
    '/api/jobs/:id/confirm',
    asyncHandler(async (req, res) => {
      const job = await aiExec.queue.confirmAndEnqueue(req.params.id);
      res.json({ job });
    })
  );

  app.post('/api/jobs/:id/schedule', asyncHandler(async (req, res) => {
    const job = await aiExec.queue.schedule(req.params.id, req.body?.scheduled_for);
    res.json({ job });
  }));

  app.get('/api/ai-scheduler/status', asyncHandler(async (_req, res) => {
    const state = await repository.getState();
    res.json({ ...aiJobScheduler.getStatus(), scheduled_jobs: (state.jobs ?? []).filter((job) => job.status === 'scheduled').length });
  }));

  app.post(
    '/api/jobs/:id/cancel',
    asyncHandler(async (req, res) => {
      const job = await aiExec.queue.cancel(req.params.id);
      res.json({ job });
    })
  );

  app.post('/api/jobs/:id/pause', asyncHandler(async (req, res) => {
    const job = await aiExec.queue.pause(req.params.id);
    res.json({ job });
  }));

  app.post('/api/jobs/:id/resume', asyncHandler(async (req, res) => {
    const job = await aiExec.queue.resume(req.params.id);
    res.json({ job });
  }));

  app.post(
    '/api/jobs/:id/retry',
    asyncHandler(async (req, res) => {
      const job = await aiExec.queue.confirmAndEnqueue(req.params.id);
      res.json({ job });
    })
  );

  app.get('/api/execution/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const onEvent = (ev) => {
      res.write(`event: ${ev.type}\n`);
      res.write(`data: ${JSON.stringify(ev.payload)}\n\n`);
    };
    aiExec.logService.on('event', onEvent);

    const ping = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(ping);
      aiExec.logService.off('event', onEvent);
    });
  });

  // --- Chat Assignment Interface (No fake AI assistant replies!) ---
  app.get(
    '/api/chat-dispatch/history',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      res.json({ messages: state.chat_messages ?? [] });
    })
  );

  app.post(
    '/api/chat-dispatch',
    asyncHandler(async (req, res) => {
      const {
        request_text,
        page_ids,
        topics,
        topics_by_page,
        content_category_codes,
        post_count,
        date_from,
        date_to,
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        attachments,
        provider_id,
        confirm_immediately
      } = req.body ?? {};

      if (!request_text || !String(request_text).trim()) {
        return res.status(400).json({ error: 'Vui lòng nhập yêu cầu giao việc bằng tiếng Việt' });
      }
      if (!Array.isArray(page_ids) || page_ids.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 Fanpage thực hiện' });
      }

      const cleanText = String(request_text).trim();
      const defaultDate = nowVietnamIso().slice(0, 10);
      const taskInput = {
        title: cleanText.slice(0, 80),
        page_ids,
        goal: cleanText,
        topics: topics_by_page ? undefined : Array.isArray(topics) && topics.length > 0 ? topics : ['football'],
        topics_by_page,
        content_category_codes,
        post_count: post_count === undefined ? 3 : post_count,
        date_from: date_from || defaultDate,
        date_to: date_to || date_from || defaultDate,
        formats,
        provider_id: provider_id || await defaultProviderId()
      };
      const errors = validateMarketingTask(taskInput, taskValidationContext());
      if (errors.length > 0) return res.status(400).json({ error: errors.join('; '), errors });

      const { task, job } = await aiExec.orchestrator.createSingleOrChatTask({
        ...taskInput,
        post_count: Number(taskInput.post_count),
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes: cleanText,
        attachments: Array.isArray(attachments) ? attachments : [],
        provider_id: taskInput.provider_id
      });

      let finalJob = job;
      if (confirm_immediately === true) {
        finalJob = await aiExec.queue.confirmAndEnqueue(job.job_id);
      }

      const state = await repository.getState();
      const chatEntry = {
        id: `msg-${Date.now()}`,
        timestamp: nowVietnamIso(),
        sender: 'user',
        request_text: cleanText,
        task_id: task.task_id,
        job_id: finalJob.job_id,
        run_id: task.run_id,
        provider_id: finalJob.provider_id,
        page_ids: task.page_ids,
        post_count: task.post_count,
        status: finalJob.status,
        prompt_text: task.prompt_text
      };
      state.chat_messages = [chatEntry, ...(state.chat_messages ?? [])];
      await repository.saveState(state);

      return res.status(201).json({ message_record: chatEntry, task, job: finalJob });
    })
  );

  // --- Batch Campaign Planner ---
  app.post(
    '/api/campaigns/batch-plan',
    asyncHandler(async (req, res) => {
      const {
        title,
        page_ids,
        posts_per_day,
        days,
        date_from,
        content_mix,
        content_category_codes,
        visual_requirement,
        video_requirement,
        provider_id,
        max_posts_per_batch
      } = req.body ?? {};

      const taskContext = taskValidationContext();
      const selectedProviderId = provider_id || await defaultProviderId();
      const campaignInput = {
        title,
        page_ids,
        posts_per_day,
        days,
        date_from: date_from || nowVietnamIso().slice(0, 10),
        content_mix,
        content_category_codes,
        provider_id: selectedProviderId,
        max_posts_per_batch
      };
      const errors = validateCampaign(campaignInput, taskContext);
      if (errors.length > 0) return res.status(400).json({ error: errors.join('; '), errors });

      const topicsByPage = Object.fromEntries(taskContext.fanpages.map((page) => [
        page.id,
        (page.topics ?? []).map((topic) => (typeof topic === 'string' ? topic : topic.code))
      ]));

      const plan = await aiExec.orchestrator.createBatchCampaignPlan({
        title: String(title).trim(),
        page_ids,
        posts_per_day: Number(posts_per_day),
        days: Number(days),
        date_from: campaignInput.date_from,
        content_mix,
        content_category_codes,
        visual_requirement,
        video_requirement,
        provider_id: selectedProviderId,
        max_posts_per_batch: max_posts_per_batch ?? 3,
        topics_by_page: topicsByPage
      });

      return res.status(201).json(plan);
    })
  );

  // --- Fanpage Management (static subroutes BEFORE :id) ---
  const profiles = () => localFanpages(resolvedRoot, connectionRepository.readState());
  app.get('/api/fanpages/import-template', (req, res) => {
    const format = String(req.query?.format ?? 'csv').toLowerCase();
    if (format === 'json') {
      const tpl = readFanpageTemplate(resolvedRoot);
      res.setHeader('Content-Disposition', 'attachment; filename="fanpages-template.json"');
      return res.json([tpl]);
    }
    const sampleCsv = [
      'id,name,name_verified,group,status,facebook_url,topics,hotline,primary_color,secondary_color,forbid_markdown_bold,footer_text,footer_scope,voice',
      'fanpage-mau-01,"Fanpage Mẫu 01",false,"Bóng đá",active,"","football;fpt-internet","0342.582.999","#F37021","#FFFFFF",true,"lắp wifi FPT liên hệ hotline 0342.582.999","football","Tiếng Việt tự nhiên"'
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fanpages-template.csv"');
    return res.send(sampleCsv);
  });

  app.get('/api/fanpages/export', (req, res) => {
    const format = String(req.query?.format ?? 'json').toLowerCase();
    const pages = profiles();
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="fanpages-export.csv"');
      return res.send(fanpagesToCsv(pages));
    }
    res.setHeader('Content-Disposition', 'attachment; filename="fanpages-export.json"');
    return res.json({ fanpages: pages });
  });

  app.post(
    '/api/fanpages/import',
    asyncHandler(async (req, res) => {
      const { format = 'json', content, items } = req.body ?? {};
      const topics = readTopics(resolvedRoot);
      const validCodes = new Set(topics.map((t) => t.code));
      const topicLabelsMap = new Map(topics.map((t) => [t.code, t.label]));
      const template = readFanpageTemplate(resolvedRoot);

      let rawItems = [];
      if (format === 'csv') {
        rawItems = parseFanpagesCsv(content, topicLabelsMap);
      } else if (Array.isArray(items)) {
        rawItems = items;
      } else if (typeof content === 'string') {
        const parsed = JSON.parse(content);
        rawItems = Array.isArray(parsed) ? parsed : (parsed.fanpages ?? []);
      } else {
        return res.status(400).json({ error: 'Dữ liệu nhập phải là mảng JSON hoặc chuỗi CSV hợp lệ.' });
      }

      const existingPages = profiles();
      const existingIds = new Set(existingPages.map((p) => p.id));


      const imported = [];
      const rejected = [];

      for (const [idx, raw] of rawItems.entries()) {
        const validated = validateAndNormalizeFanpage(raw, template, validCodes, existingIds);
        if (!validated.ok) {
          rejected.push({ row: idx + 1, id: raw?.id, errors: validated.errors });
          continue;
        }
        const fp = validated.value;
        if (existingIds.has(fp.id)) {
          rejected.push({ row: idx + 1, id: fp.id, errors: [`Trùng ID "${fp.id}"`] });
          continue;
        }
        const duplicate = duplicateFacebook(fp, existingPages);
        if (duplicate) {
          rejected.push({ row: idx + 1, id: fp.id, errors: ['Trùng Page ID hoặc URL Facebook với ' + duplicate.id] });
          continue;
        }
        const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', fp.id + '.json');
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, JSON.stringify(fp, null, 2), { flag: 'wx', mode: 0o600 });
        existingIds.add(fp.id);
        existingPages.push(fp);
        imported.push(fp);
      }

      return res.json({ imported_count: imported.length, rejected_count: rejected.length, imported, rejected });
    })
  );

  app.patch('/api/fanpages/batch-update', (req, res) => {
    const { page_ids, patch } = req.body ?? {};
    if (!Array.isArray(page_ids) || page_ids.length === 0) {
      return res.status(400).json({ error: 'Chọn ít nhất 1 Fanpage để chỉnh sửa hàng loạt' });
    }
    const updated = [];
    for (const id of page_ids) {
      const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${id}.json`);
      if (!fs.existsSync(targetPath)) continue;
      const cur = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      if (patch?.group !== undefined && String(patch.group).trim()) cur.group = String(patch.group).trim();
      if (patch?.status && ['active', 'sample', 'inactive'].includes(patch.status)) cur.status = patch.status;
      if (typeof patch?.forbid_markdown_bold === 'boolean') {
        cur.formatting_rules = { ...(cur.formatting_rules ?? {}), forbid_markdown_bold: patch.forbid_markdown_bold };
      }
      if (typeof patch?.max_hashtags === 'number') {
        cur.formatting_rules = { ...(cur.formatting_rules ?? {}), max_hashtags: patch.max_hashtags };
      }
      if (typeof patch?.posts_per_day === 'number') {
        cur.suggested_times = { ...(cur.suggested_times ?? {}), posts_per_day: patch.posts_per_day };
      }
      fs.writeFileSync(targetPath, JSON.stringify(cur, null, 2), 'utf8');
      updated.push(cur);
    }
    return res.json({ updated_count: updated.length, fanpages: updated });
  });

  app.get(
    '/api/fanpages',
    asyncHandler(async (req, res) => {
      const { q = '', topic = '', status = '', group = '', incomplete = '' } = req.query;
      const state = await repository.getState();
      const postCountByPage = new Map();
      const examplesCountByPage = new Map();
      for (const p of state.posts ?? []) {
        postCountByPage.set(p.page_id, (postCountByPage.get(p.page_id) ?? 0) + 1);
      }
      for (const ex of state.content_examples ?? []) {
        examplesCountByPage.set(ex.page_id, (examplesCountByPage.get(ex.page_id) ?? 0) + 1);
      }

      const allPages = profiles().map(data => {
        const completeness = computeFanpageCompleteness(data);
        return {
          ...data,
          group: data.group || 'Chung',
          post_count: postCountByPage.get(data.id) ?? 0,
          examples_count: examplesCountByPage.get(data.id) ?? 0,
          completeness
        };
      });

      const groups = [...new Set(allPages.map((p) => p.group))];
      let pages = allPages;

      if (q && String(q).trim()) {
        const needle = String(q).trim().toLowerCase();
        pages = pages.filter(
          (p) =>
            p.id.toLowerCase().includes(needle) ||
            (p.name ?? '').toLowerCase().includes(needle) ||
            (p.group ?? '').toLowerCase().includes(needle) ||
            String(p.notes ?? '').toLowerCase().includes(needle)
        );
      }
      if (topic && String(topic).trim()) {
        const t = String(topic).trim();
        pages = pages.filter((p) => (p.topics ?? []).some((item) => (typeof item === 'string' ? item : item.code) === t));
      }
      if (status && String(status).trim()) {
        pages = pages.filter((p) => p.status === String(status).trim());
      }
      if (group && String(group).trim()) {
        pages = pages.filter((p) => p.group === String(group).trim());
      }
      if (incomplete === 'true') {
        pages = pages.filter((p) => p.completeness.score_percent < 100);
      }

      res.json({ fanpages: pages, groups, reserved_ids: allPages.map(p => p.id), template: readFanpageTemplate(resolvedRoot) });
    })
  );

  app.get('/api/fanpages/:id', (req, res) => {
    const filePath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${req.params.id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: `Không tìm thấy Fanpage "${req.params.id}"` });
    }
    const fp = fanpageView(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    return res.json({ fanpage: { ...fp, completeness: computeFanpageCompleteness(fp) } });
  });

  app.post('/api/fanpages', (req, res) => {
    const topics = readTopics(resolvedRoot);
    const validCodes = new Set(topics.map((t) => t.code));
    const template = readFanpageTemplate(resolvedRoot);
    const all = profiles();
    const result = validateAndNormalizeFanpage(req.body, template, validCodes, new Set(all.map(p => p.id)));
    if (!result.ok) {
      return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });
    }
    const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${result.value.id}.json`);
    if (fs.existsSync(targetPath)) {
      return res.status(409).json({ error: `Fanpage với ID "${result.value.id}" đã tồn tại.` });
    }
    const duplicate = duplicateFacebook(result.value, all);
    if (duplicate) return res.status(409).json({ error: 'Page ID hoặc URL Facebook đã có trong hồ sơ ' + duplicate.id + '.' });
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(result.value, null, 2), { flag: 'wx', mode: 0o600 });
    return res.status(201).json({ fanpage: { ...result.value, completeness: computeFanpageCompleteness(result.value) } });
  });

  app.put('/api/fanpages/:id', (req, res) => {
    const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${req.params.id}.json`);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: `Không tìm thấy Fanpage "${req.params.id}"` });
    }
    const topics = readTopics(resolvedRoot);
    const validCodes = new Set(topics.map((t) => t.code));
    const current = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    const result = validateAndNormalizeFanpage({ ...req.body, id: req.params.id }, current, validCodes);
    if (!result.ok) {
      return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });
    }
    const meta = connectionRepository.readState();
    const linkedId = meta.pages.find(page => page.linked_profile_id === req.params.id)?.page_id
      ?? Object.entries(meta.profile_links ?? {}).find(([, profile]) => profile === req.params.id)?.[0];
    if (linkedId && result.value.facebook_page_id && result.value.facebook_page_id !== linkedId) {
      return res.status(409).json({ error: 'Page ID khác với Facebook đã liên kết.' });
    }
    if (linkedId) result.value.facebook_page_id = linkedId;
    const duplicate = duplicateFacebook(result.value, profiles().filter(page => page.id !== req.params.id));
    if (duplicate) return res.status(409).json({ error: 'Page ID hoặc URL Facebook đã có trong hồ sơ ' + duplicate.id + '.' });
    fs.writeFileSync(targetPath, JSON.stringify(result.value, null, 2), 'utf8');
    return res.json({ fanpage: { ...result.value, completeness: computeFanpageCompleteness(result.value) } });
  });

  app.post('/api/fanpages/:id/clone', (req, res) => {
    const srcPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${req.params.id}.json`);
    if (!fs.existsSync(srcPath)) {
      return res.status(404).json({ error: `Không tìm thấy Fanpage gốc "${req.params.id}"` });
    }
    const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    const newId = String(req.body?.id ?? `${req.params.id}-copy`).trim().toLowerCase();
    const newName = String(req.body?.name ?? `${src.name} (Bản sao)`).trim();
    const topics = readTopics(resolvedRoot);
    const validCodes = new Set(topics.map((t) => t.code));

    const result = validateAndNormalizeFanpage(
      {
        ...src,
        id: newId,
        name: newName,
        name_verified: false,
        status: 'active',
        facebook_url: null,
        facebook_page_id: null,
        facebook_avatar_url: null,
        page_id: null,
        meta_page_id: null
      },
      null,
      validCodes
    );
    if (!result.ok) {
      return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });
    }
    const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${result.value.id}.json`);
    if (fs.existsSync(targetPath)) {
      return res.status(409).json({ error: `Fanpage với ID "${result.value.id}" đã tồn tại.` });
    }
    fs.writeFileSync(targetPath, JSON.stringify(result.value, null, 2), 'utf8');
    return res.status(201).json({ fanpage: result.value });
  });

  app.patch('/api/fanpages/:id/status', (req, res) => {
    const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${req.params.id}.json`);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: `Không tìm thấy Fanpage "${req.params.id}"` });
    }
    const nextStatus = req.body?.status;
    if (!['active', 'sample', 'inactive'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Trạng thái Fanpage phải là active, sample hoặc inactive' });
    }
    const current = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    current.status = nextStatus;
    fs.writeFileSync(targetPath, JSON.stringify(current, null, 2), 'utf8');
    return res.json({ fanpage: current });
  });

  // --- Legacy V2 Tasks compatibility + Job linkage ---
  app.get(
    '/api/tasks',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const runsById = new Map((state.runs ?? []).map((r) => [r.run_id, r]));
      const jobsByTaskId = new Map((state.jobs ?? []).map((j) => [j.task_id, j]));
      const tasks = (state.tasks ?? []).map((t) => {
        const linkedRun = runsById.get(t.linked_run_id ?? t.run_id) ?? null;
        const job = jobsByTaskId.get(t.task_id) ?? null;
        return {
          ...t,
          job,
          linked_run: linkedRun
            ? {
                run_id: linkedRun.run_id,
                synced_at: linkedRun.synced_at,
                post_count: linkedRun.post_count,
                report_md: linkedRun.report_md,
                review_md: linkedRun.review_md,
                brief_md: linkedRun.brief_md,
                research_md: linkedRun.research_md,
                calendar_md: linkedRun.calendar_md
              }
            : null
        };
      });
      res.json({ tasks });
    })
  );

  app.post(
    '/api/tasks',
    asyncHandler(async (req, res) => {
      const {
        title,
        page_ids,
        goal,
        topics,
        topics_by_page,
        content_category_codes,
        post_count,
        date_from,
        date_to,
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes,
        provider_id
      } = req.body ?? {};

      const defaultDate = nowVietnamIso().slice(0, 10);
      const taskInput = {
        title,
        page_ids,
        goal,
        topics,
        topics_by_page,
        content_category_codes,
        post_count,
        date_from: date_from || defaultDate,
        date_to: date_to || date_from || defaultDate,
        formats,
        provider_id: provider_id || await defaultProviderId()
      };
      const errors = validateMarketingTask(taskInput, taskValidationContext());

      if (errors.length > 0) {
        return res.status(400).json({ error: errors.join('; '), errors });
      }

      const { task, job } = await aiExec.orchestrator.createSingleOrChatTask({
        ...taskInput,
        title: String(title).trim(),
        goal: String(goal).trim(),
        post_count: Number(post_count),
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes,
        provider_id: taskInput.provider_id
      });
      return res.status(201).json({ task, job });
    })
  );

  app.post(
    '/api/tasks/:id/prompt-copied',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const tasks = [...(state.tasks ?? [])];
      const idx = tasks.findIndex((t) => t.task_id === req.params.id);
      if (idx < 0) return res.status(404).json({ error: `Không tìm thấy nhiệm vụ "${req.params.id}"` });
      const task = { ...tasks[idx] };
      if (task.status === 'created') task.status = 'prompt_copied';
      task.prompt_copied_at = nowVietnamIso();
      tasks[idx] = task;

      const jobs = [...(state.jobs ?? [])];
      const jIdx = jobs.findIndex((j) => j.task_id === task.task_id);
      if (jIdx >= 0 && jobs[jIdx].status === 'pending' && jobs[jIdx].provider_id === 'manual_antigravity') {
        jobs[jIdx] = { ...jobs[jIdx], status: 'waiting_for_user' };
      }

      await repository.saveState({ ...state, tasks, jobs });
      return res.json({ task });
    })
  );

  app.post(
    '/api/sync/v1',
    asyncHandler(async (_req, res) => {
      const report = await syncV1ToRepository({ workspaceRoot: resolvedRoot, repository });
      aiExec.logService.emitUpdate('activity_updated', report);
      res.json({ report });
    })
  );

  app.get(
    '/api/sync/runs',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      res.json({ runs: state.runs ?? [], sync_logs: state.sync_logs ?? [] });
    })
  );

  // --- Content Library, Feedback Memory, Deduplication & Audit Checklist ---
  app.post(
    '/api/posts/check-duplicates',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const fanpagesById = new Map(readAllFanpageFiles(resolvedRoot).map((f) => [f.data.id, f.data]));
      const candidatePosts = Array.isArray(req.body?.candidates) ? req.body.candidates : state.posts ?? [];
      const allowCrossPost = Boolean(req.body?.allow_cross_post);
      const issues = analyzePostDuplicates({
        candidatePosts,
        existingPosts: Array.isArray(req.body?.candidates) ? (state.posts ?? []) : [],
        fanpagesById,
        allowCrossPost
      });
      res.json({ issues_count: issues.length, issues });
    })
  );

  app.post(
    '/api/posts/batch-approve',
    asyncHandler(async (req, res) => {
      const uids = Array.isArray(req.body?.uids) ? req.body.uids : [];
      const state = await repository.getState();
      const runsById = new Map((state.runs ?? []).map((r) => [r.run_id, r]));
      const nowVn = nowVietnamIso();
      const approved = [];
      const skipped = [];

      for (const uid of uids) {
        const idx = state.posts.findIndex((p) => p.uid === uid);
        if (idx < 0) {
          skipped.push({ uid, reason: 'Không tìm thấy bài viết' });
          continue;
        }
        const post = { ...state.posts[idx] };
        if (post.v1_status === 'blocked' || post.v2_status !== 'ready_for_review') {
          skipped.push({ uid, post_id: post.post_id, reason: `Trạng thái hiện tại "${post.v2_status}" không đủ điều kiện duyệt` });
          continue;
        }
        const checklistIssues = getReviewChecklistIssues(post, state.media);
        if (checklistIssues.length > 0) {
          skipped.push({ uid, post_id: post.post_id, reason: checklistIssues.join('; ') });
          continue;
        }
        const validation = validateSingleEffectivePost({
          workspaceRoot: resolvedRoot,
          post,
          runRecord: runsById.get(post.run_id),
          dataDir: resolvedDataDir,
          mediaList: state.media
        });
        if (!validation.ok) {
          skipped.push({ uid, post_id: post.post_id, reason: validation.errors.join('; ') });
          continue;
        }
        post.v2_status = 'approved';
        post.approved_at = nowVn;
        post.approved_hash = computeEffectiveContentHash(post, {
          workspaceRoot: resolvedRoot,
          dataDir: resolvedDataDir,
          mediaList: state.media
        });
        post.requires_rereview = false;
        if (post.scheduled_at && !['published', 'publishing', 'unknown_outcome'].includes(post.publication?.status)) {
          post.publication = { ...(post.publication ?? {}), status: 'scheduled', approved_at: nowVn };
        }
        post.history = [
          ...(post.history ?? []),
          { at: nowVn, action: 'batch_approved', status: 'approved', note: 'Phê duyệt hàng loạt bài đủ điều kiện.' }
        ];
        state.posts[idx] = post;
        approved.push(uid);
      }

      if (approved.length > 0) {
        await repository.savePosts(state.posts, state._revision);
      }
      return res.json({ approved, skipped });
    })
  );

  app.get(
    '/api/posts',
    asyncHandler(async (req, res) => {
      const { page_id = '', v2_status = '', topic = '', run_id = '', q = '' } = req.query;
      const state = await repository.getState();
      const media = state.media ?? [];
      const fanpagesById = new Map(readAllFanpageFiles(resolvedRoot).map((f) => [f.data.id, f.data]));
      const allPosts = state.posts ?? [];
      const dupIssues = analyzePostDuplicates({
        candidatePosts: allPosts,
        existingPosts: [],
        fanpagesById,
        allowCrossPost: false
      });

      let posts = allPosts.map((p) => enrichPost(p, media, dupIssues));
      if (page_id) posts = posts.filter((p) => p.page_id === String(page_id));
      if (v2_status) posts = posts.filter((p) => p.v2_status === String(v2_status));
      if (topic) posts = posts.filter((p) => p.topic === String(topic));
      if (run_id) posts = posts.filter((p) => p.run_id === String(run_id));
      if (q && String(q).trim()) {
        const needle = String(q).trim().toLowerCase();
        posts = posts.filter(
          (p) =>
            p.post_id.toLowerCase().includes(needle) ||
            p.effective_caption.toLowerCase().includes(needle) ||
            (p.page_name ?? '').toLowerCase().includes(needle)
        );
      }

      res.json({ posts });
    })
  );

  app.patch(
    '/api/posts/:uid',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const post = { ...state.posts[idx] };
      const { edited_caption, override_asset_id, override_asset_path, edit_reason } = req.body ?? {};
      let contentChanged = false;

      if (edited_caption !== undefined) {
        if (typeof edited_caption !== 'string') {
          return res.status(400).json({ error: 'edited_caption phải là chuỗi văn bản' });
        }
        const nextCaption = edited_caption === post.original_caption ? null : edited_caption;
        if (nextCaption !== post.edited_caption) {
          post.edited_caption = nextCaption;
          contentChanged = true;
        }
      }

      if (override_asset_id !== undefined) {
        if (override_asset_id === null || override_asset_id === '') {
          if (post.override_asset_id !== null) {
            post.override_asset_id = null;
            post.override_asset_ids = [];
            post.override_asset_path = null;
            contentChanged = true;
          }
        } else {
          const mediaItem = state.media.find((m) => m.id === override_asset_id);
          if (!mediaItem) return res.status(404).json({ error: 'Không tìm thấy media để gắn vào bài viết' });
          if (post.override_asset_id !== mediaItem.id) {
            post.override_asset_id = mediaItem.id;
            post.override_asset_ids = [mediaItem.id];
            post.override_asset_path = mediaItem.relative_path;
            contentChanged = true;
          }
        }
      } else if (override_asset_path !== undefined && override_asset_path !== post.override_asset_path) {
        return res.status(400).json({ error: 'Chỉ được gắn media bằng override_asset_id để kiểm tra quyền và đường dẫn an toàn.' });
      }

      const nowVn = nowVietnamIso();
      post.version = (post.version ?? 1) + (contentChanged ? 1 : 0);
      const newHash = computeEffectiveContentHash(post, {
        workspaceRoot: resolvedRoot,
        dataDir: resolvedDataDir,
        mediaList: state.media
      });

      if (contentChanged && post.v2_status === 'approved' && newHash !== post.approved_hash) {
        post.v2_status = 'revision_requested';
        post.approved_at = null;
        post.approved_hash = null;
        post.requires_rereview = true;
        if (post.publication?.status === 'scheduled') {
          post.publication = { ...post.publication, status: 'cancelled', cancelled_at: nowVn, cancellation_reason: 'Nội dung hoặc media thay đổi sau khi phê duyệt.' };
        }
        post.history = [
          ...(post.history ?? []),
          {
            at: nowVn,
            action: 'approval_invalidated',
            status: 'revision_requested',
            note: edit_reason || 'Nội dung hoặc poster thay đổi sau khi duyệt; đã tự động hủy hiệu lực phê duyệt.'
          }
        ];
      } else if (contentChanged) {
        post.history = [
          ...(post.history ?? []),
          {
            at: nowVn,
            action: 'edited',
            status: post.v2_status,
            note: edit_reason || 'Người dùng chỉnh sửa nội dung hoặc poster trong V2.'
          }
        ];
      }

      const runRecord = state.runs.find((r) => r.run_id === post.run_id);
      const validation = validateSingleEffectivePost({
        workspaceRoot: resolvedRoot,
        post,
        runRecord,
        dataDir: resolvedDataDir,
        mediaList: state.media
      });

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media), validation });
    })
  );

  app.post(
    '/api/posts/:uid/review-checklist',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const post = { ...state.posts[idx] };
      const current = defaultReviewChecklist(post);
      const nextChecklist = {
        ...current,
        ...(req.body ?? {}),
        items: {
          ...current.items,
          ...(req.body?.items ?? {})
        }
      };

      const previousChecklist = JSON.stringify(post.review_checklist ?? current);
      post.review_checklist = nextChecklist;
      if (nextChecklist.conflict_detected) {
        post.v2_status = 'blocked';
        post.blocked_reason = nextChecklist.notes || 'Phát hiện nguồn tin mâu thuẫn hoặc chưa đủ căn cứ kiểm chứng.';
        post.approved_at = null;
        post.approved_hash = null;
        post.requires_rereview = true;
      } else if (post.v2_status === 'approved' && previousChecklist !== JSON.stringify(nextChecklist)) {
        post.v2_status = 'revision_requested';
        post.approved_at = null;
        post.approved_hash = null;
        post.requires_rereview = true;
      }

      post.history = [
        ...(post.history ?? []),
        {
          at: nowVietnamIso(),
          action: 'review_checklist_updated',
          status: post.v2_status,
          note: nextChecklist.conflict_detected
            ? 'Đánh dấu nguồn tin mâu thuẫn -> blocked và hủy hiệu lực duyệt.'
            : post.v2_status === 'revision_requested'
              ? 'Checklist thay đổi sau khi duyệt -> cần kiểm duyệt và phê duyệt lại.'
              : 'Cập nhật checklist đối chiếu nguồn tin / quy tắc.'
        }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  app.post(
    '/api/posts/:uid/feedback',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const post = state.posts.find((p) => p.uid === req.params.uid);
      if (!post) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const { rating, feedback_note = '', edit_reason = '', save_as_example = false } = req.body ?? {};
      const allowedRatings = ['good', 'needs_improvement', 'not_suitable', 'favorite_sample'];
      if (!allowedRatings.includes(rating)) {
        return res.status(400).json({ error: `Đánh giá phải thuộc: ${allowedRatings.join(', ')}` });
      }

      const effectiveCaption = post.edited_caption ?? post.original_caption;
      const nowVn = nowVietnamIso();
      const fbRecord = {
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        post_uid: post.uid,
        post_id: post.post_id,
        page_id: post.page_id,
        topic: post.topic,
        rating,
        original_caption: post.original_caption,
        edited_caption: post.edited_caption,
        effective_caption: effectiveCaption,
        edit_reason: String(edit_reason).trim(),
        feedback_note: String(feedback_note).trim(),
        version: post.version ?? 1,
        created_at: nowVn
      };

      const nextFeedback = [fbRecord, ...(state.content_feedback ?? [])];
      let nextExamples = [...(state.content_examples ?? [])];

      if (rating === 'favorite_sample' || (rating === 'good' && save_as_example)) {
        const already = nextExamples.findIndex((ex) => ex.post_uid === post.uid);
        const exRecord = {
          id: already >= 0 ? nextExamples[already].id : `ex-${Date.now()}`,
          post_uid: post.uid,
          page_id: post.page_id,
          topic: post.topic,
          rating,
          caption: effectiveCaption,
          note: String(feedback_note).trim(),
          created_at: nowVn
        };
        if (already >= 0) nextExamples[already] = exRecord;
        else nextExamples = [exRecord, ...nextExamples];
      }

      await repository.saveState({
        ...state,
        content_feedback: nextFeedback,
        content_examples: nextExamples
      });

      return res.status(201).json({ feedback: fbRecord, examples_count: nextExamples.length });
    })
  );

  app.get(
    '/api/content-memory',
    asyncHandler(async (req, res) => {
      const { page_id = '', rating = '' } = req.query;
      const state = await repository.getState();
      let feedback = state.content_feedback ?? [];
      let examples = state.content_examples ?? [];
      if (page_id) {
        feedback = feedback.filter((f) => f.page_id === String(page_id));
        examples = examples.filter((e) => e.page_id === String(page_id));
      }
      if (rating) {
        feedback = feedback.filter((f) => f.rating === String(rating));
        examples = examples.filter((e) => e.rating === String(rating));
      }
      res.json({ feedback, examples });
    })
  );

  app.delete(
    '/api/content-memory/examples/:id',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const nextExamples = (state.content_examples ?? []).filter((e) => e.id !== req.params.id);
      await repository.saveState({ ...state, content_examples: nextExamples });
      res.json({ ok: true });
    })
  );

  app.patch(
    '/api/posts/:uid/schedule',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const { scheduled_at } = req.body ?? {};
      if (scheduled_at !== null && !isValidVietnamDateTime(scheduled_at)) {
        return res.status(400).json({ error: 'Thời gian dự kiến phải là ngày giờ hợp lệ chuẩn múi giờ +07:00 (YYYY-MM-DDTHH:mm:ss+07:00)' });
      }

      const post = { ...state.posts[idx] };
      if (['published', 'publishing', 'unknown_outcome'].includes(post.publication?.status)) {
        return res.status(409).json({ error: 'Không thể đổi lịch khi publication đang chạy, đã đăng hoặc chưa xác định kết quả.' });
      }
      if (post.v2_status === 'approved' && post.approved_hash) {
        const currentHash = computeEffectiveContentHash(post, {
          workspaceRoot: resolvedRoot,
          dataDir: resolvedDataDir,
          mediaList: state.media
        });
        if (currentHash !== post.approved_hash) {
          post.v2_status = 'revision_requested';
          post.approved_at = null;
          post.approved_hash = null;
          post.requires_rereview = true;
          post.history = [
            ...(post.history ?? []),
            {
              at: nowVietnamIso(),
              action: 'approval_invalidated_before_reschedule',
              status: 'revision_requested',
              note: 'Snapshot caption/media không còn khớp bản đã duyệt; yêu cầu kiểm duyệt lại.'
            }
          ];
          state.posts[idx] = post;
          await repository.savePosts(state.posts, state._revision);
          return res.status(409).json({ error: 'Nội dung hoặc media đã thay đổi sau khi duyệt. Cần kiểm duyệt và duyệt lại.', post: enrichPost(post, state.media) });
        }
      }

      const previousScheduledAt = post.scheduled_at ?? null;
      const nextScheduledAt = scheduled_at ?? null;
      if (nextScheduledAt) {
        const conflict = state.posts.find((other) => other.uid !== post.uid
          && other.page_id === post.page_id
          && other.scheduled_at
          && !['cancelled', 'published'].includes(other.publication?.status)
          && Math.abs(Date.parse(other.scheduled_at) - Date.parse(nextScheduledAt)) < 60 * 60 * 1000);
        if (conflict) return res.status(409).json({ error: `Lịch xung đột với bài ${conflict.post_id ?? conflict.uid} trong cùng khung 60 phút.` });
      }
      post.scheduled_at = scheduled_at;
      if (previousScheduledAt !== nextScheduledAt) {
        post.publication = {
          ...post.publication,
          status: nextScheduledAt ? 'scheduled' : 'cancelled',
          ...(nextScheduledAt ? { scheduled_at: nextScheduledAt, scheduled_by_user_at: nowVietnamIso() } : { cancelled_at: nowVietnamIso(), cancellation_reason: 'Người dùng đã hủy lịch.' })
        };
      }
      post.history = [
        ...(post.history ?? []),
        {
          at: nowVietnamIso(),
          action: 'rescheduled',
          status: post.v2_status,
          note: previousScheduledAt !== (scheduled_at ?? null) && post.publication?.cancellation_reason
            ? `${scheduled_at ? `Đổi lịch nội dung dự kiến sang ${scheduled_at}` : 'Đưa về danh sách bài chưa có lịch'}; job xuất bản cũ đã bị hủy.`
            : scheduled_at ? `Đổi lịch nội dung dự kiến sang ${scheduled_at}` : 'Đưa về danh sách bài chưa có lịch'
        }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  app.post(
    '/api/posts/:uid/request-revision',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });
      const note = String(req.body?.note ?? '').trim();
      if (!note) return res.status(400).json({ error: 'Vui lòng nhập lý do/yêu cầu chỉnh sửa' });

      const post = { ...state.posts[idx] };
      post.v2_status = 'revision_requested';
      post.revision_note = note;
      post.approved_at = null;
      post.approved_hash = null;
      post.requires_rereview = true;
      post.history = [
        ...(post.history ?? []),
        { at: nowVietnamIso(), action: 'revision_requested', status: 'revision_requested', note }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  app.post(
    '/api/posts/:uid/mark-reviewed',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const post = { ...state.posts[idx] };
      if (post.v1_status === 'blocked' || post.v2_status === 'blocked') {
        return res.status(400).json({ error: 'Bài viết bị chặn (blocked) do thiếu dữ liệu/nguồn xác minh, không thể chuyển sang chờ duyệt.' });
      }

      const runRecord = state.runs.find((r) => r.run_id === post.run_id);
      const validation = validateSingleEffectivePost({
        workspaceRoot: resolvedRoot,
        post,
        runRecord,
        dataDir: resolvedDataDir,
        mediaList: state.media
      });
      if (!validation.ok) {
        return res.status(400).json({
          error: `Bài viết chưa đạt chuẩn kỹ thuật/thương hiệu: ${validation.errors.join('; ')}`,
          errors: validation.errors
        });
      }

      post.v2_status = 'ready_for_review';
      post.requires_rereview = false;
      post.revision_note = null;
      post.history = [
        ...(post.history ?? []),
        { at: nowVietnamIso(), action: 'marked_ready_for_review', status: 'ready_for_review', note: 'Đã kiểm tra lại nội dung đạt chuẩn để chờ duyệt.' }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  app.post(
    '/api/posts/:uid/approve',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const post = { ...state.posts[idx] };
      if (post.v1_status === 'blocked' || post.v2_status === 'blocked') {
        return res.status(400).json({ error: 'Không thể phê duyệt bài viết đang ở trạng thái blocked.' });
      }
      if (post.v2_status !== 'ready_for_review') {
        return res.status(400).json({
          error: `Chỉ được phép phê duyệt bài đã qua kiểm duyệt (ready_for_review). Trạng thái hiện tại: ${post.v2_status}`
        });
      }
      const checklistIssues = getReviewChecklistIssues(post, state.media);
      if (checklistIssues.length > 0) {
        return res.status(400).json({ error: `Checklist kiểm duyệt chưa đạt: ${checklistIssues.join('; ')}`, errors: checklistIssues });
      }

      const runRecord = state.runs.find((r) => r.run_id === post.run_id);
      const validation = validateSingleEffectivePost({
        workspaceRoot: resolvedRoot,
        post,
        runRecord,
        dataDir: resolvedDataDir,
        mediaList: state.media
      });
      if (!validation.ok) {
        return res.status(400).json({
          error: `Bài viết không đạt kiểm tra quy tắc Fanpage/Validator: ${validation.errors.join('; ')}`,
          errors: validation.errors
        });
      }

      const nowVn = nowVietnamIso();
      post.v2_status = 'approved';
      post.approved_at = nowVn;
      post.approved_hash = computeEffectiveContentHash(post, {
        workspaceRoot: resolvedRoot,
        dataDir: resolvedDataDir,
        mediaList: state.media
      });
      post.requires_rereview = false;
      if (post.scheduled_at && !['published', 'publishing', 'unknown_outcome'].includes(post.publication?.status)) {
        post.publication = { ...(post.publication ?? {}), status: 'scheduled', approved_at: nowVn };
      }
      post.history = [
        ...(post.history ?? []),
        { at: nowVn, action: 'approved', status: 'approved', note: 'Người dùng phê duyệt trong giao diện V3 (chưa đăng Facebook).' }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  app.post(
    '/api/posts/:uid/reject',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const idx = state.posts.findIndex((p) => p.uid === req.params.uid);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy bài viết' });

      const reason = String(req.body?.reason ?? 'Từ chối theo quyết định quản trị').trim();
      const post = { ...state.posts[idx] };
      post.v2_status = 'rejected';
      post.rejection_reason = reason;
      post.approved_at = null;
      post.approved_hash = null;
      post.history = [
        ...(post.history ?? []),
        { at: nowVietnamIso(), action: 'rejected', status: 'rejected', note: reason }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts, state._revision);
      return res.json({ post: enrichPost(post, state.media) });
    })
  );

  // --- Media Library & Path Security ---
  app.get(
    '/api/media',
    asyncHandler(async (req, res) => {
      const { page_id = '', run_id = '', category = '', q = '' } = req.query;
      let media = await repository.getMedia();
      if (page_id) media = media.filter((m) => m.page_id === String(page_id));
      if (run_id) media = media.filter((m) => m.run_id === String(run_id));
      if (category) media = media.filter((m) => m.category === String(category));
      if (q && String(q).trim()) {
        const needle = String(q).trim().toLowerCase();
        media = media.filter(
          (m) =>
            (m.title ?? '').toLowerCase().includes(needle) ||
            (m.source_attribution ?? '').toLowerCase().includes(needle)
        );
      }
      res.json({ media });
    })
  );

  app.post(
    '/api/media/upload',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ error: 'Vui lòng chọn tệp hợp lệ để tải lên' });
      }
      const ext = path.extname(req.file.filename).toLowerCase();
      const fileIssue = validateUploadedMediaFile(req.file.path, ext);
      if (fileIssue) {
        fs.rmSync(req.file.path, { force: true });
        return res.status(415).json({ error: fileIssue });
      }
      const allowedCategories = ['ai_image', 'poster', 'banner', 'logo', 'product', 'video_script', 'video'];
      const category = allowedCategories.includes(req.body?.category)
        ? req.body.category
        : ['.mp4', '.webm'].includes(ext)
          ? 'video'
          : ext === '.md'
            ? 'video_script'
            : 'poster';

      const isRenderedVideo = category === 'video' && ['.mp4', '.webm'].includes(ext);
      const isScriptOnly = category === 'video_script' || ext === '.md';
      const dimensions = ext === '.png' ? readPngDimensions(req.file.path) : null;

      const mediaItem = {
        id: `upload::${req.file.filename}`,
        source_origin: 'v2_upload',
        run_id: req.body?.run_id || null,
        task_id: req.body?.task_id || null,
        page_id: req.body?.page_id || null,
        post_uid: null,
        category,
        format_type: ext.slice(1),
        title: req.body?.title?.trim() || req.file.originalname,
        storage_root: 'uploads',
        relative_path: req.file.filename,
        size_bytes: req.file.size,
        dimensions,
        is_rendered_video: isRenderedVideo,
        is_script_only: isScriptOnly,
        rights_status: ['verified', 'unverified', 'needs_check'].includes(req.body?.rights_status)
          ? req.body.rights_status
          : 'needs_check',
        source_attribution: req.body?.source_attribution?.trim() || 'Tệp tải lên thủ công qua V2',
        created_at: nowVietnamIso()
      };

      const state = await repository.getState();
      const list = state.media;
      list.unshift(mediaItem);
      await repository.saveMediaList(list, state._revision);
      return res.status(201).json({ media: mediaItem });
    })
  );

  app.patch(
    '/api/media/:id',
    asyncHandler(async (req, res) => {
      const state = await repository.getState();
      const list = state.media;
      const idx = list.findIndex((m) => m.id === req.params.id);
      if (idx < 0) return res.status(404).json({ error: 'Không tìm thấy tài nguyên media' });

      const current = { ...list[idx] };
      if (req.body?.rights_status && ['verified', 'unverified', 'needs_check'].includes(req.body.rights_status)) {
        current.rights_status = req.body.rights_status;
      }
      if (typeof req.body?.source_attribution === 'string') {
        current.source_attribution = req.body.source_attribution.trim();
      }
      if (typeof req.body?.title === 'string' && req.body.title.trim()) {
        current.title = req.body.title.trim();
      }
      if (req.body?.page_id !== undefined) {
        current.page_id = req.body.page_id || null;
      }
      list[idx] = current;
      await repository.saveMediaList(list, state._revision);
      return res.json({ media: current });
    })
  );

  app.get('/api/media/inspect', (req, res) => {
    const rootType = String(req.query?.root ?? '');
    const relPath = String(req.query?.path ?? '');
    const baseDir =
      rootType === 'output'
        ? path.join(resolvedRoot, 'output')
        : rootType === 'uploads'
          ? repository.uploadsDir
          : null;

    if (!baseDir) {
      return res.status(403).json({ error: 'Thư mục gốc không được phép truy cập' });
    }
    const resolved = resolveSafeFile(baseDir, relPath);
    if (!resolved.ok) {
      return res.status(resolved.notFound ? 404 : 403).json({ error: resolved.reason });
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (['.svg', '.md'].includes(resolved.ext)) return res.download(resolved.fullPath, path.basename(resolved.fullPath));
    return res.sendFile(resolved.fullPath);
  });

  app.get(
    '/api/media/:id/file',
    asyncHandler(async (req, res) => {
      const list = await repository.getMedia();
      const item = list.find((m) => m.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Không tìm thấy tài nguyên media' });

      const baseDir =
        item.storage_root === 'output'
          ? path.join(resolvedRoot, 'output')
          : item.storage_root === 'uploads'
            ? repository.uploadsDir
            : null;
      if (!baseDir) return res.status(403).json({ error: 'Storage root không hợp lệ' });

      const resolved = resolveSafeFile(baseDir, item.relative_path);
      if (!resolved.ok) {
        return res.status(resolved.notFound ? 404 : 403).json({ error: resolved.reason });
      }
      if (req.query?.download === '1') {
        return res.download(resolved.fullPath, path.basename(resolved.fullPath));
      }
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox; frame-ancestors 'none'");
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (['.svg', '.md'].includes(resolved.ext)) {
        return res.download(resolved.fullPath, path.basename(resolved.fullPath));
      }
      return res.sendFile(resolved.fullPath);
    })
  );

  app.patch('/api/calendar/schedule-batch', asyncHandler(async (req, res) => {
    const uids = req.body?.uids;
    const startsAt = req.body?.starts_at;
    const intervalMinutes = Number(req.body?.interval_minutes ?? 60);
    if (!Array.isArray(uids) || uids.length < 1 || uids.length > 50 || uids.some((uid) => typeof uid !== 'string' || !uid.trim()) || new Set(uids).size !== uids.length) {
      return res.status(400).json({ error: 'Chọn từ 1 đến 50 bài viết không trùng.' });
    }
    if (!isValidVietnamDateTime(startsAt)) return res.status(400).json({ error: 'Thời điểm bắt đầu phải là ISO hợp lệ với offset +07:00.' });
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 60 || intervalMinutes > 1440) {
      return res.status(400).json({ error: 'Khoảng cách giữa các bài phải từ 60 đến 1440 phút.' });
    }
    const state = await repository.getState();
    const localPages = new Map(readAllFanpageFiles(resolvedRoot).map((file) => [file.data.id, file.data]));
    const scheduledPosts = [];
    for (let index = 0; index < uids.length; index += 1) {
      const postIndex = state.posts.findIndex((post) => post.uid === uids[index]);
      if (postIndex < 0) return res.status(404).json({ error: `Không tìm thấy bài ${uids[index]}.` });
      const post = state.posts[postIndex];
      if (post.v2_status !== 'approved') return res.status(409).json({ error: `Bài ${post.post_id} chưa được phê duyệt.` });
      if (['published', 'publishing', 'unknown_outcome'].includes(post.publication?.status)) {
        return res.status(409).json({ error: `Bài ${post.post_id} đang đăng, đã đăng hoặc chưa rõ kết quả.` });
      }
      const page = localPages.get(post.page_id);
      if (!page || page.status !== 'active') return res.status(409).json({ error: `Fanpage ${post.page_id} chưa ở trạng thái active.` });
      const currentHash = computeEffectiveContentHash(post, { workspaceRoot: resolvedRoot, dataDir: resolvedDataDir, mediaList: state.media });
      if (!post.approved_hash || post.approved_hash !== currentHash) return res.status(409).json({ error: `Hash duyệt của bài ${post.post_id} đã thay đổi.` });
      const checklistIssues = getReviewChecklistIssues(post, state.media);
      const validation = validateSingleEffectivePost({
        workspaceRoot: resolvedRoot,
        post,
        runRecord: state.runs.find((run) => run.run_id === post.run_id),
        dataDir: resolvedDataDir,
        mediaList: state.media
      });
      if (checklistIssues.length || validation.errors.length) {
        return res.status(409).json({ error: `Bài ${post.post_id} chưa qua kiểm tra nội dung: ${[...checklistIssues, ...validation.errors].join('; ')}` });
      }
      const time = Date.parse(startsAt) + index * intervalMinutes * 60 * 1000;
      const vnDate = new Date(time + 7 * 60 * 60 * 1000).toISOString().slice(0, 19);
      const scheduledAt = `${vnDate}+07:00`;
      const conflict = state.posts.find((other) => other.uid !== post.uid
        && other.page_id === post.page_id
        && other.scheduled_at
        && !['cancelled', 'published'].includes(other.publication?.status)
        && Math.abs(Date.parse(other.scheduled_at) - Date.parse(scheduledAt)) < 60 * 60 * 1000);
      if (conflict) return res.status(409).json({ error: `Lịch bài ${post.post_id} xung đột với ${conflict.post_id ?? conflict.uid}.` });
      post.scheduled_at = scheduledAt;
      post.publication = { ...(post.publication ?? {}), status: 'scheduled', scheduled_at: scheduledAt, scheduled_by_user_at: nowVietnamIso() };
      post.history = [...(post.history ?? []), { at: nowVietnamIso(), action: 'batch_scheduled', status: 'scheduled', note: `Người dùng xếp lịch theo lô vào ${scheduledAt} (+07:00).` }];
      state.posts[postIndex] = post;
      scheduledPosts.push(post);
    }
    await repository.saveState(state);
    return res.json({ posts: scheduledPosts.map((post) => enrichPost(post, state.media)), scheduled_count: scheduledPosts.length });
  }));

  app.get(
    '/api/calendar',
    asyncHandler(async (req, res) => {
      const { page_id = '', v2_status = '', publication_status = '' } = req.query;
      const state = await repository.getState();
      const media = state.media ?? [];
      let posts = (state.posts ?? []).map((p) => enrichPost(p, media));
      const metaStatus = await connectionService.getStatus();

      if (page_id) posts = posts.filter((p) => p.page_id === String(page_id));
      if (v2_status) posts = posts.filter((p) => p.v2_status === String(v2_status));
      if (publication_status) posts = posts.filter((post) => {
        const current = post.publication?.status ?? (post.scheduled_at ? 'scheduled' : 'not_scheduled');
        return current === String(publication_status);
      });

      const scheduled = posts
        .filter((p) => Boolean(p.scheduled_at))
        .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
      const unscheduled = posts.filter((p) => !p.scheduled_at);

      const conflicts = [];
      for (let i = 0; i < scheduled.length; i++) {
        for (let j = i + 1; j < scheduled.length; j++) {
          const a = scheduled[i];
          const b = scheduled[j];
          if (a.page_id !== b.page_id) continue;
          const diffMs = Math.abs(Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
          if (diffMs < 60 * 60 * 1000) {
            conflicts.push({
              page_id: a.page_id,
              post_a: a.uid,
              post_b: b.uid,
              reason: diffMs === 0 ? 'Trùng chính xác thời gian dự kiến trên cùng Fanpage' : 'Khoảng cách giữa 2 bài trên cùng Fanpage dưới 60 phút'
            });
          }
        }
      }

      res.json({
        timezone: 'Asia/Ho_Chi_Minh (+07:00)',
        auto_publish_enabled: livePublishingService.enabled && schedulerWorker.enabled && metaStatus.status === 'connected',
        overdue: posts.filter((post) => post.publication?.status === 'overdue'),
        publication_statuses: ['not_scheduled', 'scheduled', 'publishing', 'published', 'failed', 'cancelled', 'unknown_outcome', 'overdue'].map((status) => ({
          status,
          count: posts.filter((post) => (post.publication?.status ?? (post.scheduled_at ? 'scheduled' : 'not_scheduled')) === status).length
        })),
        scheduled,
        unscheduled,
        conflicts
      });
    })
  );

  app.get('/api/publication/status', asyncHandler(async (_req, res) => {
    const metaStatus = await connectionService.getStatus();
    const effectivePublishEnabled = livePublishingService.enabled && metaStatus.status === 'connected';
    res.json({
      ...getPublicationMode(),
      live_publish_enabled: effectivePublishEnabled,
      background_scheduler_enabled: schedulerWorker.enabled && effectivePublishEnabled,
      network_requests_allowed: effectivePublishEnabled,
      mode: effectivePublishEnabled ? 'live_enabled' : 'dry_run',
      meta_status: metaStatus.status
    });
  }));

  app.get('/api/meta/status', asyncHandler(async (_req, res) => {
    res.json(await connectionService.getStatus());
  }));

  app.put('/api/meta/config', asyncHandler(async (req, res) => {
    if (typeof saveMetaConfig !== 'function' || !metaCredentialVault?.configured) {
      return res.status(503).json({ error: 'Lưu App Secret bằng DPAPI chỉ khả dụng trên bản Windows đã cài đầy đủ.' });
    }
    const rawAppId = req.body?.app_id;
    const rawRedirectUri = req.body?.redirect_uri;
    if (rawAppId !== undefined && typeof rawAppId !== 'string') {
      return res.status(400).json({ error: 'Meta App ID cần là chuỗi văn bản.' });
    }
    if (rawRedirectUri !== undefined && typeof rawRedirectUri !== 'string') {
      return res.status(400).json({ error: 'Redirect URI cần là chuỗi văn bản.' });
    }
    const appId = rawAppId === undefined ? undefined : rawAppId.trim();
    const redirectUri = rawRedirectUri === undefined ? undefined : rawRedirectUri.trim();
    const secret = req.body?.app_secret;
    if ((appId?.length ?? 0) > 128 || (redirectUri?.length ?? 0) > 2048
        || (secret !== undefined && typeof secret !== 'string') || (typeof secret === 'string' && secret.length > 4096)) {
      return res.status(400).json({ error: 'Thông tin cấu hình Meta không hợp lệ.' });
    }
    if (redirectUri && !isValidMetaRedirectUri(redirectUri)) {
      return res.status(400).json({ error: 'Callback cần là HTTPS hostname không phải localhost và có đúng đường dẫn /api/meta/oauth/callback.' });
    }
    const clearSecret = req.body?.clear_app_secret === true;
    if (clearSecret && typeof secret === 'string' && secret.trim()) {
      return res.status(400).json({ error: 'Không thể nhập App Secret và xóa App Secret cùng lúc.' });
    }
    const saved = saveMetaConfig({ appId, redirectUri, appSecret: secret, clearSecret });
    const currentSecret = saved.appSecretConfigured ? metaCredentialVault.read() : '';
    const configuration = oauthService.setConfiguration({ appId: saved.appId, redirectUri: saved.redirectUri, appSecret: currentSecret });
    return res.json({
      app_id_configured: configuration.app_id_configured,
      app_secret_configured: configuration.app_secret_configured,
      redirect_uri_configured: configuration.redirect_uri_configured,
      token_encryption_configured: configuration.token_encryption_configured,
      graph_api_version: configuration.graph_api_version,
      import_permissions: configuration.import_permissions,
      required_permissions: configuration.required_permissions,
      configured: configuration.configured,
      status: configuration.status,
      reason: configuration.reason
    });
  }));

  app.post('/api/meta/verify', asyncHandler(async (req, res) => {
    res.json(await connectionService.verify({ accountId: req.body?.account_id }));
  }));

  app.post('/api/meta/test-token', asyncHandler(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ error: 'Xác nhận chế độ token kiểm thử trước khi lưu.' });
    if (typeof req.body?.page_access_token !== 'string') return res.status(400).json({ error: 'Cần nhập Page Access Token do Meta cấp.' });
    res.json(await connectionService.addPageAccessToken(req.body.page_access_token));
  }));

  app.post('/api/meta/pages/import', asyncHandler(async (req, res) => {
    const imported = await importManagedPages(resolvedRoot, connectionService, req.body);
    res.status(201).json(imported);
  }));

  app.get('/api/meta/oauth/start', asyncHandler(async (req, res) => {
    const authorizationUrl = await oauthService.createAuthorizationUrl(req.query.for === 'fanpages');
    res.json({ authorization_url: authorizationUrl });
  }));

  app.get('/api/meta/oauth/callback', asyncHandler(async (req, res) => {
    const destination = desktopOrigin + (String(req.query.state).startsWith('pages.') ? '/fanpages' : '/facebook');
    try {
      const result = await oauthService.handleCallback({ code: req.query.code, state: req.query.state, error: req.query.error });
      return res.redirect(303, destination + '?meta=' + encodeURIComponent(result.status));
    } catch {
      // Never put provider error details, tokens or codes into a redirect.
      return res.redirect(303, destination + '?meta_error=' + (req.query.error ? 'declined' : 'failed'));
    }
  }));

  app.post('/api/meta/pages/:pageId/link', asyncHandler(async (req, res) => {
    const profileId = String(req.body?.local_profile_id ?? '').trim();
    const all = profiles();
    const localPage = all.find(page => page.id === profileId);
    if (!localPage) return res.status(404).json({ error: 'Không tìm thấy hồ sơ Fanpage local để liên kết.' });
    const available = (await connectionService.getStatus()).pages.find(page => page.page_id === req.params.pageId);
    if (!available || (localPage.facebook_page_id && localPage.facebook_page_id !== available.page_id)
        || duplicateFacebook({ ...available, facebook_page_id: available.page_id }, all.filter(page => page.id !== profileId))) {
      return res.status(409).json({ error: 'Page ID trùng hồ sơ khác, không khớp hoặc chưa được cấp quyền.' });
    }
    res.json(await connectionService.linkPage(profileId, available.page_id));
  }));

  app.post('/api/meta/pages/:pageId/sync', asyncHandler(async (req, res) => {
    const details = await connectionService.getPageDetails(String(req.params.pageId), req.body?.account_id);
    res.json({ page: details, synced: true, note: 'Thông tin Meta được trả về để đối chiếu; hồ sơ thương hiệu local không bị ghi đè tự động.' });
  }));

  app.post('/api/meta/pages/:pageId/pause', asyncHandler(async (req, res) => {
    if (typeof req.body?.paused !== 'boolean') return res.status(400).json({ error: 'paused phải là boolean.' });
    res.json(await connectionService.setPagePaused(String(req.params.pageId), req.body.paused));
  }));

  app.post('/api/meta/disconnect', asyncHandler(async (req, res) => {
    res.json(await connectionService.disconnect({ accountId: req.body?.account_id, revokeRemote: true }));
  }));

  app.post('/api/facebook/composer', asyncHandler(async (req, res) => {
    const requestId = String(req.body?.request_id ?? '').trim();
    const pageIds = req.body?.page_ids;
    const caption = String(req.body?.caption ?? '').trim();
    const captionsByPage = req.body?.captions_by_page && typeof req.body.captions_by_page === 'object'
      ? req.body.captions_by_page : {};
    const assetIds = req.body?.asset_ids ?? [];
    const action = req.body?.action ?? 'draft';
    const scheduledAt = req.body?.scheduled_at ?? null;
    const linkUrl = String(req.body?.link_url ?? '').trim();
    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(requestId)) return res.status(400).json({ error: 'request_id không hợp lệ.' });
    if (!Array.isArray(pageIds) || pageIds.length < 1 || pageIds.length > 50
        || pageIds.some((id) => typeof id !== 'string' || !id.trim()) || new Set(pageIds).size !== pageIds.length) {
      return res.status(400).json({ error: 'Chọn từ 1 đến 50 Fanpage không trùng.' });
    }
    if (!['draft', 'publish_now', 'schedule'].includes(action)) return res.status(400).json({ error: 'Thao tác composer không hợp lệ.' });
    if (caption.length > 10000 || Object.values(captionsByPage).some((value) => typeof value !== 'string' || value.length > 10000)) {
      return res.status(400).json({ error: 'Caption không được vượt quá 10.000 ký tự.' });
    }
    if (!Array.isArray(assetIds) || assetIds.length > 10 || assetIds.some((id) => typeof id !== 'string') || new Set(assetIds).size !== assetIds.length) {
      return res.status(400).json({ error: 'Chọn tối đa 10 ảnh khác nhau trong Kho Media.' });
    }
    if (action !== 'draft' && req.body?.confirm !== true) return res.status(400).json({ error: 'Cần xác nhận rõ thao tác đăng hoặc lên lịch.' });
    if (action === 'schedule' && !isValidVietnamDateTime(scheduledAt)) {
      return res.status(400).json({ error: 'Lịch cần là thời gian ISO hợp lệ theo Asia/Ho_Chi_Minh (+07:00).' });
    }
    if (action === 'schedule' && Date.parse(scheduledAt) <= Date.now()) return res.status(400).json({ error: 'Chọn thời gian đăng trong tương lai; bài quá hạn cần được đối soát riêng.' });
    if (linkUrl) {
      try { if (!['http:', 'https:'].includes(new URL(linkUrl).protocol)) throw new Error(); }
      catch { return res.status(400).json({ error: 'Liên kết cần dùng HTTP hoặc HTTPS.' }); }
    }
    const existingState = await repository.getState();
    const existing = existingState.posts.filter((post) => post.composer_request_id === requestId);
    if (existing.length) return res.json({ request_id: requestId, action, results: existing.map((post) => ({ page_id: post.page_id, uid: post.uid, status: post.publication?.status ?? post.v2_status, post: enrichPost(post, existingState.media) })), idempotent_replay: true });

    const media = existingState.media.filter((item) => assetIds.includes(item.id));
    if (media.length !== assetIds.length) return res.status(400).json({ error: 'Có ảnh đã bị gỡ khỏi Kho Media. Tải lại danh sách rồi thử lại.' });
    const imageExtensions = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp', 'tif', 'tiff']);
    if (media.some((item) => !imageExtensions.has(String(item.format_type).toLowerCase()))) {
      return res.status(400).json({ error: 'Meta chỉ hỗ trợ ảnh trong composer này; bỏ video hoặc tài liệu khỏi lựa chọn.' });
    }
    const localPages = new Map(readAllFanpageFiles(resolvedRoot).map(({ data }) => [data.id, fanpageView(data)]));
    const topics = readTopics(resolvedRoot);
    const runId = `manual-${crypto.randomUUID()}`;
    const results = [];
    const prepared = [];
    const contentNow = nowVietnamIso();
    for (const profileId of pageIds) {
      const localPage = localPages.get(profileId);
      const pageCaption = String(captionsByPage[profileId] ?? caption).trim();
      if (!localPage || localPage.status !== 'active') {
        results.push({ page_id: profileId, status: 'blocked', error: 'Hồ sơ Fanpage local không tồn tại hoặc chưa active.' });
        continue;
      }
      if (!pageCaption && !linkUrl) {
        results.push({ page_id: profileId, status: 'blocked', error: 'Mỗi Page cần caption hoặc liên kết.' });
        continue;
      }
      const topic = localPage.topics?.[0]?.code ?? 'football';
      const topicLabel = topics.find((item) => item.code === topic)?.label ?? topic;
      const uid = `${runId}::${profileId}-${crypto.randomUUID()}`;
      const postId = `manual-${crypto.randomUUID()}`;
      const checklist = {
        category: 'evergreen', conflict_detected: false, verified_content_matches_source: true,
        notes: 'Bài do người dùng soạn trong Trung tâm Facebook.',
        items: { brand_tone: true, formatting_and_footer: true, asset_rights: true }
      };
      const post = {
        uid, post_id: postId, run_id: runId, task_id: null, composer_request_id: requestId,
        page_id: profileId, page_name: localPage.name, topic, topic_label: topicLabel,
        content_type: 'evergreen', v1_status: 'ready_for_review',
        v2_status: action === 'draft' ? 'draft' : 'approved', blocked_reason: null,
        original_proposed_at: contentNow, scheduled_at: action === 'schedule' ? scheduledAt : null,
        original_caption: pageCaption, edited_caption: null, source_ids: [], sources: [],
        link_url: linkUrl || null,
        v1_visual: { kind: 'none', description: 'Nội dung do người dùng soạn trong Trung tâm Facebook.', asset_path: null },
        override_asset_id: assetIds[0] ?? null, override_asset_ids: [...assetIds],
        override_asset_path: media[0]?.relative_path ?? null,
        approved_at: action === 'draft' ? null : contentNow,
        approved_hash: null, requires_rereview: false, version: 1,
        review_checklist: checklist,
        publication: { status: action === 'schedule' ? 'scheduled' : 'not_scheduled', ...(action === 'schedule' ? { scheduled_at: scheduledAt } : {}) },
        history: [{ at: contentNow, action: action === 'draft' ? 'manual_draft_created' : 'manual_post_approved', status: action === 'draft' ? 'draft' : 'approved', note: action === 'draft' ? 'Người dùng lưu nháp trong Trung tâm Facebook.' : 'Người dùng xem trước và xác nhận nội dung để đăng/lên lịch.' }]
      };
      if (action !== 'draft') {
        const validation = validateSingleEffectivePost({ workspaceRoot: resolvedRoot, post, runRecord: { run_id: runId, sources: [] }, dataDir: resolvedDataDir, mediaList: existingState.media });
        const checklistIssues = getReviewChecklistIssues(post, existingState.media);
        if (!validation.ok || checklistIssues.length) {
          results.push({ page_id: profileId, status: 'blocked', error: [...validation.errors, ...checklistIssues].join(' ') });
          continue;
        }
        post.approved_hash = computeEffectiveContentHash(post, { workspaceRoot: resolvedRoot, dataDir: resolvedDataDir, mediaList: existingState.media });
      }
      const linked = await connectionService.getLinkedPageToken(profileId);
      if (action !== 'draft' && (!linked || !pageService.hasCreateContentTask(linked.page) || linked.page.paused_for_publishing)) {
        results.push({ page_id: profileId, status: 'blocked', error: !linked ? 'Page chưa có kết nối Meta đủ quyền đăng.' : linked.page.paused_for_publishing ? 'Page đang tạm dừng xuất bản.' : 'Meta Page thiếu quyền CREATE_CONTENT/MANAGE.' });
        continue;
      }
      prepared.push(post);
    }

    if (prepared.length) {
      await repository.updateState((state) => {
        if (state.posts.some((post) => post.composer_request_id === requestId)) return;
        const accepted = [];
        for (const post of prepared) {
          if (post.scheduled_at) {
            const conflict = [...state.posts, ...accepted].find((other) => other.page_id === post.page_id
              && other.scheduled_at && !['cancelled', 'published'].includes(other.publication?.status)
              && Math.abs(Date.parse(other.scheduled_at) - Date.parse(post.scheduled_at)) < 60 * 60 * 1000);
            if (conflict) {
              results.push({ page_id: post.page_id, status: 'blocked', error: `Lịch trùng khung 60 phút với bài ${conflict.post_id ?? conflict.uid}.` });
              continue;
            }
          }
          accepted.push(post);
        }
        state.posts.push(...accepted);
        if (accepted.length) state.runs.push({ run_id: runId, created_at: contentNow, synced_at: contentNow, posts_count: accepted.length, sources: [], manual: true });
      });
    }
    const savedState = await repository.getState();
    const created = savedState.posts.filter((post) => post.composer_request_id === requestId);
    if (action === 'publish_now') {
      for (const post of created) {
        try {
          const published = await livePublishingService.publishNow(post.uid, { confirmed: true });
          results.push({ page_id: post.page_id, uid: post.uid, status: published.publication?.status ?? 'unknown', post: enrichPost(published, savedState.media) });
        } catch (error) {
          results.push({ page_id: post.page_id, uid: post.uid, status: 'blocked', error: error.message, post: enrichPost(savedState.posts.find((item) => item.uid === post.uid) ?? post, savedState.media) });
        }
      }
    } else {
      results.push(...created.map((post) => ({ page_id: post.page_id, uid: post.uid, status: action === 'schedule' ? 'scheduled' : 'draft', post: enrichPost(post, savedState.media) })));
    }
    const publicationStatus = await connectionService.getStatus();
    return res.status(201).json({
      request_id: requestId,
      action,
      live_publishing_enabled: livePublishingService.enabled && publicationStatus.status === 'connected',
      scheduler_enabled: schedulerWorker.enabled && livePublishingService.enabled,
      results
    });
  }));

  app.get('/api/meta/insights/:profileId', asyncHandler(async (req, res) => {
    const linked = await connectionService.getLinkedPageToken(String(req.params.profileId));
    if (!linked) return res.status(409).json({ error: 'Hồ sơ Fanpage chưa được liên kết với Meta Page.' });
    const metrics = typeof req.query.metrics === 'string' ? req.query.metrics.split(',').filter(Boolean) : undefined;
    const insights = await insightsService.readPageInsights(linked.pageId, linked.token, {
      metrics,
      period: req.query.period ?? 'day',
      since: req.query.since,
      until: req.query.until
    });
    res.json({ page_id: linked.pageId, insights });
  }));

  app.get('/api/publication/live-status', asyncHandler(async (_req, res) => {
    const status = await connectionService.getStatus();
    const effectiveEnabled = livePublishingService.enabled && status.status === 'connected';
    res.json({
      publishing_enabled: effectiveEnabled,
      scheduler_enabled: schedulerWorker.enabled && effectiveEnabled,
      meta_status: status.status,
      api_requests_allowed: effectiveEnabled
    });
  }));

  app.get('/api/publication/eligibility/:uid', asyncHandler(async (req, res) => {
    const result = await livePublishingService.getEligibility(String(req.params.uid));
    res.json({ eligible: result.eligible, reasons: result.reasons ?? [result.reason] });
  }));

  app.post('/api/posts/:uid/publish-now', asyncHandler(async (req, res) => {
    if (req.body?.confirm !== true) return res.status(400).json({ error: 'Cần xác nhận đăng bài tường minh.' });
    const post = await livePublishingService.publishNow(String(req.params.uid), { confirmed: true });
    res.json({ post: enrichPost(post, await repository.getMedia()) });
  }));

  app.post(
    '/api/publication/dry-run',
    asyncHandler(async (req, res) => {
      const uids = req.body?.uids;
      if (uids !== undefined && (!Array.isArray(uids) || uids.length > 100 || uids.some((uid) => typeof uid !== 'string'))) {
        return res.status(400).json({ error: 'uids phải là danh sách tối đa 100 ID bài dạng chuỗi.' });
      }
      const state = await repository.getState();
      const result = await dryRunPublication({
        uids,
        state,
        workspaceRoot: resolvedRoot,
        dataDir: resolvedDataDir
      });
      return res.json(result);
    })
  );

  app.get(
    '/api/analytics',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const fanpages = readAllFanpageFiles(resolvedRoot).map((f) => f.data);
      const topics = readTopics(resolvedRoot);
      const posts = state.posts ?? [];
      const staff = aiExec.registry.getStaffRoster(state);

      const byStatus = ['draft', 'ready_for_review', 'revision_requested', 'approved', 'rejected', 'blocked'].map(
        (status) => ({
          status,
          count: posts.filter((p) => p.v2_status === status).length
        })
      );

      const byTopic = topics.map((t) => ({
        code: t.code,
        label: t.label,
        count: posts.filter((p) => p.topic === t.code).length
      }));

      const byFanpage = fanpages.map((fp) => ({
        id: fp.id,
        name: fp.name,
        status: fp.status,
        total_posts: posts.filter((p) => p.page_id === fp.id).length,
        approved_posts: posts.filter((p) => p.page_id === fp.id && p.v2_status === 'approved').length,
        ready_posts: posts.filter((p) => p.page_id === fp.id && p.v2_status === 'ready_for_review').length,
        blocked_posts: posts.filter((p) => p.page_id === fp.id && p.v2_status === 'blocked').length
      }));

      res.json({
        by_status: byStatus,
        by_topic: byTopic,
        by_fanpage: byFanpage,
        by_staff: staff.map((s) => ({
          id: s.id,
          name: s.name,
          roleTitle: s.roleTitle,
          completed_count: s.completed_count,
          failed_count: s.failed_count,
          skipped_count: s.skipped_count
        }))
      });
    })
  );

  app.get(
    '/api/settings',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const providers = await aiExec.getProvidersHealth();
      const metaIntegration = await connectionService.getStatus();
      res.json({
        workspace_root: resolvedRoot,
        data_dir: resolvedDataDir,
        repository_driver: 'JsonMarketingRepository (sẵn sàng thay bằng MongoDB trong V3)',
        host: '127.0.0.1',
        timezone: 'Asia/Ho_Chi_Minh (+07:00)',
        facebook_integration: {
          ...metaIntegration,
          connected: metaIntegration.status === 'connected',
          auto_publish: livePublishingService.enabled && metaIntegration.status === 'connected',
          scheduler_enabled: schedulerWorker.enabled && livePublishingService.enabled && metaIntegration.status === 'connected',
          note: metaIntegration.status === 'not_configured'
            ? 'Chưa cấu hình Meta App. Token không được lưu trong v2-db.json; đăng bài và scheduler mặc định tắt.'
            : `Trạng thái Meta: ${metaIntegration.status}. Live publishing=${livePublishingService.enabled ? 'enabled' : 'disabled'}, scheduler=${schedulerWorker.enabled ? 'enabled' : 'disabled'}; mỗi bài vẫn cần phê duyệt hiện hành và xác nhận tường minh khi đăng ngay.`
        },
        ai_api_mode: 'Codex CLI theo tài khoản ChatGPT hoặc Prompt thủ công; không dùng API trả phí',
        providers,
        sync_logs: state.sync_logs ?? []
      });
    })
  );

  app.use((err, _req, res, _next) => {
    const statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : err.code === 'STATE_CONFLICT' ? 409 : 400;
    res.status(statusCode).json({ error: err.message || 'Lỗi xử lý máy chủ' });
  });

  return { app, repository, aiExec, aiJobScheduler, schedulerWorker, livePublishingService, connectionService };
}
