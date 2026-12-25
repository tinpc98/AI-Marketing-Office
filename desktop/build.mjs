import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { install as root } from './common.mjs';
import { createPngIco, inspectWindowsIco, inspectWindowsNSISInstaller, inspectWindowsX64Executable } from './windows-package.mjs';
import { resolveHeadlessBrowser } from '../BackEnd/src/design/posterPngRenderer.js';

if (process.platform !== 'win32') {
  throw new Error('The Windows desktop release is built on Windows x64. Linux source is retained, but this release command does not build Ubuntu packages.');
}

const runtime = '22.24.0';
const tools = path.resolve(process.env.AIMO_TOOLS || path.join(root, '.build-tools'));
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const release = path.join(root, 'release');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-win-dist-'));
const checksum = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const run = (command, args, cwd = work) => execFileSync(command, args, { cwd, stdio: 'inherit', windowsHide: true });
const copy = (source, dest) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(source, dest, { recursive: true, filter: file => {
    if (fs.lstatSync(file).isSymbolicLink()) throw new Error('Unexpected symlink: ' + file);
    return true;
  } });
};
const stage = (target, names) => names.forEach(name => copy(path.join(root, name), path.join(target, name)));
const write = (file, content) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, 'utf8');
};

function npmCli() {
  const candidates = [
    process.env.npm_execpath,
    process.env.NPM_CLI_JS,
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(path.dirname(process.execPath)), 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ].filter(Boolean).map(file => path.resolve(file));
  const found = candidates.find(file => fs.existsSync(file));
  if (!found) throw new Error('Không tìm thấy npm-cli.js cạnh Node.js. Cài Node.js LTS hoặc đặt NPM_CLI_JS tới npm-cli.js.');
  return found;
}

function npm(args, cwd) {
  run(process.execPath, [npmCli(), ...args], cwd);
}

async function fetchArchive(file, destination) {
  const response = await fetch(`https://nodejs.org/dist/v${runtime}/${file}`, { redirect: 'follow', signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Không tải được ${file}: HTTP ${response.status}`);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()), { flag: 'wx' });
}

function extractZipEntries(archive, destination, requiredNames) {
  const eocdSignature = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  const minOffset = Math.max(0, archive.length - 0xffff - 22);
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= minOffset; offset--) {
    if (archive.subarray(offset, offset + 4).equals(eocdSignature)) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('Invalid Node runtime ZIP archive (missing directory).');
  const count = archive.readUInt16LE(eocd + 10);
  let cursor = archive.readUInt32LE(eocd + 16);
  const found = new Map();
  for (let index = 0; index < count; index++) {
    if (archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP central directory entry.');
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const size = archive.readUInt32LE(cursor + 24);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const name = archive.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    cursor += 46 + nameLength + extraLength + commentLength;
    if (!requiredNames.has(name)) continue;
    if (flags & 1) throw new Error('Encrypted ZIP entries are not supported.');
    if (archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('Invalid ZIP local header.');
    const localNameLength = archive.readUInt16LE(localOffset + 26);
    const localExtraLength = archive.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = archive.subarray(dataOffset, dataOffset + compressedSize);
    const contents = method === 0 ? Buffer.from(compressed)
      : method === 8 ? inflateRawSync(compressed) : null;
    if (!contents || contents.length !== size) throw new Error(`Unsupported or invalid ZIP entry: ${name}`);
    const target = path.join(destination, ...name.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
    found.set(name, target);
  }
  for (const name of requiredNames) if (!found.has(name)) throw new Error(`Required Node runtime file is missing: ${name}`);
}

async function prepareRuntime(target) {
  const dir = `node-v${runtime}-win-x64`;
  const file = `${dir}.zip`;
  const expected = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366';
  const archive = path.join(tools, file);
  if (!fs.existsSync(archive)) await fetchArchive(file, archive);
  if (checksum(archive) !== expected) throw new Error('Sai SHA-256 của ' + file);
  const runtimeDir = path.join(work, 'runtime');
  extractZipEntries(fs.readFileSync(archive), runtimeDir, new Set([`${dir}/node.exe`, `${dir}/LICENSE`]));
  inspectWindowsX64Executable(path.join(runtimeDir, dir, 'node.exe'));
  copy(path.join(runtimeDir, dir, 'node.exe'), path.join(target, 'node.exe'));
  copy(path.join(runtimeDir, dir, 'LICENSE'), path.join(target, 'NODE-LICENSE.txt'));
}

const frontend = path.join(work, 'FrontEnd');
function buildUI() {
  stage(work, ['shared', 'FrontEnd/package.json', 'FrontEnd/package-lock.json', 'FrontEnd/src', 'FrontEnd/index.html',
    'FrontEnd/vite.config.ts', 'FrontEnd/postcss.config.js', 'FrontEnd/tailwind.config.js', 'FrontEnd/tsconfig.json']);
  npm(['ci', '--ignore-scripts', '--no-audit', '--no-fund'], frontend);
  npm(['run', 'build', '--', '--configLoader', 'runner'], frontend);
  const index = path.join(frontend, 'dist/index.html');
  write(index, fs.readFileSync(index, 'utf8').replace('<head>', '<head><meta name="aimo-desktop" content="true"><link rel="icon" href="/icon.svg">'));
  copy(path.join(root, 'desktop/icon.svg'), path.join(frontend, 'dist/icon.svg'));
}

async function createIcon() {
  const staticIcon = path.join(root, 'desktop/icon.ico');
  if (fs.existsSync(staticIcon)) {
    inspectWindowsIco(staticIcon);
    const iconPath = path.join(work, 'icon.ico');
    fs.copyFileSync(staticIcon, iconPath);
    return iconPath;
  }
  const browser = resolveHeadlessBrowser();
  if (!browser) throw new Error('Cần cài Chrome, Edge hoặc Chromium để tạo icon của bộ cài.');
  const html = path.join(work, 'icon.html');
  const png = path.join(work, 'icon.png');
  const profile = path.join(work, 'chrome-profile');
  const icon = pathToFileURL(path.join(root, 'desktop/icon.svg')).href;
  write(html, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:256px;height:256px;overflow:hidden;background:transparent}img{display:block;width:256px;height:256px}</style><img src="${icon}">`);
  run(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-extensions', '--default-background-color=00000000',
    '--window-size=256,256', `--user-data-dir=${profile}`, `--screenshot=${png}`, pathToFileURL(html).href]);
  const bytes = fs.readFileSync(png);
  const ico = createPngIco(bytes);
  const icoPath = path.join(work, 'icon.ico');
  fs.writeFileSync(icoPath, ico);
  return icoPath;
}

