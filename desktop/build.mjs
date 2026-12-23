import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { install as root } from './common.mjs';

const runtime = '22.24.0';
const tools = path.resolve(process.env.AIMO_TOOLS || '.build-tools');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version;
const release = path.join(root, 'release');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-dist-'));
const checksum = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = (command, args, cwd = work) => execFileSync(command, args, { cwd, stdio: 'inherit' });
const copy = (source, dest) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(source, dest, { recursive: true, filter: file => {
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Unexpected symlink: ' + file);
    return true;
  } });
};
const stage = (target, names) => names.forEach(name => copy(path.join(root, name), path.join(target, name)));
const write = (file, content, mode = 0o644) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode });
};

function prepareRuntime(target, platform) {
  const linux = platform === 'linux';
  const dir = 'node-v' + runtime + '-' + (linux ? 'linux' : 'win') + '-x64';
  const file = dir + (linux ? '.tar.xz' : '.zip');
  const expected = linux ? 'd97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2'
    : '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366';
  const archive = path.join(tools, file);
  if (!fs.existsSync(archive)) run('curl', ['-fSL', '--retry', '2', 'https://nodejs.org/dist/v' + runtime + '/' + file, '-o', archive]);
  if (checksum(archive) !== expected) throw new Error('Invalid checksum: ' + file);
  if (linux) run('tar', ['-xf', archive, dir + '/bin/node', dir + '/LICENSE']);
  else run('unzip', ['-q', archive, dir + '/node.exe', dir + '/LICENSE']);
  const binary = linux ? 'node' : 'node.exe';
  copy(path.join(work, dir, linux ? 'bin/node' : binary), path.join(target, binary));
  fs.chmodSync(path.join(target, binary), 0o755);
  copy(path.join(work, dir, 'LICENSE'), path.join(target, 'NODE-LICENSE.txt'));
}

const frontend = path.join(work, 'FrontEnd');
function buildUI() {
  stage(work, ['shared', 'FrontEnd/package.json', 'FrontEnd/package-lock.json', 'FrontEnd/src', 'FrontEnd/index.html',
    'FrontEnd/vite.config.ts', 'FrontEnd/postcss.config.js', 'FrontEnd/tailwind.config.js', 'FrontEnd/tsconfig.json']);
  run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], frontend);
  run('npm', ['run', 'build'], frontend);
  const index = path.join(frontend, 'dist/index.html');
  write(index, fs.readFileSync(index, 'utf8').replace('<head>', '<head><meta name="aimo-desktop" content="true"><link rel="icon" href="/icon.svg">'));
  copy(path.join(root, 'desktop/icon.svg'), path.join(frontend, 'dist/icon.svg'));
}

function payload(target, platform) {
  stage(target, ['shared/facebook.js', 'BackEnd/package.json', 'BackEnd/package-lock.json', 'BackEnd/src', 'package.json',
    'AGENTS.md', '.agents/skills', 'workflows/content-pipeline.md', 'knowledge/topics.json',
    'knowledge/content-categories.json', 'knowledge/templates/fanpage.json', 'examples/posts.demo.json',
    'examples/sources.demo.json', 'scripts/check.mjs', 'scripts/log-activity.mjs', 'scripts/backup-core.mjs',
    'desktop/common.mjs', 'desktop/storage.mjs', 'desktop/protocol.mjs', 'desktop/launch.mjs',
    'desktop/icon.svg', 'desktop/splash.html']);
  copy(path.join(frontend, 'dist'), path.join(target, 'FrontEnd/dist'));
  run('npm', ['ci', '--omit=dev', '--os=' + platform, '--cpu=x64', '--no-bin-links', '--ignore-scripts', '--no-audit', '--no-fund'], path.join(target, 'BackEnd'));
  for (const name of fs.readdirSync(target, { recursive: true })) {
    const file = path.join(target, name);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || /\.(node|exe|dll|key|pem|log)$/i.test(name)) throw new Error('Unexpected dependency file: ' + name);
    fs.chmodSync(file, stat.isDirectory() ? 0o755 : 0o644);
  }
  prepareRuntime(target, platform);
}

function linuxDeb() {
  const deb = path.join(work, 'deb');
  const dest = path.join(deb, 'opt/ai-marketing-office');
  payload(dest, 'linux');
  const linux = path.join(root, 'desktop/linux');
  const unit = 'ai-marketing-office.service';
  const units = path.join(deb, 'usr/lib/systemd/user');
  copy(path.join(linux, unit), path.join(units, unit));
  fs.mkdirSync(path.join(units, 'default.target.wants'));
  fs.symlinkSync('../' + unit, path.join(units, 'default.target.wants', unit));
  const desktop = 'ai-marketing-office.desktop';
  run('desktop-file-validate', [path.join(linux, desktop)]);
  copy(path.join(linux, desktop), path.join(deb, 'usr/share/applications', desktop));
  copy(path.join(root, 'desktop/icon.svg'), path.join(deb, 'usr/share/icons/hicolor/scalable/apps/ai-marketing-office.svg'));
  for (const name of ['postinst', 'prerm']) {
    run('sh', ['-n', path.join(linux, name)]);
    write(path.join(deb, 'DEBIAN', name), fs.readFileSync(path.join(linux, name)), 0o755);
  }
  write(path.join(deb, 'DEBIAN/control'), [
    'Package: ai-marketing-office', 'Version: ' + version, 'Architecture: amd64', 'Section: utils', 'Priority: optional',
    'Maintainer: AI Marketing Office <support@localhost.invalid>',
    'Depends: libc6 (>= 2.28), libstdc++6, libgcc-s1, systemd, libpam-systemd, fontconfig, fonts-noto-core, xdg-utils, zenity, x-www-browser | firefox | google-chrome-stable | chromium-browser',
    'Description: AI Marketing Office - local React UI, Node.js backend and scheduler', ''
  ].join('\n'));
  fs.chmodSync(deb, 0o755);
  for (const name of fs.readdirSync(deb, {recursive:true})) {
    const file = path.join(deb, name);
    const stat = fs.lstatSync(file);
    if (!stat.isSymbolicLink()) fs.chmodSync(file, stat.isDirectory() || (stat.mode & 0o111) ? 0o755 : 0o644);
  }
  const out = path.join(work, 'ai-marketing-office_' + version + '_amd64.deb');
  run('dpkg-deb', ['--root-owner-group', '-Zzstd', '-z10', '--build', deb, out]);
  return out;
}

