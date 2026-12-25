import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import { createApp } from './app.js';
import { TokenVault } from './meta/TokenVault.js';
import { resolveHeadlessBrowser } from './design/posterPngRenderer.js';
import { setWindowsStartup, windowsStartupEnabled } from '../../desktop/windows-startup.mjs';
import { createWindowsSystemBrowserOpener } from '../../desktop/windows-external.mjs';
import {
  backupDir, controlFile, install, origin, port, profile, random, save, setup, windows, workspaceRoot
} from '../../desktop/common.mjs';
import { gate } from '../../desktop/protocol.mjs';
import { createDesktopCodexProvider } from '../../desktop/codex-provider.mjs';
import { backups, initialize, restore, setPaused, snapshot } from '../../desktop/storage.mjs';

function fontAvailable() {
  if (windows) return fs.existsSync(path.join(process.env.SystemRoot, 'Fonts/arial.ttf'));
  const result = spawnSync('/usr/bin/fc-list', [':lang=vi', 'family'], { encoding: 'utf8', timeout: 4000 });
  return result.status === 0 && Boolean(result.stdout.trim());
}

async function serve() {
  setup();
  // Bind before opening a repository or starting a worker. The OS releases the lock on crash.
  const app = express();
  let ready = false;
  let changing = false;
  let writes = 0;
  const server = http.createServer((req, res) => {
    if (!ready) return res.writeHead(503).end();
    app(req, res);
  });
  server.listen({ host: '127.0.0.1', port, exclusive: true });
  await once(server, 'listening');

  const config = initialize();
  if (!fs.existsSync(controlFile)) save(controlFile, random());
  const key = fs.readFileSync(controlFile, 'utf8');
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Khóa điều khiển không hợp lệ.');
  const dist = path.join(install, 'FrontEnd/dist');
  fs.accessSync(path.join(dist, 'index.html'));
  const tokenVault = new TokenVault({ key: config.tokenKey });
  if (!tokenVault.configured) throw new Error('Khóa mã hóa Meta không hợp lệ.');
  const runtime = await createApp({
    customProviders: [createDesktopCodexProvider(workspaceRoot)],
    workspaceRoot, desktopOrigin: origin, autoSyncOnStartup: true, metaTokenVault: tokenVault, metaConfig: config.metaConfig,
    metaCredentialVault: config.metaCredentialVault, saveMetaConfig: config.saveMetaConfig,
    publishingEnabled: config.publishing && !config.paused, schedulerEnabled: config.scheduler && !config.paused
  });
  const openMetaLogin = createWindowsSystemBrowserOpener();
  const { aiExec, schedulerWorker, livePublishingService, connectionService, repository } = runtime;
  const busy = () => writes > 0 || aiExec.queue.isProcessing || schedulerWorker.running;
  const idleError = 'Đang xử lý tác vụ hoặc ghi dữ liệu. Vui lòng thử lại sau khi hoàn tất.';
  let shuttingDown = false;
  async function shutdown(restart) {
    if (shuttingDown) return;
    shuttingDown = true;
    ready = false;
    await schedulerWorker.stop();
    while (busy()) await delay(100);
    await Promise.all([repository.writeTail, connectionService.repository.writeTail]);
    server.close();
    server.closeAllConnections(); // Includes long-lived EventSource subscribers.
    process.exit(restart ? 75 : 0);
  }
  process.on('SIGTERM', () => void shutdown(false));
  process.on('SIGINT', () => void shutdown(false));

  app.disable('x-powered-by');
  gate(app, key, (res) => {
    if (changing || busy()) return false;
    changing = true;
    res.once('finish', () => void shutdown(false));
    return true;
  });
  app.use((_req, res, next) => changing ? res.status(503).json({ error: 'Đang bảo trì dịch vụ.' }) : next());
  const hasVietnamese = fontAvailable();
  app.get('/api/service', async (_req, res, next) => {
    try {
      const meta = await connectionService.getStatus();
      const codex = await aiExec.providers.get('codex_cli').checkHealth();
      res.json({
        version: config.version, pid: process.pid, busy: busy(), codex, facebook: meta.status,
        scheduler: !schedulerWorker.stopped, schedulerConfigured: config.scheduler,
        publishing: config.publishing, paused: config.paused, browser: Boolean(resolveHeadlessBrowser()),
        vietnamese: hasVietnamese, backupDir, backups: backups(),
        autostart: windows ? windowsStartupEnabled() : false,
        boot: windows ? 'windows' : (fs.existsSync(path.join(profile, 'login-only')) ? 'login' : 'systemd')
      });
    } catch (err) { next(err); }
  });

  app.post('/api/meta/oauth/open', express.json({ limit: '1kb' }), async (req, res, next) => {
    try {
      if (!windows) return res.status(404).json({ error: 'Mở Facebook Login bằng browser hệ thống chỉ khả dụng trên Windows.' });
      if (req.body?.for !== 'fanpages') return res.status(400).json({ error: 'Chỉ hỗ trợ luồng đăng nhập từ Quản lý Fanpage.' });
      const authorizationUrl = await connectionService.oauthService.createAuthorizationUrl(true);
      await openMetaLogin(authorizationUrl);
      return res.json({ opened: true });
    } catch (error) { return next(error); }
  });

  app.get('/api/service/internet', async (_req, res) => {
    try {
      const result = await fetch('https://www.google.com/generate_204', {
        redirect: 'error', signal: AbortSignal.timeout(5000), method: 'HEAD'
      });
      res.json({ reachable: result.status === 204 });
    } catch { res.json({ reachable: false }); }
  });

  app.post('/api/service/autostart', express.json({ limit: '1kb' }), (req, res, next) => {
    try {
      if (!windows) return res.status(404).json({ error: 'Tùy chọn này chỉ dùng trên Windows.' });
      if (req.body?.confirm !== 'autostart' || typeof req.body.enabled !== 'boolean') {
        return res.status(400).json({ error: 'Trạng thái khởi động không hợp lệ.' });
      }
      if (changing || busy()) return res.status(409).json({ error: idleError });
      setWindowsStartup(req.body.enabled);
      return res.json({ ok: true, autostart: req.body.enabled });
    } catch (error) { return next(error); }
  });

  app.post('/api/service/:action', express.json({ limit: '1kb' }), async (req, res, next) => {
    const { action } = req.params;
    if (!['backup', 'restore', 'stop', 'restart', 'pause', 'resume'].includes(action)
      || req.body?.confirm !== action) return res.status(400).json({ error: 'Cần xác nhận đúng thao tác.' });
    if (changing || (action !== 'pause' && busy())) return res.status(409).json({ error: idleError });
    changing = true;
    let restartPending = false;
    try {
      if (action === 'backup') return res.json({ id: snapshot().backup_id });
      if (action === 'pause' || action === 'resume') {
        const value = action === 'pause';
        if (value === config.paused) return res.json({ ok: true });
        if (value) {
          setPaused(true);
          config.paused = true;
          livePublishingService.enabled = false;
          schedulerWorker.enabled = false;
          await schedulerWorker.stop();
        } else {
          try {
            // Do not let a failed disk update briefly turn publishing back on.
            setPaused(false);
            livePublishingService.enabled = config.publishing;
            schedulerWorker.enabled = config.scheduler;
            await schedulerWorker.start();
            config.paused = false;
          } catch (error) {
            livePublishingService.enabled = false;
            schedulerWorker.enabled = false;
            await schedulerWorker.stop();
            setPaused(true);
            throw error;
          }
        }
        return res.json({ ok: true });
      }
      const safetyCopy = action === 'restore' ? restore(req.body.id) : undefined;
      restartPending = true;
      res.once('finish', () => void shutdown(action !== 'stop'));
      res.once('close', () => void shutdown(action !== 'stop'));
      res.json({ ok: true, safetyCopy });
    } catch (error) { next(error); }
    finally { if (!restartPending) changing = false; }
  });

  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/meta/oauth/')) {
      writes++;
      res.once('close', () => { writes--; });
    }
    next();
  });
  app.use(runtime.app);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API không tồn tại.' }));
  app.use(express.static(dist, { index: false, redirect: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  app.use((err, _req, res, _next) => res.status(400).json({ error: err.message }));
  ready = true;
  console.log('AI Marketing Office ' + config.version + ' ready on 127.0.0.1:' + port);
}

serve().catch(error => {
  if (error.code === 'EADDRINUSE') process.exit(73);
  console.error('Không thể khởi động AI Marketing Office:', error.message);
  process.exit(1);
});