function payload(target) {
  stage(target, ['shared/facebook.js', 'BackEnd/package.json', 'BackEnd/package-lock.json', 'BackEnd/src', 'package.json',
    'AGENTS.md', '.agents/skills', 'workflows/content-pipeline.md', 'knowledge/topics.json',
    'knowledge/content-categories.json', 'knowledge/templates/fanpage.json', 'examples/posts.demo.json',
    'examples/sources.demo.json', 'scripts/check.mjs', 'scripts/log-activity.mjs', 'scripts/backup-core.mjs',
    'desktop/common.mjs', 'desktop/storage.mjs', 'desktop/protocol.mjs', 'desktop/launch.mjs',
    'desktop/windows-startup.mjs', 'desktop/windows-boot.mjs', 'desktop/windows-external.mjs', 'desktop/codex-provider.mjs',
    'desktop/icon.svg', 'desktop/icon.ico', 'desktop/splash.html']);
  copy(path.join(frontend, 'dist'), path.join(target, 'FrontEnd/dist'));
  npm(['ci', '--omit=dev', '--os=win32', '--cpu=x64', '--no-bin-links', '--ignore-scripts', '--no-audit', '--no-fund'], path.join(target, 'BackEnd'));
  const arm64Dpapi = path.resolve(target, 'BackEnd/node_modules/@primno/dpapi/prebuilds/win32-arm64');
  if (!arm64Dpapi.startsWith(path.resolve(target) + path.sep)) throw new Error('DPAPI payload path escaped the staging directory.');
  fs.rmSync(arm64Dpapi, { recursive: true, force: true });
  for (const name of fs.readdirSync(target, { recursive: true })) {
    const file = path.join(target, name);
    const stat = fs.lstatSync(file);
    const normalizedName = String(name).replaceAll('\\', '/');
    if (stat.isSymbolicLink() || /\.(exe|dll|key|pem|log)$/i.test(name)) throw new Error('Tệp dependency không được phép: ' + name);
    if (/\.node$/i.test(name)) {
      if (normalizedName !== 'BackEnd/node_modules/@primno/dpapi/prebuilds/win32-x64/@primno+dpapi.node') {
        throw new Error('Unexpected native dependency in Windows x64 payload: ' + name);
      }
      inspectWindowsX64Executable(file);
    }
  }
}

