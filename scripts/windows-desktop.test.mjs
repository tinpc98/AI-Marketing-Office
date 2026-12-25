import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { createWindowsSystemBrowserOpener } from '../desktop/windows-external.mjs';
import { createDesktopCodexProvider } from '../desktop/codex-provider.mjs';
import { fileURLToPath } from 'node:url';
import { createPngIco, inspectWindowsIco, inspectWindowsNSISInstaller, inspectWindowsX64Executable } from '../desktop/windows-package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function png256() {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(256, 16);
  png.writeUInt32BE(256, 20);
  return png;
}

test('Windows installer icon is a valid PNG-backed 256px ICO entry', () => {
  const ico = createPngIco(png256());
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 1);
  assert.equal(ico.readUInt32LE(14), 24);
  assert.equal(ico.readUInt32LE(18), 22);
  assert.equal(ico.subarray(22, 30).toString('hex'), '89504e470d0a1a0a');
  assert.throws(() => createPngIco(Buffer.from('not png')));
});

test('Static Windows icon is valid and can be staged without browser rasterization', () => {
  const icon = inspectWindowsIco(path.join(root, 'desktop', 'icon.ico'));
  assert.equal(icon.entries, 1);
  assert.match(fs.readFileSync(path.join(root, 'desktop', 'build.mjs'), 'utf8'), /const staticIcon = path\.join\(root, 'desktop\/icon\.ico'\)/);
});

test('Windows release inspection accepts x64 PE headers and rejects invalid architecture', () => {
  const pe = Buffer.alloc(0x100);
  pe.write('MZ', 0, 'ascii');
  pe.writeUInt32LE(0x80, 0x3c);
  pe.write('PE\0\0', 0x80, 'binary');
  pe.writeUInt16LE(0x8664, 0x84);
  assert.deepEqual(inspectWindowsX64Executable(pe), { architecture: 'x64', size: pe.length });
  pe.writeUInt16LE(0xaa64, 0x84);
  assert.throws(() => inspectWindowsX64Executable(pe), /x64/);
  pe.writeUInt16LE(0x14c, 0x84);
  assert.deepEqual(inspectWindowsNSISInstaller(pe), { bootstrap: 'x86 NSIS', payload: 'x64', size: pe.length });
});

test('Windows release build has no Ubuntu, 7-Zip, Python, or shell dependency', () => {
  const build = fs.readFileSync(path.join(root, 'desktop', 'build.mjs'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(packageJson.version, /^\d+\.\d+\.\d+$/);
  assert.equal(packageJson.scripts.release, 'node desktop/build.mjs');
  assert.doesNotMatch(build, /dpkg-deb|desktop-file-validate|\b(?:7z|7za|7zz|python3|powershell|cmd\.exe)\b/i);
  assert.match(build, /AI-Marketing-Office-\$\{version\}-win-x64\.exe/);
  assert.match(build, /--configLoader', 'runner/);
  assert.match(build, /@primno\/dpapi\/prebuilds\/win32-x64/);
  assert.match(build, /Unexpected native dependency in Windows x64 payload/);
  assert.match(build, /AIMO_REPLACE_RELEASE !== '1'/);
  assert.match(build, /'desktop\/windows-external\.mjs'/, 'The packaged backend must include the Windows Facebook Login opener.');
  assert.match(build, /'desktop\/codex-provider\.mjs'/, 'The packaged backend must include the desktop Codex settings-path helper.');
  assert.match(build, /previousMetadata/);
});

test('Installed desktop Codex provider persists the default model inside the user data directory', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-model-provider-'));
  try {
    const provider = createDesktopCodexProvider(tempRoot, {
      resolveCodexEntry: () => ({ executable: 'codex.exe', prefixArgs: [] })
    });
    provider.getAccountStatus = async () => ({ available: true, models: [{ slug: 'fixture-model' }] });
    await provider.setDefaultModel('fixture-model');
    const settings = JSON.parse(fs.readFileSync(path.join(tempRoot, 'data', 'codex-provider-settings.json'), 'utf8'));
    assert.equal(settings.default_model, 'fixture-model');
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Windows Facebook Login opens only the validated Meta OAuth URL with the system browser', async () => {
  const calls = [];
  let unrefCalled = false;
  const child = new EventEmitter();
  child.unref = () => { unrefCalled = true; };
  const open = createWindowsSystemBrowserOpener({
    platform: 'win32', systemRoot: 'C:\\Windows',
    spawnProcess: (...args) => { calls.push(args); queueMicrotask(() => child.emit('spawn')); return child; }
  });
  const target = 'https://www.facebook.com/v27.0/dialog/oauth?client_id=fixture&response_type=code';
  await open(target);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'C:\\Windows\\explorer.exe');
  assert.deepEqual(calls[0][1], [target]);
  assert.equal(calls[0][2].shell, false);
  assert.equal(calls[0][2].detached, true);
  assert.equal(unrefCalled, true);
  await assert.rejects(open('https://www.facebook.com.evil.test/v27.0/dialog/oauth'), /URL Facebook Login/);
  await assert.rejects(open('http://www.facebook.com/v27.0/dialog/oauth'), /URL Facebook Login/);
  await assert.rejects(open('https://www.facebook.com/v27.0/dialog/oauth#token'), /URL Facebook Login/);
  await assert.rejects(open('https://www.facebook.com/v27.0/dialog/logout'), /URL Facebook Login/);
  await assert.rejects(createWindowsSystemBrowserOpener({ platform: 'linux' })(target), /chỉ khả dụng trên Windows/);
});

test('Fanpage Manager uses the Windows Facebook wizard without Ubuntu settings instructions', () => {
  const fanpagesPage = fs.readFileSync(path.join(root, 'FrontEnd', 'src', 'pages', 'FanpagesPage.tsx'), 'utf8');
  const wizard = fs.readFileSync(path.join(root, 'FrontEnd', 'src', 'components', 'FacebookConnectionWizard.tsx'), 'utf8');
  const oldActions = fs.readFileSync(path.join(root, 'FrontEnd', 'src', 'components', 'FanpageActions.tsx'), 'utf8');
  assert.match(fanpagesPage, /FacebookConnectionWizard as ImportFacebookPages/);
  assert.match(wizard, /Đăng nhập với Facebook/);
  assert.match(wizard, /DPAPI CurrentUser/);
  assert.doesNotMatch(wizard + oldActions, /Trên Ubuntu|settings\.env/);
});
