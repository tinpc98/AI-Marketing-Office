import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createChildEnvironment, defaultResolveCodexEntry } from '../BackEnd/src/providers/CodexCLIProvider.js';
import { validateSvgForPngRender, renderSvgToPngBuffer, resolveHeadlessBrowser } from '../BackEnd/src/design/posterPngRenderer.js';
import { renderPosterSvg } from '../BackEnd/src/design/posterTemplateEngine.js';
import { runScheduledPreflight } from '../BackEnd/src/scheduler/preflightScheduler.js';
import { createBackup, pruneBackups, restoreBackup } from './backup-core.mjs';

test('Codex CLI detection and child environment support Windows and Unix layouts without passing secrets', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-codex-platform-'));
  try {
    const unixBin = path.join(temp, 'unix-bin');
    const winBin = path.join(temp, 'win-bin');
    const home = path.join(temp, 'service-home');
    fs.mkdirSync(unixBin);
    fs.mkdirSync(winBin);
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    fs.writeFileSync(path.join(unixBin, 'codex'), 'test executable');
    fs.writeFileSync(path.join(winBin, 'codex.exe'), 'test executable');

    assert.equal(defaultResolveCodexEntry({ env: { PATH: unixBin }, platform: 'linux' }).executable, path.join(unixBin, 'codex'));
    assert.equal(defaultResolveCodexEntry({ env: { PATH: winBin }, platform: 'win32' }).executable, path.join(winBin, 'codex.exe'));

    const childEnv = createChildEnvironment({ HOME: home, PATH: unixBin, OPENAI_API_KEY: 'must-not-pass', PRIVATE_MARKER: 'secret' });
    assert.equal(childEnv.CODEX_HOME, path.join(home, '.codex'));
    assert.equal(childEnv.OPENAI_API_KEY, undefined);
    assert.equal(childEnv.PRIVATE_MARKER, undefined);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('Headless poster renderer validates local vector SVG and blocks executable or external content', async () => {
  const generated = renderPosterSvg({ template_code: 'brand-general', size_code: 'story', title: 'Tiếng Việt <img onerror="run()">' });
  assert.deepEqual(validateSvgForPngRender(generated.svg), { width: 1080, height: 1920 });
  assert.match(generated.svg, /font-family="Noto Sans, Arial, sans-serif"/);
  assert.equal(resolveHeadlessBrowser({ browserPath: path.join(os.tmpdir(), 'missing-browser'), env: { PATH: '' } }), null);
  assert.throws(() => validateSvgForPngRender('<svg width="1" height="1"><script>alert(1)</script></svg>'), (error) => error.statusCode === 400);
  await assert.rejects(renderSvgToPngBuffer('<svg onload="alert(1)" width="10" height="10"></svg>'), (error) => error.statusCode === 400);
});

test('Scheduled preflight remains dry-run, read-only, and makes no network request', async () => {
  const state = { posts: [], media: [], runs: [] };
  const before = structuredClone(state);
  const result = await runScheduledPreflight({
    workspaceRoot: process.cwd(),
    dataDir: path.join(os.tmpdir(), 'aimo-unused-scheduler-test-data'),
    repository: { getState: async () => state },
    now: new Date('2026-12-23T00:00:00.000Z')
  });
  assert.equal(result.mode, 'dry_run');
  assert.equal(result.live_publish_enabled, false);
  assert.equal(result.background_scheduler_enabled, false);
  assert.equal(result.published_count, 0);
  assert.equal(result.network_requests, 0);
  assert.deepEqual(state, before);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-read-only-preflight-'));
  const missingDataDir = path.join(temp, 'data-not-created');
  try {
    const emptyResult = await runScheduledPreflight({ workspaceRoot: process.cwd(), dataDir: missingDataDir });
    assert.equal(emptyResult.checked_count, 0);
    assert.equal(fs.existsSync(missingDataDir), false);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('Backup and confirmed restore preserve data, verify hashes, and retain a pre-restore snapshot', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-backup-test-'));
  const workspaceRoot = path.join(temp, 'workspace');
  const dataDir = path.join(temp, 'service-data', 'data');
  const backupDir = path.join(temp, 'backups');
  try {
    fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'fanpages'), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, 'knowledge', 'templates'), { recursive: true });
    fs.mkdirSync(path.join(workspaceRoot, 'output', 'run-one'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'v2-db.json'), '{"revision":1}\n');
    fs.writeFileSync(path.join(dataDir, 'uploads', 'asset.bin'), 'asset-one');
    fs.writeFileSync(path.join(workspaceRoot, 'knowledge', 'topics.json'), '{"topics":[]}\n');
    fs.writeFileSync(path.join(workspaceRoot, 'knowledge', 'content-categories.json'), '{"categories":[]}\n');
    fs.writeFileSync(path.join(workspaceRoot, 'knowledge', 'templates', 'fanpage.json'), '{}\n');
    fs.writeFileSync(path.join(workspaceRoot, 'knowledge', 'fanpages', 'page.json'), '{}\n');
    fs.writeFileSync(path.join(workspaceRoot, 'output', 'run-one', 'posts.json'), 'old posts');

    const backup = createBackup({ workspaceRoot, dataDir, backupDir, now: new Date('2026-12-23T01:00:00Z') });
    assert.ok(backup.file_count >= 7);
    assert.throws(() => restoreBackup({ sourceDir: backup.path, workspaceRoot, dataDir, backupDir }), /confirmation/i);
    fs.writeFileSync(path.join(dataDir, 'v2-db.json'), '{"revision":2}\n');
    fs.writeFileSync(path.join(workspaceRoot, 'output', 'run-one', 'posts.json'), 'changed posts');
    fs.writeFileSync(path.join(workspaceRoot, 'output', 'new-file.txt'), 'must disappear after restore');

    const restored = restoreBackup({ sourceDir: backup.path, workspaceRoot, dataDir, backupDir, confirmed: true });
    assert.equal(fs.readFileSync(path.join(dataDir, 'v2-db.json'), 'utf8'), '{"revision":1}\n');
    assert.equal(fs.readFileSync(path.join(workspaceRoot, 'output', 'run-one', 'posts.json'), 'utf8'), 'old posts');
    assert.equal(fs.existsSync(path.join(workspaceRoot, 'output', 'new-file.txt')), false);
    assert.ok(fs.existsSync(restored.pre_restore_backup));

    const corrupted = createBackup({ workspaceRoot, dataDir, backupDir, now: new Date('2026-12-23T01:01:00Z') });
    fs.writeFileSync(path.join(corrupted.path, 'data', 'v2-db.json'), 'corrupted');
    const current = fs.readFileSync(path.join(dataDir, 'v2-db.json'), 'utf8');
    assert.throws(() => restoreBackup({ sourceDir: corrupted.path, workspaceRoot, dataDir, backupDir, confirmed: true }), /integrity check failed/i);
    assert.equal(fs.readFileSync(path.join(dataDir, 'v2-db.json'), 'utf8'), current);

    createBackup({ workspaceRoot, dataDir, backupDir, now: new Date('2026-12-23T01:02:00Z') });
    assert.equal(pruneBackups(backupDir, 2), 2);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