function makensisExe() {
  const candidates = [
    process.env.NSIS_DIR && path.join(process.env.NSIS_DIR, 'makensis.exe'),
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'NSIS', 'makensis.exe'),
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'NSIS', 'makensis.exe')
  ].filter(Boolean);
  const result = candidates.find(file => fs.existsSync(file));
  if (!result) throw new Error('Không tìm thấy NSIS makensis.exe. Cài NSIS 3.x bằng winget hoặc đặt NSIS_DIR.');
  return result;
}

async function windowsExe() {
  const payloadDir = path.join(work, 'windows');
  payload(payloadDir);
  await prepareRuntime(payloadDir);
  const icon = await createIcon();
  const nsis = (file, defs) => run(makensisExe(), ['-V2', '-INPUTCHARSET', 'UTF8', '-DICONFILE=' + icon,
    ...Object.entries(defs).map(([key, value]) => '-D' + key + '=' + value), path.join(root, 'desktop/windows', file)]);
  nsis('launcher.nsi', { LAUNCHER: path.join(payloadDir, 'AI Marketing Office.exe') });
  const output = path.join(work, `AI-Marketing-Office-${version}-win-x64.exe`);
  const deletion = path.join(work, 'delete.nsh');
  const items = fs.readdirSync(payloadDir, { recursive: true }).sort((a, b) => b.length - a.length);
  write(deletion, items.map(name => {
    if (/["$\r\n]/.test(name)) throw new Error('Invalid NSIS filename.');
    const operation = fs.statSync(path.join(payloadDir, name)).isDirectory() ? 'RMDir' : 'Delete';
    return operation + ' "$INSTDIR\\' + name.replaceAll('/', '\\') + '"';
  }).join('\n'));
  nsis('installer.nsi', { OUTPUT: output, PAYLOAD: payloadDir, DELETEFILES: deletion, VERSION: version });
  inspectWindowsNSISInstaller(output);
  return output;
}

function publishWindows(file) {
  const name = path.basename(file);
  const target = path.join(release, name);
  const expected = checksum(file);
  const targetExists = fs.existsSync(target);
  if (targetExists && process.env.AIMO_REPLACE_RELEASE !== '1') {
    throw new Error(`release/${name} already exists; set AIMO_REPLACE_RELEASE=1 to replace it after validation.`);
  }
  const partial = target + '.' + process.pid + '.part';
  const previous = target + '.' + process.pid + '.previous';
  const sumsFile = path.join(release, 'SHA256SUMS');
  const sidecarFile = target + '.sha256';
  const previousMetadata = new Map([sumsFile, sidecarFile].map(file => [file, {
    exists: fs.existsSync(file),
    contents: fs.existsSync(file) ? fs.readFileSync(file) : null
  }]));
  let previousMoved = false;
  let targetPublished = false;
  try {
    fs.copyFileSync(file, partial, fs.constants.COPYFILE_EXCL);
    inspectWindowsNSISInstaller(partial);
    if (checksum(partial) !== expected) throw new Error('SHA-256 changed while copying the release EXE.');
    if (targetExists) {
      fs.renameSync(target, previous);
      previousMoved = true;
    }
    fs.renameSync(partial, target);
    targetPublished = true;

    if (checksum(target) !== expected) throw new Error('Release EXE checksum mismatch.');
    const current = fs.existsSync(sumsFile)
      ? fs.readFileSync(sumsFile, 'utf8').split(/\r?\n/).filter(Boolean)
      : [];
    const retained = current.filter(line => !/  AI-Marketing-Office-[\d.]+-win-x64\.exe$/.test(line));
    retained.push(`${expected}  ${name}`);
    write(sumsFile, retained.join('\n') + '\n');
    write(sidecarFile, `${expected}  ${name}\n`);
    if (checksum(target) !== expected) throw new Error('Post-build hash verification failed.');
  } catch (error) {
    if (targetPublished) fs.rmSync(target, { force: true });
    if (previousMoved && fs.existsSync(previous)) {
      fs.renameSync(previous, target);
      previousMoved = false;
    }
    for (const [metadataFile, snapshot] of previousMetadata) {
      if (snapshot.exists) fs.writeFileSync(metadataFile, snapshot.contents);
      else fs.rmSync(metadataFile, { force: true });
    }
    throw error;
  } finally {
    fs.rmSync(partial, { force: true });
  }
  if (previousMoved) fs.rmSync(previous, { force: true });
  return { target, expected };
}

try {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid project release version: ${version}.`);
  fs.mkdirSync(tools, { recursive: true });
  fs.mkdirSync(release, { recursive: true });
  buildUI();
  const artifact = await windowsExe();
  const published = publishWindows(artifact);
  console.log(`Windows x64 release: ${published.target}`);
  console.log(`SHA-256: ${published.expected}`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
