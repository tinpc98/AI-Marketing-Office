import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { computeEffectiveContentHash } from '../src/services/v1SyncService.js';
import { initialRunActivity } from './v21-fixture.mjs';

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeIsolatedWorkspace() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-v2-api-'));
  const workspaceRoot = path.join(tmp, 'workspace');
  const dataDir = path.join(tmp, 'data');

  fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'fanpages'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'templates'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, '.agents', 'skills'), { recursive: true });
  const outputDir = path.join(workspaceRoot, 'output');
  const runDir = path.join(outputDir, 'run-20261210-v1');
  fs.mkdirSync(path.join(runDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(runDir, 'video-scripts'), { recursive: true });

  // Copy source-controlled test fixtures rather than ignored user output.
  fs.cpSync(path.join(REAL_ROOT, '.agents', 'skills'), path.join(workspaceRoot, '.agents', 'skills'), { recursive: true });
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'topics.json'), path.join(workspaceRoot, 'knowledge', 'topics.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'content-categories.json'), path.join(workspaceRoot, 'knowledge', 'content-categories.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'templates', 'fanpage.json'), path.join(workspaceRoot, 'knowledge', 'templates', 'fanpage.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'fanpages', 'fpt-football.json'), path.join(workspaceRoot, 'knowledge', 'fanpages', 'fpt-football.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'BackEnd', 'test', 'v21-initial-run.posts.json'), path.join(runDir, 'posts.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'BackEnd', 'test', 'v21-initial-run.sources.json'), path.join(runDir, 'sources.json'));
  fs.writeFileSync(path.join(runDir, 'assets', 'post-20261210-01.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(path.join(runDir, 'assets', 'post-20261210-02.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(path.join(runDir, 'assets', 'post-20261210-03.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(path.join(runDir, 'video-scripts', 'video-20261210-02.md'), '# Kịch bản fixture\n\nNội dung test cục bộ.\n', 'utf8');
  fs.writeFileSync(path.join(runDir, 'activity.jsonl'), initialRunActivity().map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');
  updateFixtureHotline(workspaceRoot);

  return { tmp, workspaceRoot, dataDir };
}

function updateFixtureHotline(workspaceRoot) {
  const runDir = path.join(workspaceRoot, 'output', 'run-20261210-v1');
  const postsPath = path.join(runDir, 'posts.json');
  const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
  for (const post of posts) {
    post.caption = post.caption.replaceAll('0342/582.999', '0342.582.999');
    post.visual.description = post.visual.description.replaceAll('0342/582.999', '0342.582.999');
  }
  fs.writeFileSync(postsPath, JSON.stringify(posts, null, 2), 'utf8');
}

async function startTestServer(sandbox, autoSyncOnStartup = false, appOptions = {}) {
  const { app, repository } = await createApp({
    workspaceRoot: sandbox.workspaceRoot,
    dataDir: sandbox.dataDir,
    autoSyncOnStartup,
    ...appOptions
  });
  const server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { server, baseUrl, repository };
}

test('Backend keeps localhost defaults and can allow only an explicitly configured HTTPS reverse-proxy host/origin', async () => {
  const sb = makeIsolatedWorkspace();
  const srv = await startTestServer(sb, false, {
    allowedHosts: ['marketing.example.test'],
    allowedOrigins: ['https://marketing.example.test']
  });
  try {
    const response = await fetch(`${srv.baseUrl}/api/publication/status`, {
      headers: { Host: 'marketing.example.test', Origin: 'https://marketing.example.test' }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), 'https://marketing.example.test');

    const wrongOrigin = await fetch(`${srv.baseUrl}/api/publication/status`, {
      headers: { Host: 'marketing.example.test', Origin: 'https://untrusted.example.test' }
    });
    assert.equal(wrongOrigin.status, 403);

    const wrongHostStatus = await new Promise((resolve, reject) => {
      const request = http.get({
        hostname: '127.0.0.1',
        port: new URL(srv.baseUrl).port,
        path: '/api/publication/status',
        headers: { Host: 'untrusted.example.test', Origin: 'https://marketing.example.test' }
      }, (response) => resolve(response.statusCode));
      request.once('error', reject);
    });
    assert.equal(wrongHostStatus, 403);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Backend rejects non-local Host headers when reverse-proxy allowlists are not configured', async () => {
  const sb = makeIsolatedWorkspace();
  const srv = await startTestServer(sb);
  try {
    const status = await new Promise((resolve, reject) => {
      const request = http.get({
        hostname: '127.0.0.1',
        port: new URL(srv.baseUrl).port,
        path: '/api/health',
        headers: { Host: 'marketing.example.test' }
      }, (response) => resolve(response.statusCode));
      request.once('error', reject);
    });
    assert.equal(status, 403);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Poster PNG endpoint returns a rendered image buffer with safe response headers', async () => {
  const sb = makeIsolatedWorkspace();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const srv = await startTestServer(sb, false, {
    posterPngRenderer: async (svg) => {
      assert.match(svg, /font-family="Noto Sans, Arial, sans-serif"/);
      return png;
    }
  });
  try {
    const response = await fetch(`${srv.baseUrl}/api/poster-templates/render-png`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_code: 'brand-general', size_code: 'square', title: 'Tiếng Việt' })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /image\/png/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Poster save endpoint writes PNG to Media Library, attaches it, and invalidates an old approval', async () => {
  const sb = makeIsolatedWorkspace();
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(1080, 16);
  png.writeUInt32BE(1080, 20);
  const srv = await startTestServer(sb, true, { posterPngRenderer: async () => png });
  try {
    const state = await srv.repository.getState();
    const post = state.posts.find((item) => item.uid === 'run-20261210-v1::post-20261210-01');
    post.v2_status = 'approved';
    post.approved_at = new Date().toISOString();
    post.approved_hash = computeEffectiveContentHash(post, { workspaceRoot: sb.workspaceRoot, dataDir: sb.dataDir, mediaList: state.media });
    await srv.repository.saveState(state);

    const response = await apiJson(srv.baseUrl, '/api/poster-templates/save-png', {
      method: 'POST',
      body: JSON.stringify({ template_code: 'brand-general', size_code: 'square', title: 'Poster tiếng Việt', post_uid: post.uid })
    });
    assert.equal(response.status, 201, JSON.stringify(response.data));
    assert.equal(response.data.media.category, 'poster');
    assert.equal(response.data.media.rights_status, 'needs_check');
    assert.equal(response.data.post.override_asset_id, response.data.media.id);
    assert.equal(response.data.post.v2_status, 'revision_requested');
    assert.equal(response.data.post.approved_hash, null);
    assert.equal(fs.existsSync(path.join(sb.dataDir, 'uploads', response.data.media.relative_path)), true);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Calendar bulk scheduling requires approval and a current approved hash', async () => {
  const sb = makeIsolatedWorkspace();
  const fanpagePath = path.join(sb.workspaceRoot, 'knowledge', 'fanpages', 'fpt-football.json');
  const fanpage = JSON.parse(fs.readFileSync(fanpagePath, 'utf8'));
  fanpage.status = 'active';
  fs.writeFileSync(fanpagePath, JSON.stringify(fanpage, null, 2), 'utf8');
  const srv = await startTestServer(sb, true);
  try {
    const postUid = 'run-20261210-v1::post-20261210-02';
    const before = await srv.repository.getState();
    const post = before.posts.find((item) => item.uid === postUid);
    const notApproved = await apiJson(srv.baseUrl, '/api/calendar/schedule-batch', {
      method: 'PATCH',
      body: JSON.stringify({ uids: [postUid], starts_at: '2026-12-30T09:00:00+07:00', interval_minutes: 60 })
    });
    assert.equal(notApproved.status, 409);

    post.v2_status = 'approved';
    post.review_checklist = {
      category: 'evergreen', conflict_detected: false, verified_content_matches_source: true, notes: 'Review passed',
      items: { brand_tone: 'pass', formatting_and_footer: 'pass', asset_rights: 'pass' }
    };
    const attachedIds = Array.isArray(post.override_asset_ids) && post.override_asset_ids.length
      ? post.override_asset_ids
      : post.override_asset_id ? [post.override_asset_id] : [];
    const attachedMedia = before.media.filter((item) => attachedIds.length
      ? attachedIds.includes(item.id)
      : item.post_uid === post.uid);
    for (const media of attachedMedia) media.rights_status = 'verified';
    post.approved_hash = computeEffectiveContentHash(post, { workspaceRoot: sb.workspaceRoot, dataDir: sb.dataDir, mediaList: before.media });
    post.approved_at = new Date().toISOString();
    await srv.repository.saveState(before);

    const scheduled = await apiJson(srv.baseUrl, '/api/calendar/schedule-batch', {
      method: 'PATCH',
      body: JSON.stringify({ uids: [postUid], starts_at: '2026-12-30T09:00:00+07:00', interval_minutes: 60 })
    });
    assert.equal(scheduled.status, 200, JSON.stringify(scheduled.data));
    assert.equal(scheduled.data.scheduled_count, 1);
    assert.equal(scheduled.data.posts[0].publication.status, 'scheduled');
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

async function apiJson(baseUrl, pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {})
    }
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('BackEnd V2 full integration: fanpages, tasks, V1 sync, idempotency, approval invalidation, calendar, media security & persistence', async () => {
  const sb = makeIsolatedWorkspace();
  let srvObj = await startTestServer(sb);

  try {
    // 1. Health & Team & Settings
    const health = await apiJson(srvObj.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.facebook_connected, false);
    assert.equal(health.data.ai_api_enabled, false);

    const team = await apiJson(srvObj.baseUrl, '/api/team');
    assert.equal(team.status, 200);
    assert.equal(team.data.staff.length, 7);
    assert.equal(team.data.staff[0].status_info.code, 'no_tasks');

    // 2. Add & Clone & Edit & Disable Fanpage (isolated multi-fanpage separation)
    const createdPage = await apiJson(srvObj.baseUrl, '/api/fanpages', {
      method: 'POST',
      body: JSON.stringify({
        id: 'fpt-tech-test',
        name: 'FPT Tech Test Page',
        status: 'active',
        topics: [{ code: 'technology', label: 'Công nghệ' }, { code: 'fpt-internet', label: 'Internet FPT' }],
        formatting_rules: { forbid_markdown_bold: false, hashtags_before_footer: true, max_hashtags: 3 },
        footer: { text: 'FPT Tech Hotline 0900/000.000', scope: ['technology'] },
        brand_colors: { primary: '#0284C7', secondary: '#FFFFFF', verified: true }
      })
    });
    assert.equal(createdPage.status, 201);
    assert.equal(createdPage.data.fanpage.formatting_rules.forbid_markdown_bold, false);

    const cloned = await apiJson(srvObj.baseUrl, '/api/fanpages/fpt-football/clone', {
      method: 'POST',
      body: JSON.stringify({ id: 'fpt-football-north', name: 'FPT Football Miền Bắc' })
    });
    assert.equal(cloned.status, 201);
    assert.equal(cloned.data.fanpage.name_verified, false);

    const disabled = await apiJson(srvObj.baseUrl, '/api/fanpages/fpt-football-north/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'inactive' })
    });
    assert.equal(disabled.status, 200);
    assert.equal(disabled.data.fanpage.status, 'inactive');

    // 3. Create Marketing Task (multi-page) & Copy Prompt
    const taskRes = await apiJson(srvObj.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Chiến dịch kiểm thử đa fanpage',
        page_ids: ['fpt-football', 'fpt-tech-test'],
        goal: 'Tăng tương tác cuối tuần',
        topics_by_page: { 'fpt-football': ['football'], 'fpt-tech-test': ['technology'] },
        post_count: 4,
        date_from: '2026-12-12',
        date_to: '2026-12-13',
        formats: ['caption', 'poster']
      })
    });
    assert.equal(taskRes.status, 201);
    assert.ok(taskRes.data.task.prompt_text.includes('fpt-football'));
    assert.ok(taskRes.data.task.prompt_text.includes('fpt-tech-test'));
    assert.equal(taskRes.data.task.status, 'created');

    const copiedRes = await apiJson(srvObj.baseUrl, `/api/tasks/${taskRes.data.task.task_id}/prompt-copied`, { method: 'POST' });
    assert.equal(copiedRes.status, 200);
    assert.equal(copiedRes.data.task.status, 'prompt_copied');

    // 4. Add an INVALID run alongside valid run-20261210-v1 to verify sync rejects invalid schema
    const badRunDir = path.join(sb.workspaceRoot, 'output', 'run-bad-schema');
    fs.mkdirSync(badRunDir, { recursive: true });
    fs.writeFileSync(
      path.join(badRunDir, 'posts.json'),
      JSON.stringify([
        {
          id: 'bad-01',
          page_id: 'fpt-football',
          topic: 'football',
          content_type: 'news',
          proposed_at: '2026-02-30T10:00:00+07:00',
          caption: 'Tin không có nguồn\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
          source_ids: [],
          status: 'ready_for_review',
          blocked_reason: null,
          visual: { kind: 'none', description: '', asset_path: null },
          video_script_path: null
        }
      ])
    );

    const sync1 = await apiJson(srvObj.baseUrl, '/api/sync/v1', { method: 'POST' });
    assert.equal(sync1.status, 200);
    assert.deepEqual(sync1.data.report.imported_runs, ['run-20261210-v1']);
    assert.equal(sync1.data.report.rejected_runs.length, 1);
    assert.equal(sync1.data.report.rejected_runs[0].run_id, 'run-bad-schema');
    assert.equal(sync1.data.report.posts_added, 3);

    // Re-sync idempotency check (must NOT duplicate records!)
    const sync2 = await apiJson(srvObj.baseUrl, '/api/sync/v1', { method: 'POST' });
    assert.equal(sync2.status, 200);
    assert.equal(sync2.data.report.posts_added, 0);
    assert.equal(sync2.data.report.posts_unchanged, 3);

    const postsList = await apiJson(srvObj.baseUrl, '/api/posts');
    assert.equal(postsList.data.posts.length, 3);

    // 5. Team activity reflects 15 real synced events
    const teamAfterSync = await apiJson(srvObj.baseUrl, '/api/team');
    assert.equal(teamAfterSync.data.staff[0].status_info.code, 'completed');
    assert.equal(teamAfterSync.data.staff[0].completed_count, 2);

    // 6. Approve ready_for_review post, then edit caption -> approval MUST be invalidated!
    const targetUid = encodeURIComponent('run-20261210-v1::post-20261210-02');
    const incompleteApproval = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/approve`, { method: 'POST' });
    assert.equal(incompleteApproval.status, 400);
    assert.match(incompleteApproval.data.error, /Checklist/);
    const incompleteBatchApproval = await apiJson(srvObj.baseUrl, '/api/posts/batch-approve', {
      method: 'POST',
      body: JSON.stringify({ uids: ['run-20261210-v1::post-20261210-02'] })
    });
    assert.equal(incompleteBatchApproval.data.approved.length, 0);
    assert.match(incompleteBatchApproval.data.skipped[0].reason, /checklist/i);

    const approvalState = await srvObj.repository.getState();
    const approvalPost = approvalState.posts.find((post) => post.uid === 'run-20261210-v1::post-20261210-02');
    const attachedIds = Array.isArray(approvalPost.override_asset_ids) && approvalPost.override_asset_ids.length
      ? approvalPost.override_asset_ids
      : approvalPost.override_asset_id ? [approvalPost.override_asset_id] : [];
    const attachedMedia = approvalState.media.filter((media) => attachedIds.length
      ? attachedIds.includes(media.id)
      : media.post_uid === approvalPost.uid);
    for (const media of attachedMedia) {
      const rightsUpdated = await apiJson(srvObj.baseUrl, `/api/media/${encodeURIComponent(media.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ rights_status: 'verified' })
      });
      assert.equal(rightsUpdated.data.media.rights_status, 'verified');
    }

    const checklist = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/review-checklist`, {
      method: 'POST',
      body: JSON.stringify({
        category: 'evergreen',
        conflict_detected: false,
        verified_content_matches_source: true,
        items: { brand_tone: 'pass', formatting_and_footer: 'pass', asset_rights: 'pass' }
      })
    });
    assert.equal(checklist.status, 200);

    const approveRes = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/approve`, { method: 'POST' });
    assert.equal(approveRes.status, 200, JSON.stringify(approveRes.data));
    assert.equal(approveRes.data.post.v2_status, 'approved');

    const editAfterApprove = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}`, {
      method: 'PATCH',
      body: JSON.stringify({
        edited_caption: 'Caption đã chỉnh sửa nhẹ sau khi duyệt!\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999'
      })
    });
    assert.equal(editAfterApprove.status, 200);
    assert.equal(editAfterApprove.data.post.v2_status, 'revision_requested');
    assert.equal(editAfterApprove.data.post.approved_at, null);
    assert.equal(editAfterApprove.data.post.requires_rereview, true);

    // Approving directly while revision_requested MUST be rejected (must re-review first!)
    const reApproveBlocked = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/approve`, { method: 'POST' });
    assert.equal(reApproveBlocked.status, 400);

    // Re-review then approve works
    const markReviewed = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/mark-reviewed`, { method: 'POST' });
    assert.equal(markReviewed.status, 200);
    assert.equal(markReviewed.data.post.v2_status, 'ready_for_review');

    const reApproveOk = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/approve`, { method: 'POST' });
    assert.equal(reApproveOk.status, 200);
    assert.equal(reApproveOk.data.post.v2_status, 'approved');

    const imagePath = path.join(sb.workspaceRoot, 'output', reApproveOk.data.post.effective_media.relative_path);
    const changedImageBytes = fs.readFileSync(imagePath);
    changedImageBytes[changedImageBytes.length - 1] ^= 0xff;
    fs.writeFileSync(imagePath, changedImageBytes);
    const scheduleAfterMediaChange = await apiJson(srvObj.baseUrl, `/api/posts/${targetUid}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduled_at: '2026-12-15T12:00:00+07:00' })
    });
    assert.equal(scheduleAfterMediaChange.status, 409);
    assert.equal(scheduleAfterMediaChange.data.post.v2_status, 'revision_requested');
    assert.equal(scheduleAfterMediaChange.data.post.approved_hash, null);

    // V1 posts.json must still remain completely untouched!
    const v1Raw = JSON.parse(fs.readFileSync(path.join(sb.workspaceRoot, 'output', 'run-20261210-v1', 'posts.json'), 'utf8'));
    assert.equal(v1Raw[1].status, 'ready_for_review');

    // 7. Reject approving a blocked post (add a valid blocked run and sync it)
    const blockedRunDir = path.join(sb.workspaceRoot, 'output', 'run-blocked-test');
    fs.mkdirSync(blockedRunDir, { recursive: true });
    fs.writeFileSync(
      path.join(blockedRunDir, 'posts.json'),
      JSON.stringify([
        {
          id: 'blk-01',
          page_id: 'fpt-football',
          topic: 'football',
          content_type: 'news',
          proposed_at: '2026-12-12T10:00:00+07:00',
          caption: '',
          source_ids: [],
          status: 'blocked',
          blocked_reason: 'Chưa xác minh được nguồn tin',
          visual: { kind: 'none', description: '', asset_path: null },
          video_script_path: null
        }
      ])
    );
    await apiJson(srvObj.baseUrl, '/api/sync/v1', { method: 'POST' });
    const blkUid = encodeURIComponent('run-blocked-test::blk-01');
    const blkApprove = await apiJson(srvObj.baseUrl, `/api/posts/${blkUid}/approve`, { method: 'POST' });
    assert.equal(blkApprove.status, 400);

    // 8. Media Library & Path traversal security
    const mediaList = await apiJson(srvObj.baseUrl, '/api/media');
    const pngItems = mediaList.data.media.filter((m) => m.format_type === 'png');
    const scriptItems = mediaList.data.media.filter((m) => m.category === 'video_script');
    assert.equal(pngItems.length, 3);
    assert.equal(scriptItems.length, 1);
    assert.equal(scriptItems[0].is_rendered_video, false);
    assert.equal(scriptItems[0].is_script_only, true);

    // Valid PNG download
    const pngFileRes = await fetch(`${srvObj.baseUrl}/api/media/${encodeURIComponent(pngItems[0].id)}/file`);
    assert.equal(pngFileRes.status, 200);

    // Path traversal blocked!
    const traversalRes = await fetch(`${srvObj.baseUrl}/api/media/inspect?root=output&path=../AGENTS.md`);
    assert.equal(traversalRes.status, 403);
    const traversalRes2 = await fetch(`${srvObj.baseUrl}/api/media/inspect?root=unknown&path=package.json`);
    assert.equal(traversalRes2.status, 403);

    // Upload a real test asset into uploads/
    const pngBytes = fs.readFileSync(path.join(sb.workspaceRoot, 'output', 'run-20261210-v1', 'assets', 'post-20261210-01.png'));
    const validForm = new FormData();
    validForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'test-logo.png');
    validForm.append('category', 'logo');
    validForm.append('page_id', 'fpt-tech-test');
    validForm.append('rights_status', 'verified');
    const uploadRes = await fetch(`${srvObj.baseUrl}/api/media/upload`, { method: 'POST', body: validForm });
    assert.equal(uploadRes.status, 201);

    const invalidForm = new FormData();
    invalidForm.append('file', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' }), 'fake.png');
    const invalidUploadRes = await fetch(`${srvObj.baseUrl}/api/media/upload`, { method: 'POST', body: invalidForm });
    assert.equal(invalidUploadRes.status, 415);

    const evilOriginRes = await fetch(`${srvObj.baseUrl}/api/health`, { headers: { Origin: 'https://example.invalid' } });
    assert.equal(evilOriginRes.status, 403);
    const evilHostStatus = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1',
        port: srvObj.server.address().port,
        path: '/api/health',
        headers: { Host: 'rebind.example.invalid' }
      }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(evilHostStatus, 403);

    // 9. Calendar reschedule and conflict rejection
    const schedRes = await apiJson(srvObj.baseUrl, `/api/posts/${encodeURIComponent('run-20261210-v1::post-20261210-01')}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduled_at: '2026-12-11T09:30:00+07:00' })
    });
    assert.equal(schedRes.status, 200, JSON.stringify(schedRes.data));
    const scheduleConflict = await apiJson(srvObj.baseUrl, `/api/posts/${encodeURIComponent('run-20261210-v1::post-20261210-01')}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduled_at: '2026-12-11T11:30:00+07:00' })
    });
    assert.equal(scheduleConflict.status, 409);
    const calRes = await apiJson(srvObj.baseUrl, '/api/calendar');
    assert.equal(calRes.status, 200);
    assert.equal(calRes.data.conflicts.length, 0);

    // 10. Persistence across server restart
    await new Promise((resolve) => srvObj.server.close(resolve));
    srvObj = await startTestServer(sb);
    const afterRestartPosts = await apiJson(srvObj.baseUrl, '/api/posts');
    const restartedPost2 = afterRestartPosts.data.posts.find((p) => p.uid === 'run-20261210-v1::post-20261210-02');
    assert.equal(restartedPost2.v2_status, 'revision_requested');
    assert.equal(restartedPost2.approved_hash, null);
    assert.ok(restartedPost2.edited_caption.includes('Caption đã chỉnh sửa'));

    const afterRestartTasks = await apiJson(srvObj.baseUrl, '/api/tasks');
    assert.equal(afterRestartTasks.data.tasks.length, 1);
  } finally {
    await new Promise((resolve) => srvObj.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});
