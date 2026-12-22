import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import {
  CodexCLIProvider,
  assertWithinSandboxRoot,
  sanitizeExecutionArguments
} from '../src/providers/CodexCLIProvider.js';
import { BaseAIProvider } from '../src/providers/BaseAIProvider.js';
import { analyzePostDuplicates, computeTextSimilarity } from '../src/services/dedupService.js';

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeSandbox() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-v21-'));
  const workspaceRoot = path.join(tmp, 'workspace');
  const dataDir = path.join(tmp, 'data');

  fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'fanpages'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'templates'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, '.agents', 'skills'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'workflows'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'output'), { recursive: true });

  fs.writeFileSync(path.join(workspaceRoot, 'AGENTS.md'), '# Rules\n', 'utf8');
  fs.writeFileSync(path.join(workspaceRoot, '.env'), 'SECRET_SHOULD_NOT_LEAK=123\n', 'utf8');
  fs.cpSync(path.join(REAL_ROOT, '.agents', 'skills'), path.join(workspaceRoot, '.agents', 'skills'), { recursive: true });
  fs.copyFileSync(path.join(REAL_ROOT, 'workflows', 'content-pipeline.md'), path.join(workspaceRoot, 'workflows', 'content-pipeline.md'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'topics.json'), path.join(workspaceRoot, 'knowledge', 'topics.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'templates', 'fanpage.json'), path.join(workspaceRoot, 'knowledge', 'templates', 'fanpage.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'fanpages', 'fpt-football.json'), path.join(workspaceRoot, 'knowledge', 'fanpages', 'fpt-football.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'scripts', 'check.mjs'), path.join(workspaceRoot, 'scripts', 'check.mjs'));
  fs.copyFileSync(path.join(REAL_ROOT, 'scripts', 'log-activity.mjs'), path.join(workspaceRoot, 'scripts', 'log-activity.mjs'));
  fs.cpSync(path.join(REAL_ROOT, 'output', 'run-20261210-v1'), path.join(workspaceRoot, 'output', 'run-20261210-v1'), { recursive: true });

  return { tmp, workspaceRoot, dataDir };
}

async function startServer(sb, opts = {}) {
  const { app, repository, aiExec } = await createApp({
    workspaceRoot: sb.workspaceRoot,
    dataDir: sb.dataDir,
    ...opts
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { server, baseUrl, repository, aiExec };
}

async function apiJson(baseUrl, pathname, options = {}) {
  const res = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) }
  });
  return { status: res.status, data: await res.json() };
}