function windowsExe() {
  const payloadDir = path.join(work, 'windows');
  payload(payloadDir, 'win32');
  stage(payloadDir, ['desktop/windows-boot.mjs']);
  const ico = path.join(work, 'icon.ico');
  run('python3', ['-c', [
    'import gi,sys', 'gi.require_version("GdkPixbuf","2.0")', 'from gi.repository import GdkPixbuf',
    'GdkPixbuf.Pixbuf.new_from_file_at_size(sys.argv[1],64,64).savev(sys.argv[2],"ico",[],[])'
  ].join('\n'), path.join(root, 'desktop/icon.svg'), ico]);
  const nsis = (file, defs) => run('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', '-DICONFILE=' + ico,
    ...Object.entries(defs).map(([key, value]) => '-D' + key + '=' + value), path.join(root, 'desktop/windows', file)]);
  nsis('launcher.nsi', { LAUNCHER: path.join(payloadDir, 'AI Marketing Office.exe') });
  const out = path.join(work, 'AI-Marketing-Office-' + version + '-win-x64.exe');
  const deletion = path.join(work, 'delete.nsh');
  // Delete only installed files. Never recursively delete a user-writable install directory.
  const items = fs.readdirSync(payloadDir, {recursive:true}).sort((a, b) => b.length - a.length);
  write(deletion, items.map(name => {
    if (/["$\r\n]/.test(name)) throw new Error('Invalid NSIS filename.');
    const op = fs.statSync(path.join(payloadDir, name)).isDirectory() ? 'RMDir' : 'Delete';
    return op + ' "$INSTDIR\\' + name.replaceAll('/', '\\') + '"';
  }).join('\n'));
  nsis('installer.nsi', { OUTPUT: out, PAYLOAD: payloadDir, DELETEFILES: deletion, VERSION: version });
  run('7z', ['t', out]);
  return out;
}

function publishDeb(file) {
  const name = path.basename(file);
  const target = path.join(release, name);
  const partial = target + '.' + process.pid + '.part';
  const expected = checksum(file);
  try {
    fs.copyFileSync(file, partial, fs.constants.COPYFILE_EXCL);
    if (checksum(partial) !== expected) throw new Error('DEB changed while copying');
    fs.chmodSync(partial, 0o444);
    fs.renameSync(partial, target);
  } finally {
    fs.rmSync(partial, { force: true });
  }

  // Validate the actual release path, including the payload, before recording its checksum.
  const signature = Buffer.from('!<arch>\n');
  const fd = fs.openSync(target, 'r');
  const header = Buffer.alloc(signature.length);
  try { fs.readSync(fd, header); } finally { fs.closeSync(fd); }
  if (!signature.equals(header)) throw new Error('Invalid ar header in release/' + name);
  run('file', [target]);
  run('dpkg-deb', ['--info', target]);
  execFileSync('dpkg-deb', ['--contents', target], {stdio: ['ignore', 'ignore', 'inherit']});
  const packagedVersion = execFileSync('dpkg-deb', ['-f', target, 'Version'], {encoding:'utf8'}).trim();
  if (packagedVersion !== version || checksum(target) !== expected) throw new Error('DEB version or checksum mismatch');
  const line = expected + '  ' + name;
  write(target + '.sha256', line + '\n');
  run('sha256sum', ['--check', name + '.sha256'], release);
  return line;
}

try {
  fs.mkdirSync(tools, { recursive: true });
  fs.mkdirSync(release, { recursive: true });
  const manifest = path.join(release, 'SHA256SUMS');
  const ubuntuOnly = process.argv.includes('--ubuntu-only');
  const windows = [];
  if (ubuntuOnly && fs.existsSync(manifest)) {
    for (const line of fs.readFileSync(manifest, 'utf8').split(/\r?\n/)) {
      const match = /^([a-f0-9]{64})  (AI-Marketing-Office-[\d.]+-win-x64\.exe)$/.exec(line);
      if (!match) continue;
      if (checksum(path.join(release, match[2])) !== match[1]) throw new Error('Existing Windows checksum mismatch');
      windows.push(line);
    }
  }
  buildUI();
  const debLine = publishDeb(linuxDeb());
  if (!ubuntuOnly) {
    const file = windowsExe();
    const name = path.basename(file);
    copy(file, path.join(release, name));
    windows.push(checksum(file) + '  ' + name);
  }
  write(manifest, [debLine, ...windows].join('\n') + '\n');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
