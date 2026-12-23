// Exercise only a disposable profile, never the current user's running service.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-accept-'));
const home = path.join(tmp, 'home');
const root = path.join(tmp, 'image');
const app = path.join(root, 'opt/ai-marketing-office');
const pkg = path.resolve(process.argv[2]);
const fresh = process.argv.includes('--fresh');
const fromIndex = process.argv.indexOf('--upgrade-from');
const previous = fromIndex >= 0 ? path.resolve(process.argv[fromIndex + 1]) : null;
function verifyPackage(pkg) {
  const name = path.basename(pkg);
  const result = run('sha256sum', ['--check', name + '.sha256'], {cwd: path.dirname(pkg)});
  assert.equal(result.trim(), name + ': OK');
  console.log('Verified release file:', pkg, run('sha256sum', [pkg]).split(' ')[0]);
}
const unit = 'aimo-smoke-' + process.pid + '.service';
const run = (cmd, args, opts) => execFileSync(cmd, args, { encoding: 'utf8', ...opts });
const systemctl = (...args) => run('systemctl', ['--user', ...args]);
const dpkg = (...args) => run('dpkg', ['--log=' + tmp + '/dpkg.log', '--root=' + root, '--force-not-root', '--force-script-chrootless', ...args]);
const runtimeUnit = path.join(process.env.XDG_RUNTIME_DIR, 'systemd/user', unit);
fs.mkdirSync(home);
const env = { HOME: home, PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' };
const importApp = (script) => import(pathToFileURL(path.join(app, 'desktop', script)));
async function waitFor(probe, what) {
  let last;
  for (let i = 0; i < 120; i++) {
    try { const result = await probe(); if (result) return result; }
    catch (error) { last = error; }
    await delay(200);
  }
  throw new Error(what, { cause: last });
}

// Inspect only our disposable Chrome instance via anonymous pipes (no debugging port).
async function checkServiceScreen(url) {
  const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--remote-debugging-pipe',
    '--window-size=1440,1080', '--disable-background-networking', '--no-first-run',
    '--user-data-dir=' + home + '/service-screen', url],
    { env, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0;
  const waiting = new Map();
  let input = '';
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data', data => {
    input += data;
    for (let end; (end = input.indexOf('\0')) !== -1;) {
      const event = JSON.parse(input.slice(0, end));
      input = input.slice(end + 1);
      waiting.get(event.id)?.(event);
    }
  });
  let sessionId;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const seq = ++id;
    const timeout = setTimeout(() => reject(new Error('Timeout: ' + method)), 8000);
    waiting.set(seq, event => {
      clearTimeout(timeout);
      waiting.delete(seq);
      if (event.error) reject(new Error(event.error.message));
      else resolve(event.result);
    });
    chrome.stdio[3].write(JSON.stringify({ method, id: seq, params, sessionId }) + '\0');
  });
  try {
    const target = await waitFor(async () => (await call('Target.getTargets')).targetInfos.find(t => t.type === 'page'), 'No Chrome tab');
    sessionId = (await call('Target.attachToTarget', {targetId:target.targetId, flatten:true})).sessionId;
    const evaluate = async expression => (await call('Runtime.evaluate', {expression,returnByValue:true})).result.value;
    await waitFor(() => evaluate('document.body.innerText.includes("Quản lý dịch vụ")'), 'Missing navigation');
    const click = async (selector, label) => {
      const find = `[...document.querySelectorAll('${selector}')].find(n=>n.getBoundingClientRect().width && n.innerText.trim() === '${label}')`;
      await waitFor(() => evaluate('!!' + find), 'No ' + label);
      await evaluate(find + '.click()');
    };
    const fill = async (selector, value) => {
      await waitFor(() => evaluate(`!!document.querySelector('${selector}')`), 'No ' + selector);
      await evaluate(`(()=>{const n=document.querySelector('${selector}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,${JSON.stringify(value)});n.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    };
    await click('.ant-menu-title-content', 'Quản lý Fanpage');
    await click('button', 'Thêm Fanpage');
    const hasText = fragment => evaluate('document.body.innerText.includes(' + JSON.stringify(fragment) + ')');
    const saved = () => waitFor(() => evaluate('![...document.querySelectorAll(".ant-modal")].some(el => el.getBoundingClientRect().width)'), 'Dialog did not close');
    await fill('#quick_name', 'Đà Nẵng');
    assert.equal(await evaluate('document.querySelector("#quick_id").value'), 'da-nang');
    if (process.env.AIMO_FANPAGE_SCREENSHOT) {
      await delay(500);
      const image = await call('Page.captureScreenshot', { format:'png' });
      fs.writeFileSync(process.env.AIMO_FANPAGE_SCREENSHOT, Buffer.from(image.data,'base64'), {flag:'wx'});
    }
    await click('button', 'Tạo Fanpage');
    await waitFor(() => hasText('ID: da-nang'), 'Name-only creation failed');
    await saved();
    await click('button', 'Thêm Fanpage');
    await fill('#quick_name', 'Đà Nẵng');
    assert.equal(await evaluate('document.querySelector("#quick_id").value'), 'da-nang-2');
    await fill('#quick_facebook_url', 'm.facebook.com/profile.php?id=100000123456789&ref=sample');
    await click('button', 'Tạo Fanpage');
    await waitFor(() => hasText('Page ID 100000123456789'), 'URL import failed');
    await saved();
    const edit = async id => {
      await click('tr[data-row-key="' + id + '"] button', 'Sửa');
      await waitFor(() => evaluate('document.querySelector(".ant-modal #id")?.value === "' + id + '"'), 'Wrong profile');
    };
    await edit('da-nang-2');
    await fill('.ant-modal #hotline', '0900000000');
    await click('button', 'Lưu thay đổi');
    await saved();
    await edit('test-page');
    await fill('.ant-modal #group', 'Nhóm thử');
    await click('button', 'Lưu thay đổi');
    await saved();
    await waitFor(() => hasText('Nhóm thử'), 'Legacy profile edit failed');
    await click('button', 'Thêm Fanpage');
    await fill('#quick_name', 'Trùng ID');
    await fill('#quick_facebook_url', 'https://www.facebook.com/100000123456789/');
    await click('button', 'Tạo Fanpage');
    await waitFor(() => hasText('Page ID hoặc URL Facebook đã có'), 'No duplicate warning');
    await click('button', 'Hủy');
    await saved();
    await edit('da-nang-2');
    const mouseClick = async expression => {
      const {x,y} = await evaluate(`(()=>{const n=${expression};n.scrollIntoView({block:"nearest"});const rect=n.getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}})()`);
      await call('Input.dispatchMouseEvent', {type:'mouseMoved',x,y});
      for (const type of ['mousePressed','mouseReleased']) {
        await call('Input.dispatchMouseEvent', {type,x,y,button:'left',clickCount:1});
      }
    };
    const select = async (id, label) => {
      const selector = `document.querySelector('#${id}').closest('.ant-select-selector')`;
      await waitFor(() => evaluate(`!!document.querySelector('#${id}')`), id);
      await delay(450);
      await mouseClick(selector);
      const option = `[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(n=>n.title === '${label}')`;
      await waitFor(() => evaluate('!!' + option), 'No option ' + label);
      await delay(450);
      await mouseClick(option);
      await waitFor(() => evaluate(`${selector}.innerText.includes('${label}')`), 'Selection not visible: ' + label);
      await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',windowsVirtualKeyCode:27});
      await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',windowsVirtualKeyCode:27});
    };
    await select('topic_codes', 'Công nghệ (technology)');
    await click('.ant-tabs-tab-btn', '3. Quy tắc Content');
    await fill('#footer_text', 'Chân bài đã lưu');
    await select('footer_scope', 'Tất cả chủ đề (all)');
    await click('button', 'Lưu thay đổi');
    await saved();
    await waitFor(() => hasText('Công nghệ (technology)'), 'Topic update failed');
    await click('button', 'Kết nối Facebook');
    await waitFor(() => hasText('META_APP_SECRET'), 'Missing Meta setup guidance');
    assert(await hasText('META_REDIRECT_URI'));
    assert(!await hasText('Xác nhận nhập'));
    assert(!await hasText('Cannot read properties'));
    await click('button', 'Đóng');
    await saved();
    console.log('PASS React name-only, ID suggestions, profile.php, duplicate rejection, hotline, legacy change with unvisited tabs, unconfigured Meta');
    await evaluate('[...document.querySelectorAll(".ant-menu-title-content")].find(item => item.textContent === "Quản lý dịch vụ").click()');
    await waitFor(() => evaluate('document.body.innerText.includes("Sao lưu và phục hồi")'), 'Service page failed');
    const contents = await evaluate('document.body.innerText');
    for (const fragment of ['Backend', 'Scheduler', 'Codex CLI', 'Facebook', 'Internet', 'Tạm dừng đăng bài', 'Khởi động lại dịch vụ', 'Dừng hệ thống an toàn']) {
      assert(contents.includes(fragment), 'Missing ' + fragment);
    }
    if (process.env.AIMO_SCREENSHOT) {
      const image = await call('Page.captureScreenshot', { format:'png' });
      fs.writeFileSync(process.env.AIMO_SCREENSHOT, Buffer.from(image.data,'base64'), {flag:'wx'});
    }
    await evaluate('[...document.querySelectorAll("button")].find(item => item.innerText.includes("Tạo bản sao")).click()');
    await waitFor(() => evaluate('!!document.querySelector(".ant-modal-confirm-btns .ant-btn-primary")'), 'No backup confirmation');
    await evaluate('document.querySelector(".ant-modal-confirm-btns .ant-btn-primary").click()');
    await waitFor(() => evaluate('document.body.innerText.includes("Đã lưu bản sao")'), 'Backup via React failed');
    console.log('PASS service controls and confirmed backup in React');
  } catch (error) {
    console.log((await call('Runtime.evaluate', {expression:'document.body.innerText.slice(-1300)',returnByValue:true})).result.value);
    throw error;
  } finally {
    chrome.kill('SIGTERM');
  }
}

let registered = false;
try {
  if (fresh) verifyPackage(pkg);
  // Test installation in an isolated dpkg database. Maintainer hooks must skip the host bus.
  const scripts = run('dpkg-deb', ['--ctrl-tarfile', pkg], {encoding: 'buffer'});
  for (const file of ['prerm', 'postinst']) {
    assert.match(run('tar', ['-xOf', '-', './' + file], { input: scripts }), /DPKG_ROOT/);
  }
  fs.mkdirSync(path.join(root, 'var/lib/dpkg'), { recursive: true });
  const hostPackages = fs.readFileSync('/var/lib/dpkg/status', 'utf8').split('\n\n');
  fs.writeFileSync(path.join(root, 'var/lib/dpkg/status'), hostPackages.filter(p => !p.startsWith('Package: ai-marketing-office\n')).join('\n\n'));
  fs.cpSync('/var/lib/dpkg/info', path.join(root, 'var/lib/dpkg/info'), { recursive: true, filter: file => file.endsWith('/info') || (file.endsWith('.list') && !file.endsWith('/ai-marketing-office.list')) });
  const oldFiles = new Map();
  const scheduled = '2099-05-01T08:00:00+07:00';
  const settings = 'PUBLISHING_ENABLED=true\nSCHEDULER_ENABLED=true\n';
  const sample = { id: 'test-page', name: 'Nghiệm thu', status: 'active', topics: ['football'],
    footer: { text: 'Giữ nguyên', scope: 'all' }, offers: { items: [{ name: 'Mẫu', extra: 'keep' }] } };
  if (previous) {
    verifyPackage(previous);
    assert.equal(run('dpkg-deb', ['-f', previous, 'Version']).trim(), '3.0.1');
    const controlTar = run('dpkg-deb', ['--ctrl-tarfile', previous], {encoding:'buffer'});
    for (const file of ['prerm', 'postinst']) assert.match(run('tar', ['-xOf', '-', './' + file], {input:controlTar}), /DPKG_ROOT/);
    dpkg('--install', previous);
    run(path.join(app, 'node'), ['--input-type=module', '-e',
      "import { setup } from './desktop/common.mjs'; import { initialize } from './desktop/storage.mjs'; setup(); initialize();"], { cwd: app, env });
    const oldHome = path.join(home, '.local/share/ai-marketing-office');
    const oldRoot = path.join(oldHome, 'workspace');
    const database = path.join(oldRoot, 'data/v2-db.json');
    const post = { uid: 'test', scheduled_at: scheduled, v2_status: 'draft', caption: 'Nội dung cũ' };
    fs.writeFileSync(database, JSON.stringify({ ...JSON.parse(fs.readFileSync(database)), posts:[post] }));
    fs.writeFileSync(path.join(oldRoot, 'knowledge/fanpages/test-page.json'), JSON.stringify(sample));
    fs.writeFileSync(path.join(oldRoot, 'data/uploads/image.bin'), 'sample');
    fs.writeFileSync(path.join(oldHome, 'settings.env'), settings);
    for (const name of ['settings.env','meta.key','workspace/data/v2-db.json','workspace/knowledge/fanpages/test-page.json','workspace/data/uploads/image.bin']) {
      const file = path.join(oldHome, name);
      oldFiles.set(file, fs.readFileSync(file));
    }
  } else if (!fresh) {
    // A synthetic earlier package exercises dpkg's upgrade path without inventing a historical binary.
    const prior = path.join(tmp, 'prior');
    fs.mkdirSync(path.join(prior, 'DEBIAN'), {recursive:true});
    fs.writeFileSync(path.join(prior, 'DEBIAN/control'), run('dpkg-deb', ['-f', pkg]).replace(/^Version: .+$/m, 'Version: 2.9.9~fixture'));
    run('dpkg-deb', ['--build', '--root-owner-group', prior, prior + '.deb']);
    dpkg('--install', prior + '.deb');
  }
  dpkg('--install', pkg);
  for (const [file, bytes] of oldFiles) assert.deepEqual(fs.readFileSync(file), bytes);
  if (previous) console.log('PASS dpkg upgrade from 3.0.1 with identical brand, content, scheduled time, media, settings and key files');
  assert.equal(run(path.join(app, 'node'), ['--version']).trim(), 'v22.24.0');
  assert(!fs.existsSync(path.join(app, 'data')) && !fs.existsSync(path.join(app, 'knowledge/fanpages')));
  console.log('PASS dpkg install in isolated root and bundled runtime');
  // Preserve the actual login session environment for systemctl, use a disposable HOME for the app.
  // Isolate the temporary install even if the real service is already running.
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const testPort = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const commonFile = path.join(app, 'desktop/common.mjs');
  const common = fs.readFileSync(commonFile, 'utf8');
  assert.match(common, /export const port = 39831;/);
  fs.writeFileSync(commonFile, common.replace('port = 39831;', 'port = ' + testPort + ';'));
  console.log('Isolated port in temporary install', testPort);
  const accountHome = process.env.HOME;
  process.env.HOME = home;
  const { profile, workspaceRoot, origin, backupDir } = await importApp('common.mjs');
  const { control } = await importApp('protocol.mjs');
  process.env.HOME = accountHome;
  assert(profile.startsWith(home + '/'));
  assert.equal(await control('probe'), null, 'Port in use, refusing to interrupt an existing service');
  fs.mkdirSync(path.join(workspaceRoot, 'knowledge/fanpages'), { recursive: true });
  fs.mkdirSync(path.join(workspaceRoot, 'data/uploads'), { recursive: true });
  const db = path.join(workspaceRoot, 'data/v2-db.json');
  const brand = path.join(workspaceRoot, 'knowledge/fanpages/test-page.json');
  const asset = path.join(workspaceRoot, 'data/uploads/image.bin');
  if (!previous) {
    fs.writeFileSync(brand, JSON.stringify(sample));
    fs.writeFileSync(asset, 'sample');
    fs.writeFileSync(db, JSON.stringify({ schema_version: '2.1', posts: [{ uid: 'test', scheduled_at: scheduled, v2_status: 'draft' }] }));
    fs.writeFileSync(path.join(profile, 'settings.env'), settings);
  }
  fs.writeFileSync(path.join(profile, 'enabled'), 'test');
  const original = fs.readFileSync(path.join(root, 'usr/lib/systemd/user/ai-marketing-office.service'), 'utf8');
  fs.mkdirSync(path.dirname(runtimeUnit), { recursive: true });
  fs.writeFileSync(runtimeUnit, original.replaceAll('/opt/ai-marketing-office', app).replace('%h/', home + '/')
    .replace('[Service]', '[Service]\nEnvironment=HOME=' + home + ' PATH=' + env.PATH + ' CODEX_HOME=' + home + '/.codex'), {flag:'wx'});
  registered = true;
  systemctl('daemon-reload');
  systemctl('start', unit);
  await waitFor(async () => (await control('probe'))?.ticket, 'Startup failed');
  const {ticket} = await control('open');
  const open = () => fetch(origin + '/_open/' + ticket, { redirect: 'manual' });
  const session = await open();
  assert.equal(session.status, 303);
  assert.equal((await open()).status, 403);
  const cookie = session.headers.get('set-cookie').split(';')[0];
  const api = async (url, body, extra = {}) => fetch(origin + '/api/' + url, {
    headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', ...extra },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
  });
  const json = async (...args) => {
    const result = await api(...args);
    const parsed = await result.json();
    assert(result.ok, parsed.error);
    return parsed;
  };
  const action = (name, id) => json('service/' + name, { confirm: name, id });
  const status = () => json('service');
  const waitRestart = pid => waitFor(async () => {
    const next = await status();
    return next.pid !== pid && next;
  }, 'Restart failed');
  assert.equal((await fetch(origin + '/api/dashboard')).status, 401);
  assert.equal((await api('service/stop', {confirm:'stop'}, {Origin:'http://127.0.0.1:5173'})).status, 403);
  assert.equal((await api('service/stop', {})).status, 400);
  assert.equal((await api('service/restore', { confirm: 'restore', id: '../data' })).status, 400);
  assert.match(await (await fetch(origin + '/service')).text(), /aimo-desktop/);
  const first = await status();
  const version = run('dpkg-deb', ['-f', pkg, 'Version']).trim();
  assert.equal(first.version, version);
  assert.equal(path.basename(pkg), 'ai-marketing-office_' + version + '_amd64.deb');
  console.log('Service version', first.version, 'PID', first.pid, 'Scheduler active', first.scheduler);
  assert(first.scheduler && first.browser && first.vietnamese && first.backups.length === 1);
  assert.equal(first.facebook, 'not_configured');
  assert.equal(JSON.parse(fs.readFileSync(db)).schema_version, '3.0');
  assert.equal(fs.statSync(profile).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(profile, 'meta.key')).mode & 0o777, 0o600);
  const duplicate = spawnSync(path.join(app, 'node'), [path.join(app, 'BackEnd/src/desktop.js')], { env, timeout: 5000 });
  assert.equal(duplicate.status, 73);
  assert.equal((await status()).pid, first.pid);
  if (previous) {
    assert.equal(JSON.parse(fs.readFileSync(db)).posts[0].caption, 'Nội dung cũ');
    assert.equal(fs.readFileSync(brand, 'utf8'), JSON.stringify(sample));
    for (const [file, bytes] of oldFiles) if (file !== db) assert.deepEqual(fs.readFileSync(file), bytes);
  }
  console.log('PASS systemd user unit, scheduler, single instance, session checks, upgrade backup and permissions');

  // Use the packaged desktop entry with only its installation path relocated.
  const entry = path.join(tmp, 'ai-marketing-office.desktop');
  fs.writeFileSync(entry, fs.readFileSync(path.join(root, 'usr/share/applications/ai-marketing-office.desktop'), 'utf8')
    .replaceAll('/opt/ai-marketing-office', app));
  const browser = path.join(tmp, 'test-browser');
  fs.writeFileSync(browser, '#!/bin/sh\nexec /usr/bin/google-chrome --headless=new --user-data-dir="$HOME/chrome" --no-first-run --disable-background-networking --window-size=1440,980 --virtual-time-budget=5000 --dump-dom "${1#--app=}" > "$HOME/dom" 2>"$HOME/chrome.log"\n', {mode:0o700});
  run('gio', ['launch', entry], { env: { ...process.env, ...env, CHROME_BIN: browser }, stdio: 'ignore' });
  const dom = await waitFor(() => fs.existsSync(home + '/dom') && fs.readFileSync(home + '/dom', 'utf8'), 'Chrome failed');
  assert(dom.includes('Quản lý dịch vụ'), dom.split('<body>').pop().replace(/<[^>]+>/g,' ').slice(-600));
  assert.match(dom, /Tổng quan/);
  assert(!dom.includes('Hãy mở lại AI Marketing Office'));
  assert.equal((await status()).pid, first.pid);
  console.log('PASS gio launch, splash, production React in Chrome headless and background after close');
  const next = await control('open');
  await checkServiceScreen(origin + '/_open/' + next.ticket);
  assert.equal((await status()).backups.length, 2);
  const {fanpages} = await json('fanpages');
  assert.equal(fanpages.length, 3);
  assert.deepEqual(fanpages.find(p => p.id === 'da-nang').topics, []);
  const saved = fanpages.find(p => p.id === 'da-nang-2');
  assert.equal(saved.facebook_url, 'https://www.facebook.com/profile.php?id=100000123456789');
  assert.equal(saved.cta_rules.verified_contacts[0].value, '0900000000');
  assert.equal(saved.topics[0].code, 'technology');
  assert.equal(saved.footer.text, 'Chân bài đã lưu');
  assert.equal(saved.footer.scope, 'all');
  console.log('PASS persisted topic and footer updates through React');
  const legacy = JSON.parse(fs.readFileSync(brand));
  assert.equal(legacy.group, 'Nhóm thử');
  assert.deepEqual(legacy.offers.items, sample.offers.items);
  assert.equal(legacy.footer.scope, 'all');
  assert.equal(legacy.footer.text, 'Giữ nguyên');
  assert.equal(legacy.topics[0].code, 'football');
  const png = await api('poster-templates/render-png', { template_code: 'brand-general', size_code: 'square', title: 'Tiếng Việt' });
  assert.equal(png.status, 200);
  const bytes = Buffer.from(await png.arrayBuffer());
  assert.equal(bytes.readUInt32BE(16), 1080);
  assert.equal(bytes.readUInt32BE(20), 1080);
  const {job} = await json('chat-dispatch', { request_text:'Kiểm tra đường dẫn thủ công', page_ids:['test-page'], topics:['football'], post_count:1, provider_id:'manual_antigravity' });
  await json('jobs/' + job.job_id + '/confirm', {});
  await waitFor(async () => (await json('jobs')).jobs[0].status === 'waiting_for_user', 'Manual dispatch failed');
  console.log('PASS real Chromium PNG and Manual Antigravity dispatch (no remote AI or Meta)');
  const {id} = await action('backup');
  assert(!fs.existsSync(path.join(backupDir, id, 'meta.key')));
  fs.writeFileSync(asset, 'change');
  fs.writeFileSync(brand, '{}');
  await action('restore', id);
  const restored = await waitRestart(first.pid);
  assert(restored.paused && !restored.scheduler);
  assert.equal(fs.readFileSync(asset, 'utf8'), 'sample');
  assert.equal(JSON.parse(fs.readFileSync(brand)).name, 'Nghiệm thu');
  assert.equal(JSON.parse(fs.readFileSync(db)).posts[0].scheduled_at, scheduled);
  await action('resume');
  assert((await status()).scheduler);
  await action('pause');
  await action('restart');
  const restarted = await waitRestart(restored.pid);
  assert(restarted.paused && !restarted.scheduler);
  systemctl('kill', '--kill-whom=main', '--signal=SIGKILL', unit);
  const recovered = await waitRestart(restarted.pid);
  assert(recovered.paused);
  await action('stop');
  await waitFor(async () => (await control('probe')) === null, 'Stop failed');
  console.log('PASS backup, restore, restart, persistent pause, crash recovery and safe stop');
  dpkg('--install', pkg);
  assert.equal(JSON.parse(fs.readFileSync(db)).posts[0].scheduled_at, scheduled);
  dpkg('--remove', 'ai-marketing-office');
  assert(!fs.existsSync(path.join(app, 'node')) && fs.existsSync(brand) && fs.existsSync(asset) && fs.existsSync(db));
  console.log('PASS isolated dpkg reinstall and remove, data preserved');
  if (fresh) verifyPackage(pkg);
} catch (error) {
  if (registered) console.log(run('journalctl', ['--user','-u',unit,'-n','20','--no-pager']));
  if (fs.existsSync(home + '/chrome.log')) console.log(fs.readFileSync(home + '/chrome.log','utf8').slice(-800));
  throw error;
} finally {
  if (registered) {
    try { systemctl('stop', unit); } finally {
      fs.unlinkSync(runtimeUnit);
      systemctl('daemon-reload');
    }
  }
  fs.rmSync(tmp, {recursive:true, force:true});
}