test('CodexCLIProvider detects not installed, not logged in, rate limit, and blocks unsafe flags / escapes', async () => {
  const notInstalled = new CodexCLIProvider({ resolveCodexEntry: () => null });
  const h1 = await notInstalled.checkHealth();
  assert.equal(h1.installed, false);
  assert.equal(h1.ready, false);

  const notLoggedIn = new CodexCLIProvider({
    resolveCodexEntry: () => ({ executable: 'node', prefixArgs: ['codex.js'] }),
    runProbe: async (_exe, args) => {
      if (args.includes('--version')) return { code: 0, stdout: 'codex-cli 0.172.0', stderr: '' };
      return { code: 1, stdout: '', stderr: 'Not logged in' };
    }
  });
  const h2 = await notLoggedIn.checkHealth();
  assert.equal(h2.installed, true);
  assert.equal(h2.authenticated, false);
  assert.equal(h2.ready, false);

  // Command injection / unsafe flag protection
  assert.throws(() => sanitizeExecutionArguments(['exec', '--yolo']), /Forbidden unsafe Codex flag/);
  assert.throws(() => sanitizeExecutionArguments(['exec', 'danger-full-access']), /Forbidden unsafe Codex flag/);

  // Sandbox boundary check
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-sb-'));
  try {
    const sandboxesRoot = path.join(tmp, 'sandboxes');
    const inside = path.join(sandboxesRoot, 'job-01');
    const outside = path.join(tmp, 'outside');
    fs.mkdirSync(inside, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    assert.ok(assertWithinSandboxRoot(sandboxesRoot, inside));
    assert.throws(() => assertWithinSandboxRoot(sandboxesRoot, outside), /escapes allowed sandboxes root/);

    // Simulate rate limit during codex exec
    const rateLimitProvider = new CodexCLIProvider({
      resolveCodexEntry: () => ({ executable: 'node', prefixArgs: ['codex.js'] }),
      runProbe: async (_exe, args) => {
        if (args.includes('--version')) return { code: 0, stdout: 'codex-cli 0.172.0', stderr: '' };
        return { code: 0, stdout: '', stderr: 'Logged in using ChatGPT' };
      },
      spawnProcess: () => {
        const fakeChild = new EventEmitter();
        fakeChild.stdout = new EventEmitter();
        fakeChild.stderr = new EventEmitter();
        fakeChild.stdin = { write: () => {}, end: () => {} };
        fakeChild.kill = () => {};
        setImmediate(() => {
          fakeChild.stderr.emit('data', 'Error 429: usage limit reached for your ChatGPT plan');
          fakeChild.emit('close', 1);
        });
        return fakeChild;
      }
    });

    const execRes = await rateLimitProvider.executeJob({
      job: { job_id: 'job-01' },
      prompt: 'Test',
      sandboxDir: inside,
      sandboxesRoot: sandboxesRoot
    });
    assert.equal(execRes.ok, false);
    assert.equal(execRes.next_status, 'rate_limited');
    assert.equal(execRes.error_code, 'RATE_LIMITED');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('10 Fanpages CSV/JSON import, duplicate URL/ID checks, completeness, brand separation & batch campaign', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    // Generate 10 distinct fanpages for isolated multi-fanpage test
    const items = Array.from({ length: 10 }, (_, idx) => {
      const n = String(idx + 1).padStart(2, '0');
      return {
        id: `page-test-${n}`,
        name: `Fanpage Kiểm Thử ${n}`,
        group: idx < 5 ? 'Nhóm Bóng Đá' : 'Nhóm Viễn Thông',
        status: 'active',
        facebook_url: `https://facebook.com/page-test-${n}`,
        topics: [{ code: idx % 2 === 0 ? 'football' : 'fpt-internet', label: idx % 2 === 0 ? 'Bóng đá' : 'Internet FPT' }],
        formatting_rules: { forbid_markdown_bold: idx % 2 === 0, hashtags_before_footer: true, max_hashtags: 4 },
        footer: { text: `Hotline riêng ${n}: 0900/000.0${n}`, scope: 'all' },
        brand_colors: { primary: idx % 2 === 0 ? '#F37021' : '#0284C7', secondary: '#FFFFFF', verified: true }
      };
    });

    const impRes = await apiJson(srv.baseUrl, '/api/fanpages/import', {
      method: 'POST',
      body: JSON.stringify({ format: 'json', items })
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.data.imported_count, 10);
    assert.equal(impRes.data.rejected_count, 0);

    // Duplicate ID and duplicate URL must be rejected
    const dupRes = await apiJson(srv.baseUrl, '/api/fanpages/import', {
      method: 'POST',
      body: JSON.stringify({
        format: 'json',
        items: [
          { ...items[0], facebook_url: 'https://facebook.com/unique-new' },
          { ...items[1], id: 'brand-new-id', facebook_url: 'https://facebook.com/page-test-01/' }
        ]
      })
    });
    assert.equal(dupRes.data.imported_count, 0);
    assert.equal(dupRes.data.rejected_count, 2);

    // List all 11 pages (1 fpt-football + 10 imported), check brand separation & completeness
    const listRes = await apiJson(srv.baseUrl, '/api/fanpages');
    assert.equal(listRes.data.fanpages.length, 11);
    const p1 = listRes.data.fanpages.find((p) => p.id === 'page-test-01');
    const p2 = listRes.data.fanpages.find((p) => p.id === 'page-test-02');
    assert.notEqual(p1.footer.text, p2.footer.text);
    assert.ok(p1.completeness.score_percent < 100);
    assert.ok(p1.completeness.missing_fields.length > 0);

    // Batch update group
    const batchUpd = await apiJson(srv.baseUrl, '/api/fanpages/batch-update', {
      method: 'PATCH',
      body: JSON.stringify({ page_ids: ['page-test-01', 'page-test-02'], patch: { group: 'Chiến dịch Q4' } })
    });
    assert.equal(batchUpd.data.updated_count, 2);

    // Batch Campaign Planner: 10 pages × 3 posts/day × 7 days = 210 posts -> split into small batches (max 3/batch = 70 batches)
    const batchPlan = await apiJson(srv.baseUrl, '/api/campaigns/batch-plan', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Chiến dịch 10 Fanpage 7 ngày',
        page_ids: items.map((i) => i.id),
        posts_per_day: 3,
        days: 7,
        date_from: '2026-12-12',
        content_mix: { news: 30, evergreen: 40, promo: 30 },
        max_posts_per_batch: 3
      })
    });
    assert.equal(batchPlan.status, 201);
    assert.equal(batchPlan.data.total_planned_posts, 210);
    assert.equal(batchPlan.data.batches_created, 70);
    assert.equal(batchPlan.data.jobs[0].status, 'pending'); // Not auto-executed!
  } finally {
    await new Promise((r) => srv.server.close(r));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Execution Engine: JobQueue concurrency, cancel, restart recovery, sandbox isolation, no fake completion, feedback memory & dedup', async () => {
  const sb = makeSandbox();

  // Mock AI Provider strictly for unit tests (never exposed on real operational app)
  class MockTestProvider extends BaseAIProvider {
    constructor() {
      super({ id: 'mock_cli_test', name: 'Mock Test Provider', mode: 'cli' });
      this.active = new Map();
    }
    async checkHealth() {
      return { provider_id: this.id, name: this.name, mode: 'cli', installed: true, authenticated: true, ready: true };
    }
    async executeJob({ job, sandboxDir }) {
      // Verify sandbox isolation: .env must NOT exist inside sandboxDir!
      assert.equal(fs.existsSync(path.join(sandboxDir, '.env')), false);
      assert.equal(fs.existsSync(path.join(sandboxDir, 'knowledge', 'fanpages', 'fpt-football.json')), true);

      if (job.title.includes('SLOW_CANCEL')) {
        return await new Promise((resolve) => {
          this.active.set(job.job_id, () => resolve({ ok: false, next_status: 'cancelled', error_code: 'CANCELLED', message: 'Cancelled' }));
        });
      }
      if (job.title.includes('EMPTY_NO_OUTPUT')) {
        return { ok: true, next_status: 'validating', message: 'Did not write output' };
      }

      // Write valid V1 output into sandbox output/<run_id>/
      const runDir = path.join(sandboxDir, 'output', job.run_id);
      fs.mkdirSync(runDir, { recursive: true });
      fs.writeFileSync(
        path.join(runDir, 'posts.json'),
        JSON.stringify([
          {
            id: `gen-${job.job_id}`,
            page_id: 'fpt-football',
            topic: 'football',
            content_type: 'evergreen',
            proposed_at: '2026-12-13T18:00:00+07:00',
            caption: `Nội dung evergreen kiểm thử từ Mock Provider (${job.job_id})\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342/582.999`,
            source_ids: [],
            status: 'ready_for_review',
            blocked_reason: null,
            visual: { kind: 'brief', description: 'Poster cam FPT', asset_path: null },
            video_script_path: null
          }
        ]),
        'utf8'
      );
      return { ok: true, next_status: 'validating', message: 'Wrote valid output' };
    }
    async cancelJob(jobId) {
      const fn = this.active.get(jobId);
      if (fn) {
        fn();
        this.active.delete(jobId);
        return { ok: true };
      }
      return { ok: false };
    }
  }

  let srv = await startServer(sb, {
    customProviders: [new MockTestProvider()]
  });

  try {
    // 1. Chat assignment creates pending job without fake AI reply
    const chatRes = await apiJson(srv.baseUrl, '/api/chat-dispatch', {
      method: 'POST',
      body: JSON.stringify({
        request_text: 'Viết 1 bài tương tác bóng đá cho fpt-football',
        page_ids: ['fpt-football'],
        topics: ['football'],
        post_count: 1,
        provider_id: 'mock_cli_test',
        confirm_immediately: false
      })
    });
    assert.equal(chatRes.status, 201);
    assert.equal(chatRes.data.job.status, 'pending');

    // Confirm and run -> validates sandbox output -> imports into V2 -> completed!
    await apiJson(srv.baseUrl, `/api/jobs/${chatRes.data.job.job_id}/confirm`, { method: 'POST' });
    await new Promise((r) => setTimeout(r, 250));
    const jobsAfter1 = await apiJson(srv.baseUrl, '/api/jobs');
    const j1 = jobsAfter1.data.jobs.find((j) => j.job_id === chatRes.data.job.job_id);
    assert.equal(j1.status, 'completed');

    // 1b. Multi-job FIFO queue check (concurrency max 1, sequential completion)
    const qJobA = await apiJson(srv.baseUrl, '/api/jobs', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Queue Job A',
        page_ids: ['fpt-football'],
        goal: 'Queue test A',
        topics: ['football'],
        post_count: 1,
        provider_id: 'mock_cli_test'
      })
    });
    const qJobB = await apiJson(srv.baseUrl, '/api/jobs', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Queue Job B',
        page_ids: ['fpt-football'],
        goal: 'Queue test B',
        topics: ['football'],
        post_count: 1,
        provider_id: 'mock_cli_test'
      })
    });
    await apiJson(srv.baseUrl, `/api/jobs/${qJobA.data.job.job_id}/confirm`, { method: 'POST' });
    await apiJson(srv.baseUrl, `/api/jobs/${qJobB.data.job.job_id}/confirm`, { method: 'POST' });
    await new Promise((r) => setTimeout(r, 450));
    const qAfter = await apiJson(srv.baseUrl, '/api/jobs');
    assert.equal(qAfter.data.jobs.find((j) => j.job_id === qJobA.data.job.job_id).status, 'completed');
    assert.equal(qAfter.data.jobs.find((j) => j.job_id === qJobB.data.job.job_id).status, 'completed');

    // 1c. Reject mismatched Run ID in sources.json during sync
    const badRunIdDir = path.join(sb.workspaceRoot, 'output', 'run-mismatch-id');
    fs.mkdirSync(badRunIdDir, { recursive: true });
    fs.writeFileSync(
      path.join(badRunIdDir, 'sources.json'),
      JSON.stringify({ run_id: 'run-other-id', sources: [] })
    );
    fs.writeFileSync(
      path.join(badRunIdDir, 'posts.json'),
      JSON.stringify([
        {
          id: 'm-1',
          page_id: 'fpt-football',
          topic: 'football',
          content_type: 'evergreen',
          proposed_at: '2026-12-15T10:00:00+07:00',
          caption: 'Bài test mismatch run_id\n\nlắp wifi FPT liên hệ hotline 0342/582.999',
          source_ids: [],
          status: 'ready_for_review',
          blocked_reason: null,
          visual: { kind: 'none', description: '', asset_path: null },
          video_script_path: null
        }
      ])
    );
    const mismatchSync = await apiJson(srv.baseUrl, '/api/sync/v1', { method: 'POST' });
    assert.ok(mismatchSync.data.report.rejected_runs.some((r) => r.run_id === 'run-mismatch-id'));
    fs.rmSync(badRunIdDir, { recursive: true, force: true });

    // 2. Job without output must NOT be marked completed ("no fake completion")
    const noOutRes = await apiJson(srv.baseUrl, '/api/jobs', {
      method: 'POST',
      body: JSON.stringify({
        title: 'EMPTY_NO_OUTPUT',
        page_ids: ['fpt-football'],
        goal: 'Test missing output',
        topics: ['football'],
        post_count: 1,
        provider_id: 'mock_cli_test'
      })
    });
    await apiJson(srv.baseUrl, `/api/jobs/${noOutRes.data.job.job_id}/confirm`, { method: 'POST' });
    await new Promise((r) => setTimeout(r, 200));
    const jobsAfter2 = await apiJson(srv.baseUrl, '/api/jobs');
    const j2 = jobsAfter2.data.jobs.find((j) => j.job_id === noOutRes.data.job.job_id);
    assert.equal(j2.status, 'failed');
    assert.equal(j2.error_code, 'MISSING_OUTPUT');

    // 3. Cancel a running job cleanly
    const slowRes = await apiJson(srv.baseUrl, '/api/jobs', {
      method: 'POST',
      body: JSON.stringify({
        title: 'SLOW_CANCEL',
        page_ids: ['fpt-football'],
        goal: 'Test cancel',
        topics: ['football'],
        post_count: 1,
        provider_id: 'mock_cli_test'
      })
    });
    await apiJson(srv.baseUrl, `/api/jobs/${slowRes.data.job.job_id}/confirm`, { method: 'POST' });
    await new Promise((r) => setTimeout(r, 60));
    const cancelRes = await apiJson(srv.baseUrl, `/api/jobs/${slowRes.data.job.job_id}/cancel`, { method: 'POST' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.job.status, 'cancelled');

    // 4. Restart recovery: inject a queued/running job into DB -> restart server -> becomes interrupted!
    const stateBeforeRestart = await srv.repository.getState();
    stateBeforeRestart.jobs.unshift({
      job_id: 'JOB-SIM-RUNNING',
      task_id: 'MKT-SIM',
      run_id: 'run-sim-running',
      title: 'Interrupted test',
      page_ids: ['fpt-football'],
      provider_id: 'mock_cli_test',
      status: 'running'
    });
    await srv.repository.saveState(stateBeforeRestart);
    await new Promise((r) => srv.server.close(r));

    srv = await startServer(sb, { customProviders: [new MockTestProvider()] });
    const recoveredJobs = await apiJson(srv.baseUrl, '/api/jobs');
    const rec = recoveredJobs.data.jobs.find((j) => j.job_id === 'JOB-SIM-RUNNING');
    assert.equal(rec.status, 'interrupted');

    // 5. Feedback & Content Memory + Prompt injection without modifying Skills
    await apiJson(srv.baseUrl, '/api/sync/v1', { method: 'POST' });
    const postUid = encodeURIComponent('run-20261210-v1::post-20261210-02');
    const fbRes = await apiJson(srv.baseUrl, `/api/posts/${postUid}/feedback`, {
      method: 'POST',
      body: JSON.stringify({
        rating: 'favorite_sample',
        feedback_note: 'Giọng văn tự nhiên, tương tác rất tốt',
        save_as_example: true
      })
    });
    assert.equal(fbRes.status, 201);
    const memRes = await apiJson(srv.baseUrl, '/api/content-memory?page_id=fpt-football');
    assert.equal(memRes.data.examples.length, 1);

    // New task automatically includes favorite example in prompt_text!
    const taskWithMem = await apiJson(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Task học theo mẫu hay',
        page_ids: ['fpt-football'],
        goal: 'Viết evergreen mới',
        topics: ['football'],
        post_count: 1
      })
    });
    assert.equal(taskWithMem.status, 201);
    assert.ok(taskWithMem.data.task.prompt_text.includes('Mẫu bài được người dùng đánh giá tốt'));

    // 6. Reviewer checklist conflict automatically blocks news post and prevents approval
    const newsUid = encodeURIComponent('run-20261210-v1::post-20261210-01');
    const conflictRes = await apiJson(srv.baseUrl, `/api/posts/${newsUid}/review-checklist`, {
      method: 'POST',
      body: JSON.stringify({
        conflict_detected: true,
        notes: 'Phát hiện chênh lệch số liệu cần kiểm tra lại'
      })
    });
    assert.equal(conflictRes.status, 200);
    assert.equal(conflictRes.data.post.v2_status, 'blocked');
    const blockApprove = await apiJson(srv.baseUrl, `/api/posts/${newsUid}/approve`, { method: 'POST' });
    assert.equal(blockApprove.status, 400);

    // 7. Local lexical similarity & duplicate checker
    const sim = computeTextSimilarity(
      'Đêm nay xem bóng đá cùng gia đình qua wifi ổn định',
      'Đêm nay xem bóng đá cùng gia đình qua wifi mượt mà ổn định'
    );
    assert.ok(sim > 0.5);
    const dupIssues = analyzePostDuplicates({
      candidatePosts: [
        {
          uid: 'a::1',
          post_id: 'p1',
          page_id: 'fpt-football',
          topic: 'football',
          proposed_at: '2026-12-14T18:00:00+07:00',
          caption: 'Thức khuya xem bóng đá cùng hội bạn thân có gì vui? Bình luận ngay!'
        },
        {
          uid: 'b::2',
          post_id: 'p2',
          page_id: 'fpt-football',
          topic: 'football',
          proposed_at: '2026-12-14T20:00:00+07:00',
          caption: 'Thức khuya xem bóng đá cùng hội bạn thân có gì vui? Bình luận nhé!'
        }
      ]
    });
    assert.ok(dupIssues.some((i) => i.type === 'near_duplicate' || i.type === 'same_topic_same_day'));
  } finally {
    await new Promise((r) => srv.server.close(r));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});
