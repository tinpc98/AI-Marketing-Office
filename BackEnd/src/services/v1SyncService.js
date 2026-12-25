import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validatePosts, validateActivityLog, loadFanpages } from '../../../scripts/check.mjs';
import { readTopics } from './v1Reader.js';

export function nowVietnamIso(date = new Date()) {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())}+07:00`;
}

export function sha256Json(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function sha256File(fullPath) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
  } catch {
    return null;
  }
}

function resolveHashFile(baseDir, relativePath) {
  if (!baseDir || typeof relativePath !== 'string' || !relativePath || path.isAbsolute(relativePath)) return null;
  const normalized = relativePath.replace(/\\/g, '/');
  if (normalized.split('/').some((part) => part === '..' || part === '') || /^[A-Za-z]:/.test(normalized)) return null;
  const candidate = path.resolve(baseDir, normalized);
  const rel = path.relative(path.resolve(baseDir), candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(candidate)) return null;
  try {
    const realBase = fs.realpathSync(baseDir);
    const realCandidate = fs.realpathSync(candidate);
    const realRel = path.relative(realBase, realCandidate);
    if (realRel.startsWith('..') || path.isAbsolute(realRel) || !fs.statSync(realCandidate).isFile()) return null;
    return realCandidate;
  } catch {
    return null;
  }
}

function getMediaSnapshot(post, { workspaceRoot, dataDir, mediaList = [] } = {}) {
  const snapshots = [];
  const overrideIds = Array.isArray(post.override_asset_ids) && post.override_asset_ids.length
    ? post.override_asset_ids
    : post.override_asset_id ? [post.override_asset_id] : [];
  if (overrideIds.length) {
    for (const id of overrideIds) {
      const override = mediaList.find((item) => item.id === id);
      if (!override) {
        snapshots.push({ id, missing: true, content_sha256: null });
        continue;
      }
      const rootDir = override.storage_root === 'uploads' ? path.join(dataDir ?? '', 'uploads') : path.join(workspaceRoot ?? '', 'output');
      const filePath = resolveHashFile(rootDir, override.relative_path);
      snapshots.push({
        id: override.id,
        relative_path: override.relative_path,
        format_type: override.format_type,
        content_sha256: filePath ? sha256File(filePath) : null,
        missing: !filePath
      });
    }
  } else if (post.v1_visual?.asset_path) {
    const rel = path.posix.join(post.run_id ?? '', post.v1_visual.asset_path.replace(/\\/g, '/'));
    const filePath = resolveHashFile(path.join(workspaceRoot ?? '', 'output'), rel);
    snapshots.push({
      id: null,
      relative_path: rel,
      format_type: path.extname(rel).slice(1).toLowerCase(),
      content_sha256: filePath ? sha256File(filePath) : null,
      missing: !filePath
    });
  }

  if (post.v1_video_script_path) {
    const rel = path.posix.join(post.run_id ?? '', post.v1_video_script_path.replace(/\\/g, '/'));
    const filePath = resolveHashFile(path.join(workspaceRoot ?? '', 'output'), rel);
    snapshots.push({
      id: null,
      relative_path: rel,
      format_type: path.extname(rel).slice(1).toLowerCase(),
      content_sha256: filePath ? sha256File(filePath) : null,
      missing: !filePath
    });
  }
  return snapshots;
}

export function computeEffectiveContentHash(post, options = {}) {
  const effectiveCaption = post.edited_caption !== null && post.edited_caption !== undefined ? post.edited_caption : post.original_caption;
  const media = getMediaSnapshot(post, options);
  return sha256Json({
    caption: effectiveCaption,
    page_id: post.page_id,
    content_type: post.content_type,
    content_category_code: post.content_category_code ?? null,
    version: post.version ?? 1,
    media
  });
}

function readOptionalText(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
}

function readPngDimensions(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(24);
    const bytesRead = fs.readSync(fd, buf, 0, 24, 0);
    fs.closeSync(fd);
    if (bytesRead < 24) return null;
    if (buf.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20)
    };
  } catch {
    return null;
  }
}

function extractTaskIdFromRun(briefMd, activityEvents) {
  if (briefMd) {
    const m = /Task ID[:`\s*]+(MKT-[A-Za-z0-9-_]+)/i.exec(briefMd);
    if (m) return m[1];
  }
  for (const ev of activityEvents) {
    if (typeof ev.task_id === 'string' && ev.task_id.startsWith('MKT-')) return ev.task_id;
    if (typeof ev.summary === 'string') {
      const m = /(MKT-[A-Za-z0-9-_]+)/i.exec(ev.summary);
      if (m) return m[1];
    }
  }
  return null;
}

