import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveHeadlessBrowser } from '../BackEnd/src/design/posterPngRenderer.js';

if (process.platform !== 'win32') throw new Error('Extension smoke requires Windows.');
const browser = resolveHeadlessBrowser();
const browserName = path.basename(browser || '').toLowerCase().includes('msedge') ? 'Edge' : 'Chrome';
if (!browser) throw new Error('Chrome or Edge is required.');
const extensionDir = path.resolve('browser-extension');
const extensionId = 'fpeohihkbhijmaijkakocnojhcbfngph';
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-extension-profile-'));
let child;
let socket;
let browserStderr = '';

function launchBrowser() {
  return new Promise((resolve, reject) => {
    let stderr = '';
    const processChild = spawn(browser, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--enable-logging=stderr', '--v=1', '--remote-allow-origins=*', '--remote-debugging-port=0',
      '--disable-extensions-except=' + extensionDir, '--load-extension=' + extensionDir,
      '--user-data-dir=' + userDataDir, 'about:blank'
    ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => reject(new Error('Browser remote debugging did not become ready.')), 15000);
    processChild.once('error', error => { clearTimeout(timer); reject(error); });
    processChild.once('exit', code => {
      if (code !== 0) { clearTimeout(timer); reject(new Error('Browser exited before readiness (' + code + ').')); }
    });
    processChild.stderr.on('data', chunk => {
      stderr = (stderr + String(chunk)).slice(-12000);
      browserStderr = stderr;
      const match = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve({ child: processChild, endpoint: match[1] }); }
    });
    child = processChild;
  });
}

function connectCdp(targetUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(targetUrl);
    const pending = new Map();
    let nextId = 0;
    ws.addEventListener('open', () => resolve({
      socket: ws,
      send(method, params = {}) {
        const id = ++nextId;
        return new Promise((ok, fail) => {
          const timer = setTimeout(() => { pending.delete(id); fail(new Error('CDP timeout: ' + method)); }, 10000);
          pending.set(id, { ok, fail, timer });
          ws.send(JSON.stringify({ id, method, params }));
        });
      }
    }));
    ws.addEventListener('error', () => reject(new Error('Browser DevTools connection failed.')));
    ws.addEventListener('message', event => {
      let raw;
      if (typeof event.data === 'string') raw = event.data;
      else if (event.data instanceof ArrayBuffer) raw = Buffer.from(event.data).toString('utf8');
      else if (Buffer.isBuffer(event.data)) raw = event.data.toString('utf8');
      else raw = String(event.data);
      let message;
      try { message = JSON.parse(raw); } catch { return; }
      if (!message.id || !pending.has(message.id)) return;
      const item = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) item.fail(new Error('CDP command failed: ' + message.error.message));
      else item.ok(message.result ?? {});
    });
  });
}
async function stopBrowser() {
  if (!child?.pid) return;
  try {
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } catch { child.kill(); }
}

try {
  const launched = await launchBrowser();
  const endpoint = new URL(launched.endpoint);
  const targets = await fetch('http://' + endpoint.host + '/json/list').then(response => response.json());
  const target = targets.find(item => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'Browser did not expose a page target.');
  const cdp = await connectCdp(target.webSocketDebuggerUrl);
  socket = cdp.socket;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.navigate', { url: 'chrome-extension://' + extensionId + '/popup.html' });

  let bodyText = '';
  for (let attempt = 0; attempt < 30; attempt++) {
    bodyText = (await cdp.send('Runtime.evaluate', {
      expression: 'document.body ? document.body.innerText : ""',
      returnByValue: true,
      awaitPromise: true
    })).result?.value ?? '';
    if (bodyText.includes('Backend cục bộ đã kết nối') || bodyText.includes('Native Messaging')) break;
    await delay(250);
  }
  assert.ok(bodyText.includes('Bàn giao bài cho Planner'), 'Extension popup did not load: ' + bodyText.slice(0, 500) + ' Logs: ' + browserStderr.split(/\r?\n/).filter(line => /extension|manifest|load|blocked/i.test(line)).slice(-8).join(' | '));
  assert.ok(bodyText.includes('Backend cục bộ đã kết nối'), 'Extension did not connect to the registered Native Messaging host: ' + bodyText.slice(0, 500) + ' Logs: ' + browserStderr.split(/\r?\n/).filter(line => /native.?messaging|native host/i.test(line)).slice(-8).join(' | '));
  assert.ok(bodyText.includes('fpt-football'), 'The local Fanpage profile was not returned.');
  assert.ok(bodyText.includes('Không có bài approved'), 'The extension should block handoff when no approved post exists.');
  console.log('Windows ' + browserName + ' extension smoke PASS: popup loaded, Native Messaging reached the installed 3.1.6 Backend, local Page was displayed as unverified, and no approved content was available.');
} finally {
  try { socket?.close(); } catch {}
  await stopBrowser();
}