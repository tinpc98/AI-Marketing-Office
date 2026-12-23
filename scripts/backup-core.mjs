import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BACKUP_ITEMS = [
  'data/v2-db.json',
  'data/v2-db.json.bak',
  'data/meta-connections.json',
  'data/uploads',
  'knowledge/fanpages',
  'knowledge/topics.json',
  'knowledge/content-categories.json',
  'knowledge/templates/fanpage.json',
  'output'
];

function resolveInside(root, relativePath) {
  if (path.isAbsolute(relativePath)) throw new Error(`Backup path must be relative: ${relativePath}`);
  const absolute = path.resolve(root, relativePath);
  const rel = path.relative(root, absolute);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Backup path escapes its root: ${relativePath}`);
  return absolute;
}

function locateWorkspaceItem(workspaceRoot, dataDir, item) {
  if (item.startsWith('data/')) return { root: dataDir, relativePath: item.slice('data/'.length) };
  return { root: workspaceRoot, relativePath: item };
}

function assertNoSymlinks(root, relativePath) {
  const parts = relativePath.split(/[\\/]+/).filter(Boolean);
  let current = path.resolve(root);
  for (let index = 0; index < parts.length; index += 1) {
    current = path.join(current, parts[index]);
    if (!fs.existsSync(current)) return;
    const componentStat = fs.lstatSync(current);
    if (componentStat.isSymbolicLink()) throw new Error(`Symlinks are not allowed in backup data: ${relativePath}`);
    if (index < parts.length - 1 && !componentStat.isDirectory()) throw new Error(`A backup path component is not a directory: ${relativePath}`);
  }
  const target = resolveInside(root, relativePath);
  if (!fs.existsSync(target)) return;
  const stat = fs.lstatSync(target);
  if (stat.isSymbolicLink()) throw new Error(`Symlinks are not allowed in backup data: ${relativePath}`);
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(target)) assertNoSymlinks(root, path.join(relativePath, child));
  }
}

function listFiles(root, relativePath, output = []) {
  const target = resolveInside(root, relativePath);
  if (!fs.existsSync(target)) return output;
  const stat = fs.lstatSync(target);
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(target).sort()) listFiles(root, path.join(relativePath, child), output);
  } else if (stat.isFile()) {
    const bytes = fs.readFileSync(target);
    output.push({
      path: path.relative(root, target).split(path.sep).join('/'),
      size: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex')
    });
  } else {
    throw new Error(`Unsupported file type in backup: ${relativePath}`);
  }
  return output;
}

function makeBackupId(date = new Date()) {
  const timestamp = date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `backup-${timestamp}-${crypto.randomBytes(3).toString('hex')}`;
}

export function createBackup({ workspaceRoot = DEFAULT_ROOT, dataDir, backupDir, now = new Date() } = {}) {
  const root = path.resolve(workspaceRoot);
  const resolvedDataDir = path.resolve(dataDir || path.join(root, 'data'));
  const destinationRoot = path.resolve(backupDir || path.join(resolvedDataDir, 'backups'));
  if (destinationRoot === root || destinationRoot === resolvedDataDir) throw new Error('Backup directory cannot replace the workspace or data directory.');
  for (const item of BACKUP_ITEMS) {
    const located = locateWorkspaceItem(root, resolvedDataDir, item);
    assertNoSymlinks(located.root, located.relativePath);
  }

  fs.mkdirSync(destinationRoot, { recursive: true, mode: 0o700 });
  const backupId = makeBackupId(now);
  const finalDir = path.join(destinationRoot, backupId);
  const stagingDir = path.join(destinationRoot, `.${backupId}.partial`);
  fs.mkdirSync(stagingDir, { mode: 0o700 });
  try {
    const items = BACKUP_ITEMS.map((relativePath) => {
      const located = locateWorkspaceItem(root, resolvedDataDir, relativePath);
      const source = resolveInside(located.root, located.relativePath);
      const included = fs.existsSync(source);
      if (included) {
        const destination = resolveInside(stagingDir, relativePath);
        fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
        fs.cpSync(source, destination, { recursive: true, errorOnExist: true, force: false });
      }
      return { path: relativePath, included };
    });
    const files = items.filter((item) => item.included).flatMap((item) => listFiles(stagingDir, item.path));
    const manifest = {
      format_version: 1,
      created_at: now.toISOString(),
      items,
      files
    };
    fs.writeFileSync(path.join(stagingDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(stagingDir, finalDir);
    return { backup_id: backupId, path: finalDir, file_count: files.length, created_at: manifest.created_at };
  } catch (error) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

export function pruneBackups(backupDir, keep = 30) {
  const maximum = Math.max(1, Number.parseInt(keep, 10) || 30);
  const root = path.resolve(backupDir);
  if (!fs.existsSync(root)) return 0;
  const valid = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^backup-\d{8}T\d{6}Z-[a-f0-9]{6}$/.test(entry.name))
    .map((entry) => {
      const fullPath = path.join(root, entry.name);
      try {
        const manifest = JSON.parse(fs.readFileSync(path.join(fullPath, 'manifest.json'), 'utf8'));
        if (manifest.format_version !== 1) return null;
        return { fullPath, mtime: fs.statSync(fullPath).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => right.mtime - left.mtime);
  const expired = valid.slice(maximum);
  for (const entry of expired) {
    const relative = path.relative(root, entry.fullPath);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Refusing to prune a path outside the backup directory.');
    fs.rmSync(entry.fullPath, { recursive: true, force: true });
  }
  return expired.length;
}

export function readAndVerifyBackup(sourceDir) {
  const source = path.resolve(sourceDir);
  assertNoSymlinks(path.dirname(source), path.basename(source));
  const manifestPath = path.join(source, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.format_version !== 1 || !Array.isArray(manifest.items) || !Array.isArray(manifest.files)) {
    throw new Error('Unsupported or incomplete backup manifest.');
  }
  const expectedItems = new Set(BACKUP_ITEMS);
  if (manifest.items.length !== BACKUP_ITEMS.length || manifest.items.some((item) => !expectedItems.has(item.path) || typeof item.included !== 'boolean')) {
    throw new Error('Backup manifest has an invalid item list.');
  }
  if (manifest.items.some((item, index) => item.path !== BACKUP_ITEMS[index])) {
    throw new Error('Backup manifest item order is invalid.');
  }
  for (const item of manifest.items) {
    const itemPath = resolveInside(source, item.path);
    if (item.included !== fs.existsSync(itemPath)) throw new Error(`Backup is missing an expected item: ${item.path}`);
  }
  const allowedFile = (filePath) => BACKUP_ITEMS.some((item) => filePath === item || filePath.startsWith(`${item}/`));
  const listedFiles = new Map();
  for (const file of manifest.files) {
    if (!allowedFile(file.path)) throw new Error(`Backup manifest contains an unsupported path: ${file.path}`);
    if (listedFiles.has(file.path)) throw new Error(`Backup manifest has a duplicate file: ${file.path}`);
    const filePath = resolveInside(source, file.path);
    const bytes = fs.readFileSync(filePath);
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    if (bytes.length !== file.size || digest !== file.sha256) throw new Error(`Backup integrity check failed: ${file.path}`);
    if (file.path === 'data/v2-db.json' || file.path === 'data/v2-db.json.bak') {
      const parsed = JSON.parse(bytes.toString('utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`Database backup is invalid: ${file.path}`);
    }
    listedFiles.set(file.path, true);
  }
  const actualFiles = manifest.items.filter((item) => item.included).flatMap((item) => listFiles(source, item.path));
  if (actualFiles.length !== listedFiles.size || actualFiles.some((file) => !listedFiles.has(file.path))) {
    throw new Error('Backup manifest does not list every backed up file.');
  }
  return { source, manifest };
}

export function restoreBackup({ sourceDir, workspaceRoot = DEFAULT_ROOT, dataDir, backupDir, confirmed = false } = {}) {
  if (!confirmed) throw new Error('Restore requires explicit confirmation (--confirm-restore).');
  if (!sourceDir) throw new Error('A backup source directory is required.');
  const root = path.resolve(workspaceRoot);
  const resolvedDataDir = path.resolve(dataDir || path.join(root, 'data'));
  const { source, manifest } = readAndVerifyBackup(sourceDir);
  for (const item of BACKUP_ITEMS) {
    const located = locateWorkspaceItem(root, resolvedDataDir, item);
    const destination = resolveInside(located.root, located.relativePath);
    const sourceRelative = path.relative(destination, source);
    if (!sourceRelative || (!sourceRelative.startsWith('..') && !path.isAbsolute(sourceRelative))) {
      throw new Error('Backup source cannot be inside a path that restore replaces.');
    }
  }
  if (backupDir) {
    const backupRoot = path.resolve(backupDir);
    for (const item of BACKUP_ITEMS) {
      const located = locateWorkspaceItem(root, resolvedDataDir, item);
      const destination = resolveInside(located.root, located.relativePath);
      const relative = path.relative(destination, backupRoot);
      if (!relative || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
        throw new Error('Backup directory cannot be inside a path that restore replaces.');
      }
    }
  }
  const currentBackup = createBackup({ workspaceRoot: root, dataDir: resolvedDataDir, backupDir });
  const itemMap = new Map(manifest.items.map((item) => [item.path, item.included]));

  for (const relativePath of BACKUP_ITEMS) {
    const located = locateWorkspaceItem(root, resolvedDataDir, relativePath);
    const destination = resolveInside(located.root, located.relativePath);
    const backupItem = resolveInside(source, relativePath);
    assertNoSymlinks(located.root, located.relativePath);
    fs.rmSync(destination, { recursive: true, force: true });
    if (itemMap.get(relativePath)) {
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.cpSync(backupItem, destination, { recursive: true, errorOnExist: true, force: false });
    }
  }
  return { restored_from: source, pre_restore_backup: currentBackup.path, file_count: manifest.files.length };
}

export function parseCliArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--')) throw new Error(`Unexpected argument: ${key}`);
    const name = key.slice(2);
    if (name === 'confirm-restore') {
      result[name] = true;
    } else {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${key}`);
      result[name] = value;
      index += 1;
    }
  }
  return result;
}
