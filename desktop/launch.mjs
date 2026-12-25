import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { install, origin, profile, random, save, setup, unit, windows } from './common.mjs';
import { control } from './protocol.mjs';
import { resolveHeadlessBrowser } from '../BackEnd/src/design/posterPngRenderer.js';

const mode = process.argv[2];
const service = path.join(install, 'BackEnd/src/desktop.js');
const log = path.join(profile, 'startup.log');

async function supervise() {
  for (let failures = 0; failures < 4; failures++) {
    const fd = fs.openSync(log, 'a', 0o600);
    const child = spawn(process.execPath, [service], { windowsHide: true, stdio: ['ignore', fd, fd] });
    fs.closeSync(fd);
    const [code] = await once(child, 'exit');
    if (code === 0 || code === 73) return;
    if (code === 75) failures = -1;
    await delay(1000);
  }
  throw new Error('Dịch vụ gặp lỗi liên tiếp. Kiểm tra startup.log trong thư mục dữ liệu.');
}

function systemd() {
  const flag = path.join(profile, 'enabled');
  const loginOnly = path.join(profile, 'login-only');
  if (!fs.existsSync(flag) || fs.existsSync(loginOnly)) {
    save(flag, 'enabled');
    try {
      execFileSync('/usr/bin/loginctl', ['enable-linger'], { timeout: 30000 });
      fs.rmSync(loginOnly, { force: true });
    } catch { save(loginOnly, 'login'); }
  }
  execFileSync('/usr/bin/systemctl', ['--user', 'daemon-reload'], { timeout: 30000 });
  execFileSync('/usr/bin/systemctl', ['--user', 'start', unit], { timeout: 30000 });
}

async function ensure() {
  const status = await control('probe');
  if (!status) {
    if (windows) {
      const child = spawn(process.execPath, [process.argv[1], '--supervise'], {
        windowsHide: true, detached: true, stdio: 'ignore'
      });
      await once(child, 'spawn');
      child.unref();
    } else systemd();
  }
  for (let n = 0; n < 100; n++) {
    const ready = await control('open');
    if (ready?.ticket) return origin + '/_open/' + ready.ticket;
    await delay(300);
  }
  throw new Error('Không khởi động được Backend. Đóng chương trình đang giữ cổng 39831 và kiểm tra nhật ký dịch vụ.');
}

async function openWindow() {
  const id = '/' + random();
  const splash = fs.readFileSync(path.join(install, 'desktop/splash.html'), 'utf8')
    .replace('ICON_DATA', fs.readFileSync(path.join(install, 'desktop/icon.svg')).toString('base64'));
  let state = {};
  const server = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; connect-src 'self'; script-src 'nonce-PLACEHOLDER'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'".replace('PLACEHOLDER', id.slice(1)));
    if (req.headers.host !== '127.0.0.1:' + server.address()?.port) return res.writeHead(403).end();
    if (req.url === id) return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(splash.replace('NONCE', id.slice(1)));
    if (req.url !== id + '/status') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(state));
    if (state.url || state.error) server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + id;
  const browser = resolveHeadlessBrowser();
  const fallback = windows ? path.join(process.env.SystemRoot, 'explorer.exe') : '/usr/bin/xdg-open';
  const browserProcess = spawn(browser || fallback, browser ? ['--app=' + url] : [url], { detached: true, stdio: 'ignore' });
  try { await once(browserProcess, 'spawn'); }
  catch (error) { server.close(); throw error; }
  browserProcess.unref();
  setTimeout(() => {
    if (server.listening) {
      server.close();
      if (!windows) spawn('/usr/bin/zenity', ['--error', '--text=Không mở được giao diện. Hãy kiểm tra trình duyệt mặc định.']);
      process.exitCode = 1;
    }
  }, 90000).unref();
  try { state.url = await ensure(); }
  catch (error) { state.error = error.message; }
}

async function main() {
  setup();
  if (windows && mode === '--remove-boot') {
    const { removeWindowsBoot } = await import('./windows-boot.mjs');
    return removeWindowsBoot();
  }
  if (windows && mode === '--boot-template') throw new Error('Tác vụ chạy trước đăng nhập không được hỗ trợ.');
  if (mode === '--supervise') return supervise();
  if (mode === '--stop') {
    const result = await control('stop');
    if (result?.starting) throw new Error('Dịch vụ đang khởi động.');
    for (let i = 0; i < 100; i++) {
      if (!await control('probe')) return;
      await delay(150);
    }
    throw new Error('Dịch vụ chưa dừng.');
  }
  if (mode === '--background') {
    if (!await control('probe')) return supervise();
    return;
  }
  return openWindow();
}
main().catch(error => {
  console.error(error.message);
  if (!windows) spawn('/usr/bin/zenity', ['--error', '--title=AI Marketing Office', '--text', error.message], { stdio: 'ignore' });
  process.exitCode = 1;
});
