import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { isValidVietnamDateTime } from '../../scripts/check.mjs';
import { JsonMarketingRepository } from './repositories/JsonMarketingRepository.js';
import {
  readStaffSkills,
  readTopics,
  readFanpageTemplate,
  readAllFanpageFiles
} from './services/v1Reader.js';
import { validateAndNormalizeFanpage } from './services/fanpageValidator.js';
import { buildAntigravityBriefAndPrompt } from './services/promptBuilder.js';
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

function classifyStaffStatus(eventsForStaff) {
  if (!eventsForStaff || eventsForStaff.length === 0) {
    return { code: 'no_tasks', label: 'Chưa có nhiệm vụ' };
  }
  const latest = eventsForStaff[eventsForStaff.length - 1];
  switch (latest.status) {
    case 'pending':
      return { code: 'pending', label: 'Chờ thực hiện' };
    case 'running':
      return { code: 'running_in_log', label: 'Đang thực hiện theo nhật ký' };
    case 'completed':
      return { code: 'completed', label: 'Hoàn thành' };
    case 'failed':
      return { code: 'failed', label: 'Thất bại' };
    case 'skipped':
      return { code: 'skipped', label: 'Bỏ qua' };
    default:
      return { code: 'unknown', label: 'Không xác định trạng thái hiện tại' };
  }
}

function buildStaffPayload(workspaceRoot, state) {
  const skills = readStaffSkills(workspaceRoot);
  const events = state.activity_events ?? [];

  return skills.map((member) => {
    const myEvents = events.filter(
      (ev) => ev.role === member.skill_name || (typeof ev.staff === 'string' && ev.staff.startsWith(member.name))
    );
    const latestByTask = new Map();
    for (const ev of myEvents) {
      latestByTask.set(`${ev.run_id}::${ev.task_id}`, ev);
    }
    const taskSnapshots = [...latestByTask.values()];
    const completedCount = taskSnapshots.filter((e) => e.status === 'completed').length;
    const failedCount = taskSnapshots.filter((e) => e.status === 'failed').length;
    const skippedCount = taskSnapshots.filter((e) => e.status === 'skipped').length;
    const latestEvent = myEvents.length > 0 ? myEvents[myEvents.length - 1] : null;
    const createdFiles = [...new Set(myEvents.flatMap((e) => (Array.isArray(e.outputs) ? e.outputs : [])))];

    return {
      ...member,
      status_info: classifyStaffStatus(myEvents),
      latest_task: latestEvent,
      completed_count: completedCount,
      failed_count: failedCount,
      skipped_count: skippedCount,
      total_events: myEvents.length,
      created_files: createdFiles,
      history: [...myEvents].reverse()
    };
  });
}

function enrichPost(post, mediaList) {
  const effectiveCaption =
    post.edited_caption !== null && post.edited_caption !== undefined
      ? post.edited_caption
      : post.original_caption;
  let effectiveMedia = null;
  if (post.override_asset_id) {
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
    video_script_media: scriptMedia
  };
}