function validateRunAgainstTask(task, { runId, linkedTaskId, posts }) {
  const issues = [];
  if (task.run_id !== runId) issues.push(`Run ID ${runId} không khớp Run ID được giao ${task.run_id}.`);
  if (!linkedTaskId || task.task_id !== linkedTaskId) issues.push('Task ID trong brief/nhật ký không khớp nhiệm vụ được giao.');
  const requestedPages = new Set(task.page_ids ?? []);
  const actualPages = new Set(posts.map((post) => post.page_id));
  if (requestedPages.size !== actualPages.size || [...actualPages].some((id) => !requestedPages.has(id))) {
    issues.push('Fanpage đích không khớp phạm vi nhiệm vụ.');
  }
  if (posts.length !== Number(task.post_count)) {
    issues.push(`Số bài đầu ra ${posts.length} không khớp ${task.post_count} bài được yêu cầu.`);
  }
  const start = task.date_from;
  const end = task.date_to;
  if (posts.some((post) => {
    const date = String(post.proposed_at ?? '').slice(0, 10);
    return date < start || date > end;
  })) issues.push('Có bài nằm ngoài phạm vi ngày của nhiệm vụ.');
  if (posts.some((post) => {
    const topics = new Set(task.topics_by_page?.[post.page_id] ?? task.topics ?? []);
    return !topics.has(post.topic);
  })) issues.push('Có bài dùng chủ đề ngoài danh sách nhiệm vụ của Fanpage.');
  if (posts.some((post) => post.status === 'blocked')) issues.push('Có bài bị blocked nên nhiệm vụ chưa hoàn thành toàn bộ.');

  for (const format of task.formats ?? []) {
    if (format === 'poster' && posts.some((post) => !post.visual || post.visual.kind === 'none')) {
      issues.push('Thiếu poster/visual cho ít nhất một bài theo yêu cầu.');
    }
    if (format === 'video_script' && posts.some((post) => !post.video_script_path)) {
      issues.push('Thiếu kịch bản video cho ít nhất một bài theo yêu cầu.');
    }
  }
  return issues;
}

function listRunMediaFiles(runDir, runId, posts) {
  const items = [];
  const postByAsset = new Map();
  const postByScript = new Map();
  for (const p of posts) {
    if (p.visual?.asset_path) postByAsset.set(p.visual.asset_path, p);
    if (p.video_script_path) postByScript.set(p.video_script_path, p);
  }

  const assetsDir = path.join(runDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const name of fs.readdirSync(assetsDir).sort()) {
      const fullPath = path.join(assetsDir, name);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.webp', '.svg', '.html'].includes(ext)) continue;
      const relPath = `assets/${name}`;
      const linkedPost = postByAsset.get(relPath);
      const dimensions = ext === '.png' ? readPngDimensions(fullPath) : null;
      items.push({
        id: `v1::${runId}::${relPath}`,
        source_origin: 'v1_output',
        run_id: runId,
        task_id: null,
        page_id: linkedPost?.page_id ?? posts[0]?.page_id ?? null,
        post_uid: linkedPost ? `${runId}::${linkedPost.id}` : null,
        category: 'poster',
        format_type: ext.slice(1),
        title: name,
        storage_root: 'output',
        relative_path: `${runId}/${relPath}`,
        size_bytes: stat.size,
        dimensions,
        is_rendered_video: false,
        is_script_only: false,
        rights_status: 'needs_check',
        generation_method: linkedPost?.visual?.generation_method ?? null,
        source_attribution: linkedPost?.visual?.generation_method === 'poster_template_studio'
          ? 'Poster PNG render từ Poster Template Studio cục bộ; không phải ảnh AI tạo sinh.'
          : `Sinh từ V1 run ${runId} (không dùng logo/ảnh bản quyền)`,
        created_at: stat.mtime.toISOString()
      });
    }
  }

  const scriptsDir = path.join(runDir, 'video-scripts');
  if (fs.existsSync(scriptsDir)) {
    for (const name of fs.readdirSync(scriptsDir).sort()) {
      const fullPath = path.join(scriptsDir, name);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      if (ext !== '.md') continue;
      const relPath = `video-scripts/${name}`;
      const linkedPost = postByScript.get(relPath);
      items.push({
        id: `v1::${runId}::${relPath}`,
        source_origin: 'v1_output',
        run_id: runId,
        task_id: null,
        page_id: linkedPost?.page_id ?? posts[0]?.page_id ?? null,
        post_uid: linkedPost ? `${runId}::${linkedPost.id}` : null,
        category: 'video_script',
        format_type: 'md',
        title: `${name} (Kịch bản Markdown — chưa dựng video)`,
        storage_root: 'output',
        relative_path: `${runId}/${relPath}`,
        size_bytes: stat.size,
        dimensions: null,
        is_rendered_video: false,
        is_script_only: true,
        rights_status: 'needs_check',
        source_attribution: `Kịch bản video V1 run ${runId} (Vy — Video Creator)`,
        created_at: stat.mtime.toISOString()
      });
    }
  }

  return items;
}

