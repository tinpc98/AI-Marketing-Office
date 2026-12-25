import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { control } from '../desktop/protocol.mjs';
import { origin } from '../desktop/common.mjs';
import { inspectWindowsNSISInstaller } from '../desktop/windows-package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.platform !== 'win32') throw new Error('Installed desktop smoke test must run on Windows.');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const artifact = path.resolve(process.argv[2] || path.join(root, 'release', `AI-Marketing-Office-${version}-win-x64.exe`));
const hash = createHash('sha256').update(fs.readFileSync(artifact)).digest('hex');
const filename = path.basename(artifact);
inspectWindowsNSISInstaller(artifact);
const manifest = fs.readFileSync(path.join(path.dirname(artifact), 'SHA256SUMS'), 'utf8');
assert.ok(manifest.split(/\r?\n/).includes(`${hash}  ${filename}`), 'SHA256SUMS must match the release installer.');

const installDir = path.join(process.env.LOCALAPPDATA, 'Programs', 'AI Marketing Office');
const installedExe = path.join(installDir, 'AI Marketing Office.exe');
const desktopShortcut = path.join(process.env.USERPROFILE, 'Desktop', 'AI Marketing Office.lnk');
const startShortcut = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'AI Marketing Office', 'AI Marketing Office.lnk');
for (const [label, file] of [['installed launcher', installedExe], ['Desktop shortcut', desktopShortcut], ['Start Menu shortcut', startShortcut]]) {
  assert.ok(fs.existsSync(file), `${label} missing at ${file}; install this release before running test:desktop.`);
}

let launcher;
try {
  launcher = spawn(installedExe, ['--background'], { windowsHide: true, detached: true, stdio: 'ignore' });
  launcher.unref();
  let probe;
  for (let attempt = 0; attempt < 80; attempt++) {
    try { probe = await control('probe'); } catch (error) {
      if (/cổng 39831/.test(error.message)) throw error;
    }
    if (probe?.ticket) break;
    await delay(500);
  }
  assert.ok(probe?.ticket, 'Backend did not become ready on 127.0.0.1:39831.');

  const open = await control('open');
  const sessionResponse = await fetch(`${origin}/_open/${open.ticket}`, { redirect: 'manual' });
  assert.equal(sessionResponse.status, 303, 'Launcher should issue a one-use local session.');
  const cookie = sessionResponse.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie, 'The local session cookie was not issued.');
  const serviceResponse = await fetch(`${origin}/api/service`, { headers: { cookie } });
  assert.equal(serviceResponse.status, 200);
  const status = await serviceResponse.json();
  assert.equal(status.version, version);
  assert.equal(status.codex.provider_id, 'codex_cli');
  assert.equal(status.codex.ready, true, 'The installed service should detect the signed-in official Codex CLI on this machine.');
  assert.equal(typeof status.autostart, 'boolean');
  const accountResponse = await fetch(`${origin}/api/providers/codex/account-status`, { headers: { cookie } });
  assert.equal(accountResponse.status, 200, 'The installed service should expose the read-only model and quota probe.');
  const account = await accountResponse.json();
  assert.equal(account.authenticated, true);
  assert.ok(Array.isArray(account.models));
  console.log(`ChatGPT probe: app-server ${account.available ? 'available' : 'unavailable'}, ${account.models.length} visible model(s), ${account.rate_limits?.windows?.length ?? 0} usage window(s). Scheduler configured ${status.schedulerConfigured}, publishing configured ${status.publishing}.`);
  const updateStartup = async enabled => fetch(`${origin}/api/service/autostart`, {
    method: 'POST',
    headers: { cookie, origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'autostart', enabled })
  });
  const initialStartup = status.autostart;
  try {
    const changed = await updateStartup(!initialStartup);
    assert.equal(changed.status, 200, 'The startup option should update without elevation or stored credentials.');
    const changedStatus = await fetch(`${origin}/api/service`, { headers: { cookie } }).then(response => response.json());
    assert.equal(changedStatus.autostart, !initialStartup);
  } finally {
    const restored = await updateStartup(initialStartup);
    assert.equal(restored.status, 200, 'The desktop smoke test must restore the original startup preference.');
  }
  assert.ok(fs.existsSync(path.join(process.env.LOCALAPPDATA, 'AI Marketing Office', 'workspace')));
  console.log(`Installed service OK: v${status.version}, PID ${status.pid}, Codex ${status.codex.version}, startup ${status.autostart ? 'on' : 'off'}.`);
} finally {
  try {
    execFileSync(path.join(installDir, 'node.exe'), [path.join(installDir, 'desktop', 'launch.mjs'), '--stop'], {
      windowsHide: true, stdio: 'ignore', timeout: 30000
    });
  } catch { /* No service remains if startup failed. */ }
  if (launcher && !launcher.killed) launcher.kill();
}