export async function createApp({ workspaceRoot, dataDir, autoSyncOnStartup = false } = {}) {
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedDataDir = path.resolve(dataDir ?? path.join(resolvedRoot, 'data'));
  const repository = new JsonMarketingRepository(resolvedDataDir);
  await repository.init();

  if (autoSyncOnStartup) {
    const current = await repository.getState();
    if (current.runs.length === 0) {
      await syncV1ToRepository({ workspaceRoot: resolvedRoot, repository });
    }
  }

  const app = express();
  app.use(
    cors({
      origin: [/^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/]
    })
  );
  app.use(express.json({ limit: '4mb' }));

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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'local-v2', facebook_connected: false, ai_api_enabled: false });
  });

  app.get(
    '/api/dashboard',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const fanpages = readAllFanpageFiles(resolvedRoot).map((f) => f.data);
      const staff = buildStaffPayload(resolvedRoot, state);
      const posts = state.posts ?? [];
      const media = state.media ?? [];
      const tasks = state.tasks ?? [];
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

      res.json({
        fanpages_total: fanpages.length,
        fanpages_active: fanpages.filter((f) => f.status !== 'inactive').length,
        staff_total: staff.length,
        tasks_total: tasks.length + runTaskSnapshots.length,
        tasks_completed: v2Completed + v1Completed,
        v2_tasks_total: tasks.length,
        v2_tasks_completed: v2Completed,
        v1_task_events_total: runTaskSnapshots.length,
        v1_task_events_completed: v1Completed,
        posts_total: posts.length,
        posts_pending_review: posts.filter((p) => p.v2_status === 'ready_for_review').length,
        posts_approved: posts.filter((p) => p.v2_status === 'approved').length,
        posts_blocked: posts.filter((p) => p.v2_status === 'blocked').length,
        posts_draft: posts.filter((p) => p.v2_status === 'draft').length,
        posts_revision_requested: posts.filter((p) => p.v2_status === 'revision_requested').length,
        posts_rejected: posts.filter((p) => p.v2_status === 'rejected').length,
        media_images_count: media.filter((m) => ['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(m.format_type)).length,
        video_scripts_count: media.filter((m) => m.category === 'video_script').length,
        uploaded_videos_count: media.filter((m) => m.category === 'video' && m.is_rendered_video).length,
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
      res.json({ staff: buildStaffPayload(resolvedRoot, state) });
    })
  );

  app.get('/api/topics', (_req, res) => {
    res.json({ topics: readTopics(resolvedRoot) });
  });

  app.get(
    '/api/fanpages',
    asyncHandler(async (req, res) => {
      const { q = '', topic = '', status = '' } = req.query;
      const state = await repository.getState();
      const postCountByPage = new Map();
      for (const p of state.posts ?? []) {
        postCountByPage.set(p.page_id, (postCountByPage.get(p.page_id) ?? 0) + 1);
      }

      let pages = readAllFanpageFiles(resolvedRoot).map(({ data }) => ({
        ...data,
        post_count: postCountByPage.get(data.id) ?? 0
      }));

      if (q && String(q).trim()) {
        const needle = String(q).trim().toLowerCase();
        pages = pages.filter(
          (p) =>
            p.id.toLowerCase().includes(needle) ||
            (p.name ?? '').toLowerCase().includes(needle) ||
            (p.notes ?? '').toLowerCase().includes(needle)
        );
      }
      if (topic && String(topic).trim()) {
        const t = String(topic).trim();
        pages = pages.filter((p) => (p.topics ?? []).some((item) => (typeof item === 'string' ? item : item.code) === t));
      }
      if (status && String(status).trim()) {
        pages = pages.filter((p) => p.status === String(status).trim());
      }

      res.json({ fanpages: pages, template: readFanpageTemplate(resolvedRoot) });
    })
  );

  app.get('/api/fanpages/:id', (req, res) => {
    const filePath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${req.params.id}.json`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: `Không tìm thấy Fanpage "${req.params.id}"` });
    }
    return res.json({ fanpage: JSON.parse(fs.readFileSync(filePath, 'utf8')) });
  });

  app.post('/api/fanpages', (req, res) => {
    const topics = readTopics(resolvedRoot);
    const validCodes = new Set(topics.map((t) => t.code));
    const template = readFanpageTemplate(resolvedRoot);
    const result = validateAndNormalizeFanpage(req.body, template, validCodes);
    if (!result.ok) {
      return res.status(400).json({ error: result.errors.join('; '), errors: result.errors });
    }
    const targetPath = path.join(resolvedRoot, 'knowledge', 'fanpages', `${result.value.id}.json`);
    if (fs.existsSync(targetPath)) {
      return res.status(409).json({ error: `Fanpage với ID "${result.value.id}" đã tồn tại.` });
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(result.value, null, 2), 'utf8');
    return res.status(201).json({ fanpage: result.value });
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
    fs.writeFileSync(targetPath, JSON.stringify(result.value, null, 2), 'utf8');
    return res.json({ fanpage: result.value });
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
        facebook_url: null
      },
      src,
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

  app.get(
    '/api/tasks',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const runsById = new Map((state.runs ?? []).map((r) => [r.run_id, r]));
      const tasks = (state.tasks ?? []).map((t) => {
        const linkedRun = runsById.get(t.linked_run_id ?? t.run_id) ?? null;
        return {
          ...t,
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
        post_count,
        date_from,
        date_to,
        formats,
        visual_requirement,
        video_requirement,
        writing_style,
        extra_notes
      } = req.body ?? {};

      const errors = [];
      if (!title || !String(title).trim()) errors.push('Tên nhiệm vụ là bắt buộc');
      if (!Array.isArray(page_ids) || page_ids.length === 0) errors.push('Phải chọn ít nhất 1 Fanpage');
      if (!goal || !String(goal).trim()) errors.push('Mục tiêu Marketing là bắt buộc');
      if (!Array.isArray(topics) || topics.length === 0) errors.push('Phải chọn ít nhất 1 chủ đề');
      if (!Number.isInteger(Number(post_count)) || Number(post_count) < 1) {
        errors.push('Số lượng bài viết phải là số nguyên >= 1');
      }

      const fanpagesMap = new Map(readAllFanpageFiles(resolvedRoot).map((f) => [f.data.id, f.data]));
      if (Array.isArray(page_ids)) {
        for (const pid of page_ids) {
          if (!fanpagesMap.has(pid)) errors.push(`Fanpage "${pid}" không tồn tại`);
        }
      }

      const validTopics = new Set(readTopics(resolvedRoot).map((t) => t.code));
      if (Array.isArray(topics)) {
        for (const t of topics) {
          if (validTopics.size > 0 && !validTopics.has(t)) errors.push(`Mã chủ đề "${t}" không hợp lệ`);
        }
      }

      if (errors.length > 0) {
        return res.status(400).json({ error: errors.join('; '), errors });
      }

      const existingTasks = await repository.getTasks();
      const seq = String(existingTasks.length + 1).padStart(3, '0');
      const nowVn = nowVietnamIso();
      const dateCompact = nowVn.slice(0, 10).replace(/-/g, '');
      const taskId = `MKT-${dateCompact}-${seq}`;
      const runId = `run-${dateCompact}-${seq.toLowerCase()}-${Date.now().toString().slice(-4)}`;

      const task = {
        task_id: taskId,
        run_id: runId,
        linked_run_id: null,
        title: String(title).trim(),
        page_ids,
        goal: String(goal).trim(),
        topics,
        post_count: Number(post_count),
        date_from: date_from || nowVn.slice(0, 10),
        date_to: date_to || nowVn.slice(0, 10),
        formats: Array.isArray(formats) && formats.length > 0 ? formats : ['caption', 'poster'],
        visual_requirement: visual_requirement ? String(visual_requirement).trim() : '',
        video_requirement: video_requirement ? String(video_requirement).trim() : '',
        writing_style: writing_style ? String(writing_style).trim() : '',
        extra_notes: extra_notes ? String(extra_notes).trim() : '',
        status: 'created',
        created_at: nowVn,
        prompt_copied_at: null,
        completed_at: null,
        validated_post_count: 0,
        brief_markdown: '',
        prompt_text: ''
      };

      const { briefMarkdown, promptText } = buildAntigravityBriefAndPrompt(task, fanpagesMap);
      task.brief_markdown = briefMarkdown;
      task.prompt_text = promptText;

      await repository.saveTask(task);
      return res.status(201).json({ task });
    })
  );

  app.post(
    '/api/tasks/:id/prompt-copied',
    asyncHandler(async (req, res) => {
      const tasks = await repository.getTasks();
      const task = tasks.find((t) => t.task_id === req.params.id);
      if (!task) return res.status(404).json({ error: `Không tìm thấy nhiệm vụ "${req.params.id}"` });
      if (task.status === 'created') task.status = 'prompt_copied';
      task.prompt_copied_at = nowVietnamIso();
      await repository.saveTask(task);
      return res.json({ task });
    })
  );

  app.post(
    '/api/sync/v1',
    asyncHandler(async (_req, res) => {
      const report = await syncV1ToRepository({ workspaceRoot: resolvedRoot, repository });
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

  app.get(
    '/api/posts',
    asyncHandler(async (req, res) => {
      const { page_id = '', v2_status = '', topic = '', run_id = '', q = '' } = req.query;
      const state = await repository.getState();
      const media = state.media ?? [];
      let posts = (state.posts ?? []).map((p) => enrichPost(p, media));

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
      const { edited_caption, override_asset_id, override_asset_path } = req.body ?? {};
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
            post.override_asset_path = null;
            contentChanged = true;
          }
        } else {
          const mediaItem = state.media.find((m) => m.id === override_asset_id);
          if (!mediaItem) return res.status(404).json({ error: 'Không tìm thấy media để gắn vào bài viết' });
          if (post.override_asset_id !== mediaItem.id) {
            post.override_asset_id = mediaItem.id;
            post.override_asset_path = mediaItem.relative_path;
            contentChanged = true;
          }
        }
      } else if (override_asset_path !== undefined && override_asset_path !== post.override_asset_path) {
        post.override_asset_path = override_asset_path || null;
        contentChanged = true;
      }

      const nowVn = nowVietnamIso();
      const newHash = computeEffectiveContentHash(post);

      if (contentChanged && post.v2_status === 'approved' && newHash !== post.approved_hash) {
        post.v2_status = 'revision_requested';
        post.approved_at = null;
        post.approved_hash = null;
        post.requires_rereview = true;
        post.history = [
          ...(post.history ?? []),
          {
            at: nowVn,
            action: 'approval_invalidated',
            status: 'revision_requested',
            note: 'Nội dung hoặc poster thay đổi sau khi duyệt; đã tự động hủy hiệu lực phê duyệt.'
          }
        ];
      } else if (contentChanged) {
        post.history = [
          ...(post.history ?? []),
          {
            at: nowVn,
            action: 'edited',
            status: post.v2_status,
            note: 'Người dùng chỉnh sửa nội dung hoặc poster trong V2.'
          }
        ];
      }

      const runRecord = state.runs.find((r) => r.run_id === post.run_id);
      const validation = validateSingleEffectivePost({ workspaceRoot: resolvedRoot, post, runRecord });

      state.posts[idx] = post;
      await repository.savePosts(state.posts);
      return res.json({ post: enrichPost(post, state.media), validation });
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
      post.scheduled_at = scheduled_at;
      post.history = [
        ...(post.history ?? []),
        {
          at: nowVietnamIso(),
          action: 'rescheduled',
          status: post.v2_status,
          note: scheduled_at ? `Đổi lịch nội dung dự kiến sang ${scheduled_at}` : 'Đưa về danh sách bài chưa có lịch'
        }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts);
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
      await repository.savePosts(state.posts);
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
      const validation = validateSingleEffectivePost({ workspaceRoot: resolvedRoot, post, runRecord });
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
      await repository.savePosts(state.posts);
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

      const runRecord = state.runs.find((r) => r.run_id === post.run_id);
      const validation = validateSingleEffectivePost({ workspaceRoot: resolvedRoot, post, runRecord });
      if (!validation.ok) {
        return res.status(400).json({
          error: `Bài viết không đạt kiểm tra quy tắc Fanpage/Validator: ${validation.errors.join('; ')}`,
          errors: validation.errors
        });
      }

      const nowVn = nowVietnamIso();
      post.v2_status = 'approved';
      post.approved_at = nowVn;
      post.approved_hash = computeEffectiveContentHash(post);
      post.requires_rereview = false;
      post.history = [
        ...(post.history ?? []),
        { at: nowVn, action: 'approved', status: 'approved', note: 'Người dùng phê duyệt trong giao diện V2 (chưa đăng Facebook).' }
      ];

      state.posts[idx] = post;
      await repository.savePosts(state.posts);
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
      await repository.savePosts(state.posts);
      return res.json({ post: enrichPost(post, state.media) });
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
        const validation = validateSingleEffectivePost({
          workspaceRoot: resolvedRoot,
          post,
          runRecord: runsById.get(post.run_id)
        });
        if (!validation.ok) {
          skipped.push({ uid, post_id: post.post_id, reason: validation.errors.join('; ') });
          continue;
        }
        post.v2_status = 'approved';
        post.approved_at = nowVn;
        post.approved_hash = computeEffectiveContentHash(post);
        post.requires_rereview = false;
        post.history = [
          ...(post.history ?? []),
          { at: nowVn, action: 'batch_approved', status: 'approved', note: 'Phê duyệt hàng loạt bài đủ điều kiện.' }
        ];
        state.posts[idx] = post;
        approved.push(uid);
      }

      if (approved.length > 0) {
        await repository.savePosts(state.posts);
      }
      return res.json({ approved, skipped });
    })
  );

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

      const list = await repository.getMedia();
      list.unshift(mediaItem);
      await repository.saveMediaList(list);
      return res.status(201).json({ media: mediaItem });
    })
  );

  app.patch(
    '/api/media/:id',
    asyncHandler(async (req, res) => {
      const list = await repository.getMedia();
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
      await repository.saveMediaList(list);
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
      if (resolved.ext === '.md') {
        res.type('text/markdown; charset=utf-8');
      }
      return res.sendFile(resolved.fullPath);
    })
  );

  app.get(
    '/api/calendar',
    asyncHandler(async (req, res) => {
      const { page_id = '', v2_status = '' } = req.query;
      const state = await repository.getState();
      const media = state.media ?? [];
      let posts = (state.posts ?? []).map((p) => enrichPost(p, media));

      if (page_id) posts = posts.filter((p) => p.page_id === String(page_id));
      if (v2_status) posts = posts.filter((p) => p.v2_status === String(v2_status));

      const scheduled = posts
        .filter((p) => Boolean(p.scheduled_at))
        .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
      const unscheduled = posts.filter((p) => !p.scheduled_at);

      // Detect overlapping or duplicate schedule slots on the same fanpage (within 60 minutes)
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
        auto_publish_enabled: false,
        scheduled,
        unscheduled,
        conflicts
      });
    })
  );

  app.get(
    '/api/analytics',
    asyncHandler(async (_req, res) => {
      const state = await repository.getState();
      const fanpages = readAllFanpageFiles(resolvedRoot).map((f) => f.data);
      const topics = readTopics(resolvedRoot);
      const posts = state.posts ?? [];
      const staff = buildStaffPayload(resolvedRoot, state);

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
      res.json({
        workspace_root: resolvedRoot,
        data_dir: resolvedDataDir,
        repository_driver: 'JsonMarketingRepository (sẵn sàng thay bằng MongoDB trong V3)',
        host: '127.0.0.1',
        timezone: 'Asia/Ho_Chi_Minh (+07:00)',
        facebook_integration: {
          connected: false,
          auto_publish: false,
          note: 'V2 chỉ quản lý bản nháp và lịch nội dung dự kiến nội bộ; chưa kết nối Meta Graph API.'
        },
        ai_api_mode: 'Antigravity local Skills & Subagents (không dùng API trả phí)',
        sync_logs: state.sync_logs ?? []
      });
    })
  );

  // Centralized error handler (including multer upload errors)
  app.use((err, _req, res, _next) => {
    const statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    res.status(statusCode).json({ error: err.message || 'Lỗi xử lý máy chủ' });
  });

  return { app, repository };
}