export async function syncV1ToRepository({ workspaceRoot, repository }) {
  const outputDir = path.join(workspaceRoot, 'output');
  const fanpagesDir = path.join(workspaceRoot, 'knowledge', 'fanpages');
  const topicsPath = path.join(workspaceRoot, 'knowledge', 'topics.json');
  const fanpagesMap = loadFanpages(fanpagesDir);
  const topicsList = readTopics(workspaceRoot);
  const topicLabelByCode = new Map(topicsList.map((t) => [t.code, t.label]));

  const state = await repository.getState();
  const existingPostByUid = new Map(state.posts.map((p) => [p.uid, p]));
  const existingMediaById = new Map(state.media.map((m) => [m.id, m]));
  const existingRunById = new Map(state.runs.map((r) => [r.run_id, r]));

  const report = {
    synced_at: nowVietnamIso(),
    fanpages_count: fanpagesMap.size,
    scanned_runs: 0,
    imported_runs: [],
    rejected_runs: [],
    posts_added: 0,
    posts_updated: 0,
    posts_unchanged: 0,
    approvals_invalidated: 0,
    media_added: 0,
    media_updated: 0,
    activity_events_synced: 0,
    historical_runs_reused: [],
    tasks_completed: [],
    tasks_partially_completed: []
  };

  if (!fs.existsSync(outputDir)) {
    await repository.appendSyncLog(report);
    return report;
  }

  const runDirs = fs
    .readdirSync(outputDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const nextPostsMap = new Map(state.posts.map((p) => [p.uid, p]));
  const nextMediaMap = new Map(state.media.map((m) => [m.id, m]));
  const nextRunsMap = new Map(state.runs.map((r) => [r.run_id, r]));
  let nextActivityEvents = [...state.activity_events];
  const nextTasks = [...state.tasks];
  const nextJobs = [...(state.jobs ?? [])];

  for (const runId of runDirs) {
    report.scanned_runs += 1;
    const runPath = path.join(outputDir, runId);
    const postsPath = path.join(runPath, 'posts.json');
    const sourcesPath = path.join(runPath, 'sources.json');
    const activityPath = path.join(runPath, 'activity.jsonl');

    if (!fs.existsSync(postsPath)) {
      report.rejected_runs.push({
        run_id: runId,
        errors: ['Thiếu file posts.json trong thư mục run']
      });
      continue;
    }

    const runErrors = [];
    let rawPosts = [];
    try {
      rawPosts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
      if (!Array.isArray(rawPosts)) runErrors.push('posts.json: nội dung gốc phải là mảng bài viết.');
    } catch (err) {
      runErrors.push(`posts.json: ${err.message}`);
    }

    const previousPosts = state.posts.filter((post) => post.run_id === runId);
    const knownHistoricalSnapshot = existingRunById.has(runId)
      && previousPosts.length === rawPosts.length
      && rawPosts.every((post) => {
        const previous = existingPostByUid.get(`${runId}::${post.id}`);
        if (!previous) return false;
        return previous.v1_snapshot_hash === sha256Json({
          caption: post.caption,
          visual: post.visual,
          video_script_path: post.video_script_path,
          status: post.status,
          blocked_reason: post.blocked_reason
        });
      });

    let postsValidation;
    if (knownHistoricalSnapshot) {
      postsValidation = { ok: true, errors: [] };
      report.historical_runs_reused.push(runId);
    } else if (runErrors.length === 0) {
      try {
        postsValidation = validatePosts(postsPath, {
          rootDir: workspaceRoot,
          fanpagesDir,
          topicsPath,
          outputDir,
          sourcesPath
        });
        if (!postsValidation.ok) runErrors.push(...postsValidation.errors);
      } catch (err) {
        runErrors.push(`posts.json: ${err.message}`);
      }
    }

    let sourcesData = [];
    if (fs.existsSync(sourcesPath)) {
      try {
        const parsedSources = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
        if (parsedSources.run_id && parsedSources.run_id !== runId) {
          runErrors.push(`sources.json: run_id "${parsedSources.run_id}" không khớp thư mục "${runId}"`);
        }
        sourcesData = Array.isArray(parsedSources) ? parsedSources : (parsedSources.sources ?? []);
      } catch (err) {
        runErrors.push(`sources.json: ${err.message}`);
      }
    }

    let activityLines = [];
    if (fs.existsSync(activityPath)) {
      const actRes = validateActivityLog(activityPath);
      if (!actRes.ok) {
        runErrors.push(...actRes.errors.map((e) => `activity.jsonl: ${e}`));
      } else {
        activityLines = fs
          .readFileSync(activityPath, 'utf8')
          .trim()
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => JSON.parse(line));
        const mismatched = activityLines.find((ev) => ev.run_id !== runId);
        if (mismatched) {
          runErrors.push(`activity.jsonl: có sự kiện mang run_id "${mismatched.run_id}" khác "${runId}"`);
        }
      }
    }

    if (runErrors.length > 0) {
      report.rejected_runs.push({ run_id: runId, errors: runErrors });
      continue;
    }

    const briefMd = readOptionalText(path.join(runPath, 'brief.md'));
    const researchMd = readOptionalText(path.join(runPath, 'research.md'));
    const calendarMd = readOptionalText(path.join(runPath, 'calendar.md'));
    const reviewMd = readOptionalText(path.join(runPath, 'review.md'));
    const reportMd = readOptionalText(path.join(runPath, 'report.md'));
    const linkedTaskId = extractTaskIdFromRun(briefMd, activityLines);

    const sourcesById = new Map(sourcesData.map((s) => [s.id, s]));

    nextRunsMap.set(runId, {
      ...(existingRunById.get(runId) ?? {}),
      run_id: runId,
      task_id: linkedTaskId,
      synced_at: report.synced_at,
      post_count: rawPosts.length,
      sources: sourcesData,
      brief_md: briefMd,
      research_md: researchMd,
      calendar_md: calendarMd,
      review_md: reviewMd,
      report_md: reportMd
    });

    for (const post of rawPosts) {
      const uid = `${runId}::${post.id}`;
      const existing = existingPostByUid.get(uid);
      const fanpage = fanpagesMap.get(post.page_id);
      const v1SnapshotHash = sha256Json({
        caption: post.caption,
        visual: post.visual,
        video_script_path: post.video_script_path,
        status: post.status,
        blocked_reason: post.blocked_reason
      });

      const resolvedSources = (post.source_ids ?? []).map((sid) => sourcesById.get(sid)).filter(Boolean);
      const topicLabel = topicLabelByCode.get(post.topic) ?? post.topic;

      if (!existing) {
        const record = {
          uid,
          post_id: post.id,
          run_id: runId,
          task_id: linkedTaskId,
          page_id: post.page_id,
          page_name: fanpage?.name ?? post.page_id,
          topic: post.topic,
          topic_label: topicLabel,
          content_type: post.content_type,
          content_category_code: post.content_category_code ?? null,
          v1_status: post.status,
          v2_status: post.status, // Never auto-approve on import
          blocked_reason: post.blocked_reason ?? null,
          original_proposed_at: post.proposed_at,
          scheduled_at: post.proposed_at,
          original_caption: post.caption,
          edited_caption: null,
          source_ids: post.source_ids ?? [],
          sources: resolvedSources,
          v1_visual: post.visual,
          override_asset_id: null,
          override_asset_path: null,
          v1_video_script_path: post.video_script_path,
          v1_snapshot_hash: v1SnapshotHash,
          approved_at: null,
          approved_hash: null,
          requires_rereview: false,
          revision_note: null,
          rejection_reason: null,
          synced_at: report.synced_at,
          history: [
            {
              at: report.synced_at,
              action: 'synced_from_v1',
              status: post.status,
              note: `Nhập từ output/${runId}/posts.json`
            }
          ]
        };
        nextPostsMap.set(uid, record);
        report.posts_added += 1;
      } else {
        const updated = {
          ...existing,
          task_id: existing.task_id ?? linkedTaskId,
          page_name: fanpage?.name ?? post.page_id,
          topic: post.topic,
          topic_label: topicLabel,
          content_type: post.content_type,
          content_category_code: post.content_category_code ?? null,
          v1_status: post.status,
          blocked_reason: post.blocked_reason ?? existing.blocked_reason,
          original_proposed_at: post.proposed_at,
          original_caption: post.caption,
          source_ids: post.source_ids ?? [],
          sources: resolvedSources,
          v1_visual: post.visual,
          v1_video_script_path: post.video_script_path,
          synced_at: report.synced_at
        };

        // If V1 source changed underneath an already-approved V2 post (when user didn't override caption), invalidate approval
        if (existing.v1_snapshot_hash !== v1SnapshotHash) {
          updated.v1_snapshot_hash = v1SnapshotHash;
          if (existing.v2_status === 'approved') {
            updated.v2_status = 'revision_requested';
            updated.approved_at = null;
            updated.approved_hash = null;
            updated.requires_rereview = true;
            updated.history = [
              ...(existing.history ?? []),
              {
                at: report.synced_at,
                action: 'approval_invalidated_on_v1_change',
                status: 'revision_requested',
                note: 'Nguồn V1 thay đổi sau khi duyệt; cần kiểm duyệt lại.'
              }
            ];
            report.approvals_invalidated += 1;
          } else if (existing.v2_status === existing.v1_status) {
            updated.v2_status = post.status;
          }
          report.posts_updated += 1;
        } else {
          report.posts_unchanged += 1;
        }

        nextPostsMap.set(uid, updated);
      }
    }

    // Sync media & video scripts idempotently
    const discoveredMedia = listRunMediaFiles(runPath, runId, rawPosts);
    for (const item of discoveredMedia) {
      item.task_id = linkedTaskId;
      const prev = existingMediaById.get(item.id);
      if (!prev) {
        nextMediaMap.set(item.id, item);
        report.media_added += 1;
      } else {
        nextMediaMap.set(item.id, {
          ...item,
          rights_status: prev.rights_status ?? item.rights_status,
          source_attribution: prev.source_attribution ?? item.source_attribution,
          category: prev.category ?? item.category
        });
        report.media_updated += 1;
      }
    }

    // Replace activity events only for this run_id idempotently
    nextActivityEvents = [
      ...nextActivityEvents.filter((ev) => ev.run_id !== runId),
      ...activityLines.map((ev, index) => ({
        ...ev,
        event_uid: `${runId}::${index + 1}::${ev.task_id}::${ev.status}`
      }))
    ];
    report.activity_events_synced += activityLines.length;

    // Only reconcile a generated run when every identity and requested dimension agrees.
    const matchingTaskIndex = nextTasks.findIndex((task) => task.task_id === linkedTaskId);
    if (matchingTaskIndex >= 0) {
      const task = nextTasks[matchingTaskIndex];
      const hasCancelledJob = nextJobs.some((job) => job.task_id === task.task_id && job.status === 'cancelled');
      if (task.status !== 'cancelled' && !hasCancelledJob) {
        const taskIssues = validateRunAgainstTask(task, { runId, linkedTaskId, posts: rawPosts });
        const isComplete = taskIssues.length === 0;
        nextTasks[matchingTaskIndex] = {
          ...task,
          status: isComplete ? 'completed' : 'partially_completed',
          latest_job_status: isComplete ? 'completed' : 'partially_completed',
          linked_run_id: runId,
          completed_at: isComplete ? report.synced_at : null,
          validated_post_count: rawPosts.filter((post) => post.status !== 'blocked').length,
          blocked_post_count: rawPosts.filter((post) => post.status === 'blocked').length,
          reconciliation_issues: taskIssues
        };
        if (isComplete) report.tasks_completed.push(task.task_id);
        else report.tasks_partially_completed.push({ task_id: task.task_id, run_id: runId, issues: taskIssues });

        for (let i = 0; i < nextJobs.length; i++) {
          const job = nextJobs[i];
          if (job.task_id !== task.task_id || job.run_id !== runId || job.status === 'cancelled') continue;
          nextJobs[i] = {
            ...job,
            status: isComplete ? 'completed' : 'partially_completed',
            finished_at: report.synced_at,
            error: isComplete ? null : taskIssues.join('; '),
            error_code: isComplete ? null : 'TASK_OUTPUT_PARTIAL'
          };
        }
      }
    }

    report.imported_runs.push(runId);
  }

  await repository.saveState({
    ...state,
    runs: [...nextRunsMap.values()],
    posts: [...nextPostsMap.values()],
    media: [...nextMediaMap.values()],
    activity_events: nextActivityEvents,
    tasks: nextTasks,
    jobs: nextJobs
  });
  await repository.appendSyncLog(report);

  return report;
}
