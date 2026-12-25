import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { control } from '../desktop/protocol.mjs';
import { origin } from '../desktop/common.mjs';
import { resolveHeadlessBrowser } from '../BackEnd/src/design/posterPngRenderer.js';

if (process.platform !== 'win32') throw new Error('Installed UI smoke test must run on Windows.');
const browser = resolveHeadlessBrowser();
if (!browser) throw new Error('Chrome, Edge or Chromium is required for the installed UI smoke test.');

const installDir = path.join(process.env.LOCALAPPDATA, 'Programs', 'AI Marketing Office');
const installedExe = path.join(installDir, 'AI Marketing Office.exe');
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-ui-profile-'));
let launcher;
let chrome;
let socket;

function launchBrowser() {
  return new Promise((resolve, reject) => {
    let stderr = '';
    const child = spawn(browser, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--remote-allow-origins=*', '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`, '--window-size=1440,1000', 'about:blank'
    ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => reject(new Error('Chrome remote debugging did not become ready.')), 15000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => {
      if (code !== 0) { clearTimeout(timer); reject(new Error(`Chrome exited before readiness (${code}).`)); }
    });
    child.stderr.on('data', chunk => {
      stderr = (stderr + String(chunk)).slice(-4000);
      const match = stderr.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve({ child, endpoint: match[1] }); }
    });
    chrome = child;
  });
}

function connectCdp(targetUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(targetUrl);
    const pending = new Map();
    const listeners = new Map();
    let nextId = 0;
    ws.addEventListener('open', () => resolve({
      socket: ws,
      send(method, params = {}) {
        const id = ++nextId;
        return new Promise((ok, fail) => {
          const timer = setTimeout(() => { pending.delete(id); fail(new Error(`CDP timeout: ${method}`)); }, 10000);
          pending.set(id, { ok, fail, timer });
          ws.send(JSON.stringify({ id, method, params }));
        });
      },
      waitFor(method, timeout = 10000) {
        return new Promise((ok, fail) => {
          const timer = setTimeout(() => {
            const set = listeners.get(method);
            set?.delete(handler);
            fail(new Error(`CDP event timeout: ${method}`));
          }, timeout);
          const handler = value => { clearTimeout(timer); ok(value); };
          if (!listeners.has(method)) listeners.set(method, new Set());
          listeners.get(method).add(handler);
        });
      }
    }));
    ws.addEventListener('error', () => reject(new Error('Chrome DevTools connection failed.')));
    ws.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error) entry.fail(new Error(`CDP command failed: ${message.error.message}`));
        else entry.ok(message.result ?? {});
        return;
      }
      const set = listeners.get(message.method);
      if (set) for (const handler of [...set]) { set.delete(handler); handler(message.params ?? {}); }
    });
  });
}

async function stopProcess(child) {
  if (!child?.pid) return;
  try {
    execFileSync(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } catch { child.kill(); }
}

try {
  assert.ok(fs.existsSync(installedExe), `Installed launcher not found: ${installedExe}`);
  launcher = spawn(installedExe, ['--background'], { windowsHide: true, detached: true, stdio: 'ignore' });
  launcher.unref();
  let ready;
  for (let attempt = 0; attempt < 80; attempt++) {
    try { ready = await control('probe'); } catch { /* Wait for the installed service to start. */ }
    if (ready?.ticket) break;
    await delay(500);
  }
  assert.ok(ready?.ticket, 'Installed Backend did not become ready on localhost.');
  const open = await control('open');
  assert.ok(open?.ticket, 'Desktop did not issue its one-use local browser session.');

  const launched = await launchBrowser();
  const endpoint = new URL(launched.endpoint);
  const targets = await fetch(`http://${endpoint.host}/json/list`).then(response => response.json());
  const target = targets.find(item => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'Chrome did not expose a page target.');
  const cdp = await connectCdp(target.webSocketDebuggerUrl);
  socket = cdp.socket;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const navigate = async url => {
    const loaded = cdp.waitFor('Page.loadEventFired', 15000);
    await cdp.send('Page.navigate', { url });
    await loaded;
  };
  const readText = async () => (await cdp.send('Runtime.evaluate', {
    expression: 'document.body ? document.body.innerText : ""', returnByValue: true, awaitPromise: true
  })).result?.value ?? '';
  await navigate(`${origin}/_open/${encodeURIComponent(open.ticket)}`);
  await navigate(`${origin}/service`);

  let text = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    text = await readText();
    if (text.includes('Tài khoản ChatGPT và provider AI')) break;
    await delay(250);
  }
  assert.ok(text.includes('Tài khoản ChatGPT và provider AI'), 'Installed service page did not render the ChatGPT connection card.');
  assert.ok(text.includes('Kiểm tra model và hạn mức'), 'Model and quota check control is not visible.');
  assert.ok(text.includes('Đổi tài khoản ChatGPT'), 'The current valid ChatGPT account should remain connected and offer a deliberate change action.');
  assert.doesNotMatch(text, /Ubuntu|settings\.env/i, 'Windows service page should not show Ubuntu setup instructions.');

  const clicked = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const button = [...document.querySelectorAll('button')].find(item => item.innerText.includes('Kiểm tra model và hạn mức')); if (!button) return false; button.click(); return true; })()`,
    returnByValue: true
  });
  assert.equal(clicked.result?.value, true);

  let modelVisible = false;
  let quotaVisible = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    text = await readText();
    modelVisible = text.includes('Model mặc định cho nhiệm vụ mới');
    quotaVisible = text.includes('Hạn mức tài khoản') || text.includes('Hạn mức chưa đọc được');
    if (modelVisible && quotaVisible) break;
    await delay(500);
  }
  assert.ok(modelVisible, 'The live account check did not render the model catalog.');
  assert.ok(quotaVisible, 'The live account check did not render a quota result or the documented fallback.');

  const accountStatus = await cdp.send('Runtime.evaluate', {
    expression: `fetch('/api/providers/codex/account-status').then(async response => ({ ok: response.ok, value: await response.json() }))`,
    returnByValue: true,
    awaitPromise: true
  });
  const account = accountStatus.result?.value?.value;
  assert.ok(accountStatus.result?.value?.ok && account?.models?.length, 'The installed account status should contain available models.');
  const modelToSave = account.models.some(model => model.slug === account.default_model)
    ? account.default_model
    : account.models[0].slug;
  const modelSelectorBox = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const input = document.querySelector('[aria-label="Model mặc định Codex"]'); const rect = input?.closest('.ant-select')?.querySelector('.ant-select-selector')?.getBoundingClientRect(); return rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null; })()`,
    returnByValue: true
  });
  const openModelDropdown = async () => {
    const point = modelSelectorBox.result?.value;
    assert.ok(point, 'Model selector should be visible in the Windows UI.');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await delay(250);
  };
  const clickModelOption = async slug => cdp.send('Runtime.evaluate', {
    expression: `(() => { const option = [...document.querySelectorAll('.ant-select-item-option, [role="option"]')].find(item => item.innerText.includes(${JSON.stringify(slug)})); if (!option) return false; option.click(); return true; })()`,
    returnByValue: true
  });
  const detourModel = account.models.find(model => model.slug !== modelToSave)?.slug;
  if (detourModel) {
    await openModelDropdown();
    const detour = await clickModelOption(detourModel);
    assert.equal(detour.result?.value, true, 'A different model should be selectable in the UI.');
  }
  await openModelDropdown();
  const selectedOption = await clickModelOption(modelToSave);
  assert.equal(selectedOption.result?.value, true, 'The current/default model should be selectable in the UI.');
  const saveModelBox = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const button = [...document.querySelectorAll('button')].find(item => item.innerText.trim() === 'Lưu model'); const rect = button?.getBoundingClientRect(); return rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null; })()`,
    returnByValue: true
  });
  const savePoint = saveModelBox.result?.value;
  assert.ok(savePoint, 'The Windows UI should expose the model save action.');
  await cdp.send('Runtime.evaluate', {
    expression: `window.__aimoNetworkLog=[]; const nativeFetch=window.fetch.bind(window); window.fetch=(input,init={})=>{ const url=typeof input==='string'?input:input.url; const method=init.method||'GET'; return nativeFetch(input,init).then(async response=>{ const record={url,method,status:response.status}; if(method==='PUT') record.body=await response.clone().text(); window.__aimoNetworkLog.push(record); return response; }); }; true`,
    returnByValue: true
  });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: savePoint.x, y: savePoint.y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: savePoint.x, y: savePoint.y, button: 'left', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: savePoint.x, y: savePoint.y, button: 'left', clickCount: 1 });
  let persistedModel = null;
  let saveUiText = '';
  for (let attempt = 0; attempt < 12; attempt++) {
    const persistedStatus = await cdp.send('Runtime.evaluate', {
      expression: `fetch('/api/providers/codex/account-status').then(response => response.json())`,
      returnByValue: true,
      awaitPromise: true
    });
    persistedModel = persistedStatus.result?.value?.default_model ?? null;
    saveUiText = await readText();
    if (persistedModel === modelToSave || /Không lưu được model/.test(saveUiText)) break;
    await delay(500);
  }
  const requestLog = await cdp.send('Runtime.evaluate', {
    expression: 'window.__aimoNetworkLog || []', returnByValue: true
  });
  assert.equal(persistedModel, modelToSave, `The selected model should persist through the provider settings API. Requests: ${JSON.stringify(requestLog.result?.value)} UI: ${saveUiText.slice(-700)}`);

  const campaignJobId = process.env.AIMO_UI_CAMPAIGN_JOB_ID;
  if (campaignJobId) {
  await navigate(`${origin}/dispatch`);
  let managerText = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    managerText = await readText();
    if (managerText.includes(campaignJobId)) break;
    await delay(250);
  }
  assert.ok(managerText.includes(campaignJobId), 'The completed campaign should appear on the Trưởng phòng screen.');
  const openCampaignLog = await cdp.send('Runtime.evaluate', {
    expression: `(() => { const row = [...document.querySelectorAll('tr')].find(item => item.innerText.includes(${JSON.stringify(campaignJobId)})); const button = [...(row?.querySelectorAll('button') ?? [])].find(item => item.innerText.includes('Nhật ký')); if (!button) return false; button.click(); return true; })()`,
    returnByValue: true
  });
  assert.equal(openCampaignLog.result?.value, true, 'The Trưởng phòng screen should open the campaign execution log.');
  let managerLogText = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    managerLogText = await readText();
    if (managerLogText.includes('Tiến độ từng nhân viên') && managerLogText.includes('Media trong Kho Media')) break;
    await delay(250);
  }
  assert.ok(managerLogText.includes('Tiến độ từng nhân viên'), 'The manager screen should render real Agent steps.');
  assert.ok(managerLogText.includes('Content trong Kho Content'), 'The manager screen should render campaign posts.');
  assert.ok(managerLogText.includes('Media trong Kho Media'), 'The manager screen should render campaign media.');
  for (const role of ['Minh', 'Nam', 'Linh', 'Mai', 'Huy', 'An', 'Vy']) assert.ok(managerLogText.includes(role), `The manager screen should show ${role}'s real status or skip reason.`);
  for (const file of ['poster-FPT-01.png', 'poster-FPT-02.png', 'poster-FPT-03.png']) assert.ok(managerLogText.includes(file), `The manager screen should show ${file}.`);
  assert.ok(managerLogText.includes('completed'), 'The manager screen should show the completed job state.');

  await navigate(`${origin}/content`);
  let contentText = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    contentText = await readText();
    if (contentText.includes('FPT-01') && contentText.includes('FPT-03')) break;
    await delay(250);
  }
  for (const value of ['FPT-01', 'FPT-02', 'FPT-03', 'ready_for_review', 'blocked']) assert.ok(contentText.includes(value), `Kho Content should show ${value}.`);

  await navigate(`${origin}/media`);
  let mediaText = '';
  for (let attempt = 0; attempt < 40; attempt++) {
    mediaText = await readText();
    if (mediaText.includes('poster-FPT-01.png') && mediaText.includes('poster-FPT-03.png')) break;
    await delay(250);
  }
  for (const file of ['poster-FPT-01.png', 'poster-FPT-02.png', 'poster-FPT-03.png']) assert.ok(mediaText.includes(file), `Kho Media should show ${file}.`);
  assert.ok(mediaText.includes('Poster PNG render từ Poster Template Studio cục bộ'), 'Kho Media should identify template posters accurately.');
    console.log(`Campaign UI PASS: Trưởng phòng shows Agent progress; Kho Content shows 3 posts; Kho Media shows 3 template PNGs.`);
  }
  console.log(`Windows UI PASS: ChatGPT account retained, model/quota rendered, model ${modelToSave} selected and saved; Ubuntu text absent.`);
} finally {
  try { socket?.close(); } catch { /* The test page may already have closed. */ }
  await stopProcess(chrome);
  try {
    execFileSync(path.join(installDir, 'node.exe'), [path.join(installDir, 'desktop', 'launch.mjs'), '--stop'], {
      windowsHide: true, stdio: 'ignore', timeout: 30000
    });
  } catch { /* No service remains if startup failed. */ }
  const temp = path.resolve(os.tmpdir());
  const resolved = path.resolve(userDataDir);
  if (!path.relative(temp, resolved).startsWith('..') && !path.isAbsolute(path.relative(temp, resolved))) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}
