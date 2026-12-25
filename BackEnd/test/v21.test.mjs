import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { appendActivityEvent } from '../../scripts/log-activity.mjs';
import {
  CodexCLIProvider,
  assertWithinSandboxRoot,
  sanitizeExecutionArguments
} from '../src/providers/CodexCLIProvider.js';
import { BaseAIProvider } from '../src/providers/BaseAIProvider.js';
import { analyzePostDuplicates, computeTextSimilarity } from '../src/services/dedupService.js';
import { listPosterTemplates, renderPosterSvg } from '../src/design/posterTemplateEngine.js';
import { initialRunActivity } from './v21-fixture.mjs';

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('Poster template engine lists local SVG formats, escapes user content, and rejects invalid input', async () => {
  const catalog = listPosterTemplates();
  assert.equal(catalog.templates.length, 10);
  assert.deepEqual(catalog.sizes.map(({ code }) => code), ['square', 'portrait', 'story', 'landscape']);
  for (const template of catalog.templates) {
    for (const size of catalog.sizes) {
      const rendered = renderPosterSvg({ template_code: template.code, size_code: size.code, title: 'Sample poster' });
      assert.match(rendered.svg, new RegExp(`width="${size.width}" height="${size.height}"`));
      assert.match(rendered.svg, /<svg\b/);
      assert.doesNotMatch(rendered.svg, /<script\b|<image\b|<foreignObject\b|\bhref\s*=/i);
    }
  }

  const output = renderPosterSvg({
    template_code: 'brand-general',
    size_code: 'portrait',
    title: 'Hi <script>',
    body: 'Nội dung thử nghiệm',
    cta: 'Tìm hiểu',
    hotline: 'Hotline đã xác minh'
  });
  assert.equal(output.mime_type, 'image/svg+xml; charset=utf-8');
  assert.match(output.svg, /width="1080" height="1350"/);
  assert.match(output.svg, /Hi &lt;script&gt;/);
  assert.doesNotMatch(output.svg, /<script\b|<image\b|<foreignObject\b|\son[a-z]+\s*=|\bhref\s*=/i);

  assert.throws(() => renderPosterSvg({ template_code: 'unknown', title: 'Title' }), (error) => error.statusCode === 400);
  assert.throws(() => renderPosterSvg({ template_code: 'brand-general', title: 'Title', primary_color: 'red' }), (error) => error.statusCode === 400);
  assert.throws(() => renderPosterSvg({ template_code: 'brand-general', title: ' ' }), (error) => error.statusCode === 400);
});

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
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'content-categories.json'), path.join(workspaceRoot, 'knowledge', 'content-categories.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'templates', 'fanpage.json'), path.join(workspaceRoot, 'knowledge', 'templates', 'fanpage.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'knowledge', 'fanpages', 'fpt-football.json'), path.join(workspaceRoot, 'knowledge', 'fanpages', 'fpt-football.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'scripts', 'check.mjs'), path.join(workspaceRoot, 'scripts', 'check.mjs'));
  fs.copyFileSync(path.join(REAL_ROOT, 'scripts', 'log-activity.mjs'), path.join(workspaceRoot, 'scripts', 'log-activity.mjs'));
  const fixtureRun = path.join(workspaceRoot, 'output', 'run-20261210-v1');
  fs.mkdirSync(fixtureRun, { recursive: true });
  fs.mkdirSync(path.join(fixtureRun, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(REAL_ROOT, 'BackEnd', 'test', 'v21-initial-run.posts.json'), path.join(fixtureRun, 'posts.json'));
  fs.copyFileSync(path.join(REAL_ROOT, 'BackEnd', 'test', 'v21-initial-run.sources.json'), path.join(fixtureRun, 'sources.json'));
  fs.writeFileSync(path.join(fixtureRun, 'assets', 'post-20261210-01.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(path.join(fixtureRun, 'assets', 'post-20261210-02.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.writeFileSync(path.join(fixtureRun, 'assets', 'post-20261210-03.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bU8AAAAASUVORK5CYII=', 'base64'));
  fs.mkdirSync(path.join(fixtureRun, 'video-scripts'), { recursive: true });
  fs.writeFileSync(path.join(fixtureRun, 'video-scripts', 'video-20261210-02.md'), '# Kịch bản fixture\n\nNội dung test cục bộ.\n', 'utf8');
  fs.writeFileSync(path.join(fixtureRun, 'activity.jsonl'), initialRunActivity().map((event) => JSON.stringify(event)).join('\n') + '\n', 'utf8');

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

test('Task creation defaults to ready Codex CLI and stays pending until explicit confirmation', async () => {
  const sb = makeSandbox();
  class ReadyCodexProvider extends BaseAIProvider {
    constructor() { super({ id: 'codex_cli', name: 'Codex CLI Test', mode: 'cli' }); }
    async checkHealth() {
      return { provider_id: this.id, name: this.name, mode: this.mode, installed: true, authenticated: true, ready: true };
    }
    async executeJob() { assert.fail('A pending task must not execute before confirmation.'); }
  }
  const srv = await startServer(sb, { customProviders: [new ReadyCodexProvider()] });
  try {
    const response = await apiJson(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Default provider selection',
        goal: 'Create a task without starting it',
        page_ids: ['fpt-football'],
        topics: ['football'],
        post_count: 1
      })
    });
    assert.equal(response.status, 201);
    assert.equal(response.data.job.provider_id, 'codex_cli');
    assert.equal(response.data.job.status, 'pending');
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Poster template API returns catalog and safe SVG downloads without writing assets', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    const catalog = await apiJson(srv.baseUrl, '/api/poster-templates');
    assert.equal(catalog.status, 200);
    assert.equal(catalog.data.templates.length, 10);

    const response = await fetch(`${srv.baseUrl}/api/poster-templates/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_code: 'brand-general', size_code: 'square', title: '<svg onload="alert(1)">' })
    });
    const svg = await response.text();
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /image\/svg\+xml/);
    assert.match(response.headers.get('content-security-policy') ?? '', /sandbox/);
    assert.match(svg, /&lt;svg onload=&quot;alert\(1\)&quot;&gt;/);
    assert.doesNotMatch(svg, /<script\b|<image\b|<foreignObject\b|<(?:svg|rect|text|tspan)\b[^>]*\son[a-z]+\s*=|\bhref\s*=/i);

    const invalid = await apiJson(srv.baseUrl, '/api/poster-templates/render', {
      method: 'POST', body: JSON.stringify({ template_code: 'unknown', title: 'Title' })
    });
    assert.equal(invalid.status, 400);
    assert.deepEqual(fs.readdirSync(path.join(sb.workspaceRoot, 'output')), ['run-20261210-v1']);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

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

  const apiKeyAuth = new CodexCLIProvider({
    resolveCodexEntry: () => ({ executable: 'node', prefixArgs: ['codex.js'] }),
    runProbe: async (_exe, args) => args.includes('--version')
      ? { code: 0, stdout: 'codex-cli test', stderr: '' }
      : { code: 0, stdout: 'Logged in using API key', stderr: '' }
  });
  const apiKeyHealth = await apiKeyAuth.checkHealth();
  assert.equal(apiKeyHealth.auth_method, 'api_key');
  assert.equal(apiKeyHealth.ready, false);

  const unknownAuth = new CodexCLIProvider({
    resolveCodexEntry: () => ({ executable: 'node', prefixArgs: ['codex.js'] }),
    runProbe: async (_exe, args) => args.includes('--version')
      ? { code: 0, stdout: 'codex-cli test', stderr: '' }
      : { code: 0, stdout: 'Codex session is available', stderr: '' }
  });
  const unknownHealth = await unknownAuth.checkHealth();
  assert.equal(unknownHealth.auth_method, 'unknown');
  assert.equal(unknownHealth.ready, false);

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

    const permissionDeniedProvider = new CodexCLIProvider({
      resolveCodexEntry: () => ({ executable: 'node', prefixArgs: ['codex.js'] }),
      runProbe: async (_exe, args) => args.includes('--version')
        ? { code: 0, stdout: 'codex-cli test', stderr: '' }
        : { code: 0, stdout: '', stderr: 'Logged in using ChatGPT' },
      spawnProcess: () => {
        const fakeChild = new EventEmitter();
        fakeChild.stdout = new EventEmitter();
        fakeChild.stderr = new EventEmitter();
        fakeChild.stdin = { write: () => {}, end: () => {} };
        fakeChild.kill = () => {};
        setImmediate(() => {
          fakeChild.stderr.emit('data', 'Access is denied. (os error 5)');
          fakeChild.emit('close', 1);
        });
        return fakeChild;
      }
    });
    const permissionDeniedResult = await permissionDeniedProvider.executeJob({
      job: { job_id: 'job-access-denied' },
      prompt: 'Test',
      sandboxDir: inside,
      sandboxesRoot
    });
    assert.equal(permissionDeniedResult.error_code, 'CODEX_ACCESS_DENIED');
    assert.match(permissionDeniedResult.message, /CODEX_HOME.*TEMP\/TMP/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('CodexCLIProvider limits child environment and stops timed out processes', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-codex-timeout-'));
  const sandboxesRoot = path.join(tmp, 'sandboxes');
  const sandboxDir = path.join(sandboxesRoot, 'job-timeout');
  fs.mkdirSync(sandboxDir, { recursive: true });
  const previousKey = process.env.OPENAI_API_KEY;
  const previousMarker = process.env.AIMO_TEST_SECRET;
  process.env.OPENAI_API_KEY = 'test-only-never-pass-this';
  process.env.AIMO_TEST_SECRET = 'test-only-secret';
  let capturedEnv;
  let killCalled = false;
  try {
    const provider = new CodexCLIProvider({
      resolveCodexEntry: () => ({ executable: 'codex-test', prefixArgs: [] }),
      runProbe: async (_exe, args) => args.includes('--version')
        ? { code: 0, stdout: 'codex-cli test', stderr: '' }
        : { code: 0, stdout: 'Logged in using ChatGPT', stderr: '' },
      executionTimeoutMs: 10,
      spawnProcess: (_exe, _args, options) => {
        capturedEnv = options.env;
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.stdin = { write: () => {}, end: () => {} };
        child.kill = () => {
          killCalled = true;
          setImmediate(() => child.emit('close', null));
        };
        return child;
      }
    });

    const keepEventLoopAlive = setTimeout(() => {}, 1000);
    const result = await provider.executeJob({
      job: { job_id: 'job-timeout' },
      prompt: 'test',
      sandboxDir,
      sandboxesRoot
    });
    clearTimeout(keepEventLoopAlive);
    assert.equal(result.error_code, 'CODEX_TIMEOUT');
    assert.equal(killCalled, true);
    assert.equal(capturedEnv.OPENAI_API_KEY, undefined);
    assert.equal(capturedEnv.AIMO_TEST_SECRET, undefined);
  } finally {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
    if (previousMarker === undefined) delete process.env.AIMO_TEST_SECRET;
    else process.env.AIMO_TEST_SECRET = previousMarker;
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
      super({ id: 'mock_cli_test', name: 'Mock Test Provider', mode: 'mock' });
      this.active = new Map();
    }
    async checkHealth() {
      return { provider_id: this.id, name: this.name, mode: 'mock', installed: true, authenticated: true, ready: true };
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
            proposed_at: `${job.date_from}T18:00:00+07:00`,
            caption: `Nội dung evergreen kiểm thử từ Mock Provider (${job.job_id})\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999`,
            source_ids: [],
            status: 'ready_for_review',
            blocked_reason: null,
            visual: { kind: 'brief', description: 'Poster cam FPT', asset_path: null },
            video_script_path: null
          }
        ]),
        'utf8'
      );
      fs.writeFileSync(path.join(runDir, 'review.md'), `# Kiểm duyệt ${job.run_id}\n\nBài evergreen; footer, hotline, visual brief và quy tắc fanpage đã được kiểm tra trong test mock.\n`, 'utf8');
      appendActivityEvent(runDir, {
        run_id: job.run_id,
        task_id: job.task_id,
        staff: 'An',
        role: 'content-reviewer',
        execution_mode: 'mock_test',
        summary: 'Mock test đã kiểm tra caption, footer, visual brief và checklist.',
        status: 'completed',
        outputs: ['posts.json', 'review.md']
      });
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
          caption: 'Bài test mismatch run_id\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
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

test('Marketing task validation rejects invalid scope and formats across API entry points', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    const createPage = await apiJson(srv.baseUrl, '/api/fanpages', {
      method: 'POST',
      body: JSON.stringify({
        id: 'inactive-test-page',
        name: 'Page ngừng hoạt động',
        status: 'inactive',
        topics: [{ code: 'football', label: 'Bóng đá' }]
      })
    });
    assert.equal(createPage.status, 201);
    const techPage = await apiJson(srv.baseUrl, '/api/fanpages', {
      method: 'POST',
      body: JSON.stringify({
        id: 'technology-only-page',
        name: 'Technology only',
        status: 'active',
        topics: [{ code: 'technology', label: 'Công nghệ' }]
      })
    });
    assert.equal(techPage.status, 201);

    const base = {
      title: 'Task validation',
      goal: 'Kiểm tra dữ liệu',
      page_ids: ['fpt-football'],
      topics: ['football'],
      post_count: 1,
      date_from: '2026-12-22',
      date_to: '2026-12-22',
      formats: ['caption']
    };
    const cases = [
      { ...base, post_count: 0 },
      { ...base, post_count: -1 },
      { ...base, post_count: 1.5 },
      { ...base, post_count: 31 },
      { ...base, page_ids: ['fpt-football', 'fpt-football'] },
      { ...base, page_ids: ['inactive-test-page'] },
      { ...base, topics: ['unknown-topic'] },
      { ...base, page_ids: ['technology-only-page'], topics: ['football'] },
      { ...base, date_from: '2026-12-23', date_to: '2026-12-22' },
      { ...base, date_from: '2026-02-30' },
      { ...base, formats: ['shell'] },
      { ...base, provider_id: 'missing-provider' }
    ];
    for (const payload of cases) {
      const result = await apiJson(srv.baseUrl, '/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
      assert.equal(result.status, 400, JSON.stringify(payload));
    }

    const chat = await apiJson(srv.baseUrl, '/api/chat-dispatch', {
      method: 'POST',
      body: JSON.stringify({ request_text: 'test', ...base, post_count: 0 })
    });
    assert.equal(chat.status, 400);
    const job = await apiJson(srv.baseUrl, '/api/jobs', {
      method: 'POST',
      body: JSON.stringify({ ...base, page_ids: ['missing-page'] })
    });
    assert.equal(job.status, 400);
    const campaign = await apiJson(srv.baseUrl, '/api/campaigns/batch-plan', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Invalid mix', page_ids: ['fpt-football'], posts_per_day: 1, days: 2,
        date_from: '2026-12-22', content_mix: { news: 30, evergreen: 30, promo: 30 }
      })
    });
    assert.equal(campaign.status, 400);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Content category catalog is editable and task prompts keep custom categories separate from standard topics', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    const initial = await apiJson(srv.baseUrl, '/api/content-categories');
    assert.equal(initial.status, 200);
    assert.ok(initial.data.categories.some((item) => item.code === 'football-news'));

    const created = await apiJson(srv.baseUrl, '/api/content-categories', {
      method: 'POST',
      body: JSON.stringify({ code: 'community-poll', label: 'Khảo sát cộng đồng', description: 'Câu hỏi ngắn, rõ lựa chọn.' })
    });
    assert.equal(created.status, 201);
    const duplicate = await apiJson(srv.baseUrl, '/api/content-categories', {
      method: 'POST',
      body: JSON.stringify({ code: 'community-poll', label: 'Trùng mã' })
    });
    assert.equal(duplicate.status, 400);

    const task = await apiJson(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Khảo sát người hâm mộ',
        page_ids: ['fpt-football'],
        goal: 'Xin ý kiến người hâm mộ về nội dung mong muốn.',
        topics: ['football'],
        content_category_codes: ['community-poll'],
        post_count: 1,
        date_from: '2026-12-23',
        date_to: '2026-12-23',
        formats: ['caption']
      })
    });
    assert.equal(task.status, 201);
    assert.deepEqual(task.data.task.content_category_codes, ['community-poll']);
    assert.match(task.data.task.prompt_text, /content_category_code/);
    assert.match(task.data.task.prompt_text, /football/);

    const deleteInUse = await apiJson(srv.baseUrl, '/api/content-categories/community-poll', { method: 'DELETE' });
    assert.equal(deleteInUse.status, 409);
    const disabled = await apiJson(srv.baseUrl, '/api/content-categories/community-poll', {
      method: 'PUT',
      body: JSON.stringify({ label: 'Khảo sát cộng đồng', description: '', status: 'inactive' })
    });
    assert.equal(disabled.status, 200);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Publication dry-run reports due content gates and never publishes or enables background scheduling', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    const mode = await apiJson(srv.baseUrl, '/api/publication/status');
    assert.equal(mode.status, 200);
    assert.equal(mode.data.live_publish_enabled, false);
    assert.equal(mode.data.facebook_connected, false);
    assert.equal(mode.data.background_scheduler_enabled, false);

    const state = await srv.repository.getState();
    state.posts = [{
      uid: 'post-dry-run',
      post_id: 'post-dry-run',
      page_id: 'fpt-football',
      page_name: 'Page kiểm thử',
      topic: 'football',
      topic_label: 'Bóng đá',
      content_type: 'evergreen',
      v1_status: 'ready_for_review',
      v2_status: 'ready_for_review',
      scheduled_at: '2026-12-20T10:00:00+07:00',
      original_proposed_at: '2026-12-20T10:00:00+07:00',
      original_caption: 'Bình chọn đội hình cuối tuần.\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
      edited_caption: null,
      source_ids: [],
      sources: [],
      v1_visual: { kind: 'brief', description: 'Poster minh họa.', asset_path: null },
      override_asset_id: null,
      override_asset_path: null,
      v1_video_script_path: null,
      approved_at: null,
      approved_hash: null,
      review_checklist: { category: 'evergreen', verified_content_matches_source: true, items: { brand_tone: true, formatting_and_footer: true, asset_rights: 'not_applicable' } }
    }];
    await srv.repository.savePosts(state.posts, state._revision);

    const dryRun = await apiJson(srv.baseUrl, '/api/publication/dry-run', { method: 'POST', body: '{}' });
    assert.equal(dryRun.status, 200);
    assert.equal(dryRun.data.due_count, 1);
    assert.equal(dryRun.data.published_count, 0);
    assert.equal(dryRun.data.network_requests, 0);
    assert.equal(dryRun.data.items[0].content_eligible, false);
    assert.ok(dryRun.data.items[0].reasons.some((reason) => reason.includes('approved')));
    assert.equal((await srv.repository.getState()).posts[0].v2_status, 'ready_for_review');

    const invalid = await apiJson(srv.baseUrl, '/api/publication/dry-run', {
      method: 'POST',
      body: JSON.stringify({ uids: Array.from({ length: 101 }, (_, index) => `p-${index}`) })
    });
    assert.equal(invalid.status, 400);
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('V1 sync marks partial output accurately and never completes a cancelled task', async () => {
  const sb = makeSandbox();
  const srv = await startServer(sb);
  try {
    const partial = await apiJson(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Three posts expected', goal: 'Expected three outputs', page_ids: ['fpt-football'],
        topics: ['football'], post_count: 3, date_from: '2026-12-22', date_to: '2026-12-23', formats: ['caption']
      })
    });
    assert.equal(partial.status, 201);
    const partialTask = partial.data.task;
    const partialRunDir = path.join(sb.workspaceRoot, 'output', partialTask.run_id);
    fs.mkdirSync(partialRunDir, { recursive: true });
    fs.writeFileSync(path.join(partialRunDir, 'brief.md'), `Task ID: ${partialTask.task_id}\nRun ID: ${partialTask.run_id}\n`, 'utf8');
    fs.writeFileSync(path.join(partialRunDir, 'posts.json'), JSON.stringify([
      {
        id: 'one-of-three', page_id: 'fpt-football', topic: 'football', content_type: 'evergreen',
        proposed_at: '2026-12-22T18:00:00+07:00',
        caption: 'Một bài trong ba bài được yêu cầu.\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
        source_ids: [], status: 'ready_for_review', blocked_reason: null,
        visual: { kind: 'none', description: '', asset_path: null }, video_script_path: null
      }
    ], null, 2));

    const sync = await apiJson(srv.baseUrl, '/api/sync/v1', { method: 'POST' });
    assert.ok(sync.data.report.tasks_partially_completed.some((item) => item.task_id === partialTask.task_id));
    const tasksAfterPartial = await apiJson(srv.baseUrl, '/api/tasks');
    const partialAfter = tasksAfterPartial.data.tasks.find((task) => task.task_id === partialTask.task_id);
    assert.equal(partialAfter.status, 'partially_completed');
    assert.equal(partialAfter.validated_post_count, 1);
    assert.match(partialAfter.reconciliation_issues.join(' '), /không khớp 3 bài/);

    const cancelled = await apiJson(srv.baseUrl, '/api/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Cancelled output', goal: 'Do not import as complete', page_ids: ['fpt-football'],
        topics: ['football'], post_count: 1, date_from: '2026-12-22', date_to: '2026-12-22', formats: ['caption']
      })
    });
    assert.equal(cancelled.status, 201);
    await apiJson(srv.baseUrl, `/api/jobs/${cancelled.data.job.job_id}/cancel`, { method: 'POST' });
    const cancelledTask = cancelled.data.task;
    const cancelledRunDir = path.join(sb.workspaceRoot, 'output', cancelledTask.run_id);
    fs.mkdirSync(cancelledRunDir, { recursive: true });
    fs.writeFileSync(path.join(cancelledRunDir, 'brief.md'), `Task ID: ${cancelledTask.task_id}\nRun ID: ${cancelledTask.run_id}\n`, 'utf8');
    fs.writeFileSync(path.join(cancelledRunDir, 'posts.json'), JSON.stringify([
      {
        id: 'cancelled-result', page_id: 'fpt-football', topic: 'football', content_type: 'evergreen',
        proposed_at: '2026-12-22T18:00:00+07:00',
        caption: 'Kết quả còn lại trong output.\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
        source_ids: [], status: 'ready_for_review', blocked_reason: null,
        visual: { kind: 'none', description: '', asset_path: null }, video_script_path: null
      }
    ], null, 2));
    await apiJson(srv.baseUrl, '/api/sync/v1', { method: 'POST' });
    const finalState = await srv.repository.getState();
    assert.equal(finalState.tasks.find((task) => task.task_id === cancelledTask.task_id).status, 'created');
    assert.equal(finalState.jobs.find((job) => job.job_id === cancelled.data.job.job_id).status, 'cancelled');
  } finally {
    await new Promise((resolve) => srv.server.close(resolve));
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Json repository serializes updates, detects stale writes, and keeps a recovery backup', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-json-atomic-'));
  try {
    const { JsonMarketingRepository } = await import('../src/repositories/JsonMarketingRepository.js');
    const repository = new JsonMarketingRepository(tmp);
    await repository.init();
    const [first, stale] = await Promise.all([repository.getState(), repository.getState()]);
    first.tasks.push({ task_id: 'task-a' });
    await repository.saveState(first);
    stale.tasks.push({ task_id: 'task-stale' });
    await assert.rejects(repository.saveState(stale), (error) => error.code === 'STATE_CONFLICT');

    await Promise.all(Array.from({ length: 20 }, (_, index) => repository.updateState((state) => {
      state.tasks.push({ task_id: `atomic-${index}` });
    })));
    const finalState = await repository.getState();
    assert.equal(finalState.tasks.length, 21);
    assert.equal(new Set(finalState.tasks.map((task) => task.task_id)).size, finalState.tasks.length);
    assert.equal(fs.existsSync(`${repository.dbPath}.bak`), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Codex account status reads model catalog and ChatGPT rate limits without exposing credentials', async () => {
  let rpcRequests = [];
  const provider = new CodexCLIProvider({
    resolveCodexEntry: () => ({ executable: 'codex-test', prefixArgs: [] }),
    runProbe: async (_exe, args) => args.includes('--version')
      ? { code: 0, stdout: 'codex-cli test', stderr: '' }
      : { code: 0, stdout: 'Logged in using ChatGPT', stderr: '' },
    spawnProcess: (_exe, args, options) => {
      assert.deepEqual(args, ['app-server', '--listen', 'stdio://']);
      assert.equal(options.shell, false);
      assert.equal(options.env.OPENAI_API_KEY, undefined);
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.killed = false;
      child.stdin = {
        write(line) {
          const request = JSON.parse(line);
          rpcRequests.push(request.method ?? request.id);
          if (request.id === 1) {
            setImmediate(() => child.stdout.emit('data', `${JSON.stringify({ id: 1, result: {} })}\n`));
          } else if (request.id === 2) {
            setImmediate(() => child.stdout.emit('data', `${JSON.stringify({ id: 2, result: { data: [
              { model: 'gpt-6.2-sol', displayName: 'GPT-6.2 Sol' },
              { model: 'hidden-model', displayName: 'Hidden', hidden: true }
            ] } })}\n`));
          } else if (request.id === 3) {
            setImmediate(() => child.stdout.emit('data', `${JSON.stringify({ id: 3, result: { rateLimits: {
              planType: 'plus', primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1900000000 },
              secondary: { usedPercent: 10, windowDurationMins: 10080, resetsAt: 1900003600 }
            } } })}\n`));
          } else if (request.id === 4) {
            setImmediate(() => child.stdout.emit('data', `${JSON.stringify({ id: 4, result: { account: { email: 'owner@example.test', planType: 'plus' } } })}\n`));
          }
          return true;
        },
        end() { setImmediate(() => child.emit('close', 0)); }
      };
      child.kill = () => { child.killed = true; };
      return child;
    }
  });

  const status = await provider.getAccountStatus();
  assert.equal(status.available, true);
  assert.equal(status.auth_method, 'chatgpt');
  assert.equal(status.account.email, 'owner@example.test');
  assert.deepEqual(status.models.map((model) => model.slug), ['gpt-6.2-sol']);
  assert.equal(status.rate_limits.windows[0].remaining_percent, 75);
  assert.deepEqual(rpcRequests, ['initialize', 'initialized', 'model/list', 'account/rateLimits/read', 'account/read']);
  assert.equal(JSON.stringify(status).includes('OPENAI_API_KEY'), false);
});
