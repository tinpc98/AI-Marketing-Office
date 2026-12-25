import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createEmptyDb } from '../BackEnd/src/repositories/JsonMarketingRepository.js';
import { MetaCredentialVault } from '../BackEnd/src/meta/MetaCredentialVault.js';
import { createBackup, readAndVerifyBackup } from '../scripts/backup-core.mjs';
import { backupDir, install, privateDirectory, profile, save, workspaceRoot } from './common.mjs';

const version = JSON.parse(fs.readFileSync(path.join(install, 'package.json'))).version;
const marker = path.join(profile, 'version');
const paused = path.join(profile, 'publishing.paused');
const dbPath = 'data/v2-db.json';
const backupName = /^backup-\d{8}T\d{6}Z-[a-f0-9]{6}$/;
const previous = path.join(profile, 'workspace.previous');
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function setEnvValue(contents, key, value) {
  const pattern = new RegExp(`^\\s*${key}\\s*=`, 'i');
  const lines = String(contents ?? '').split(/\r?\n/).filter((line) => !pattern.test(line));
  lines.push(`${key}=${value}`);
  return lines.filter((line, index) => line || index < lines.length - 1).join('\n').replace(/\n*$/, '\n');
}

export const snapshot = () => createBackup({ workspaceRoot, backupDir });
export const backups = () => fs.readdirSync(backupDir, { withFileTypes: true })
  .filter(item => item.isDirectory() && backupName.test(item.name))
  .map(item => item.name).sort().reverse();

export function setPaused(value) {
  if (value) save(paused, 'paused');
  else fs.rmSync(paused, { force: true });
}

// Normalize older V2 records without discarding custom fields, history or approval hashes.
export function migrate(db) {
  if (!['2.0', '2.1', '3.0'].includes(db?.schema_version)) throw new Error('Phiên bản dữ liệu không được hỗ trợ. Giữ nguyên bản gốc.');
  const normalized = { ...createEmptyDb(), ...db, schema_version: '3.0' };
  for (const [key, value] of Object.entries(createEmptyDb())) {
    if (Array.isArray(value) && !Array.isArray(normalized[key])) throw new Error('Bảng dữ liệu không hợp lệ: ' + key);
  }
  if (!Number.isSafeInteger(normalized._revision) || normalized._revision < 0) throw new Error('Revision không hợp lệ.');
  return normalized;
}

function seed(root) {
  for (const dir of ['knowledge/fanpages', 'output', 'data/uploads']) privateDirectory(path.join(root, dir));
  // Only supply missing defaults. Never seed customer pages, runs or credentials.
  for (const item of ['knowledge/topics.json', 'knowledge/content-categories.json', 'knowledge/templates/fanpage.json',
    'AGENTS.md', '.agents/skills', 'workflows/content-pipeline.md', 'scripts/check.mjs', 'scripts/log-activity.mjs',
    'examples/posts.demo.json', 'examples/sources.demo.json']) {
    const target = path.join(root, item);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(path.join(install, item), target, { recursive: true, force: !item.startsWith('knowledge/') });
  }
}

export function initialize() {
  privateDirectory(backupDir);
  // A crash between the two directory renames must never create an empty workspace.
  if (fs.existsSync(previous)) {
    if (!fs.existsSync(workspaceRoot)) fs.renameSync(previous, workspaceRoot);
    else fs.renameSync(previous, previous + '-' + Date.now());
  }
  privateDirectory(workspaceRoot);
  const db = path.join(workspaceRoot, dbPath);
  const exists = fs.existsSync(db);
  const old = exists ? json(db) : null;
  if (!exists && fs.existsSync(db + '.bak')) throw new Error('Thiếu cơ sở dữ liệu chính. Hãy phục hồi bản sao trước khi mở lại.');
  const next = migrate(exists ? old : createEmptyDb());
  if (old && (old.schema_version !== next.schema_version || !fs.existsSync(marker) || fs.readFileSync(marker, 'utf8') !== version)) snapshot();
  seed(workspaceRoot);
  if (!old || old.schema_version !== next.schema_version) save(db, JSON.stringify(next, null, 2));
  save(marker, version);

  const config = path.join(profile, 'settings.env');
  const keyFile = path.join(profile, 'meta.key');
  if (!fs.existsSync(config)) save(config, 'PUBLISHING_ENABLED=false\nSCHEDULER_ENABLED=false\nMETA_APP_ID=\nMETA_APP_SECRET=\nMETA_REDIRECT_URI=\n');
  if (!fs.existsSync(keyFile)) save(keyFile, randomBytes(32).toString('base64'));
  if (process.platform !== 'win32') {
    fs.chmodSync(config, 0o600);
    fs.chmodSync(keyFile, 0o600);
  }
  let envText = fs.readFileSync(config, 'utf8');
  const env = parseEnv(envText);
  const credentialVault = new MetaCredentialVault({ filePath: path.join(profile, 'meta-app-secret.dpapi.json') });
  if (!credentialVault.hasSecret() && env.META_APP_SECRET) {
    credentialVault.write(env.META_APP_SECRET);
    envText = envText.split(/\r?\n/).filter((line) => !/^\s*META_APP_SECRET\s*=/i.test(line)).join('\n') + '\n';
    save(config, envText);
  }
  const publishing = env.PUBLISHING_ENABLED === 'true';
  const scheduler = env.SCHEDULER_ENABLED === 'true';
  return {
    version, publishing, scheduler, paused: fs.existsSync(paused),
    tokenKey: fs.readFileSync(keyFile, 'utf8').trim(),
    metaCredentialVault: credentialVault,
    metaConfig: { appId: env.META_APP_ID || '',
      redirectUri: env.META_REDIRECT_URI || '', graphVersion: env.META_GRAPH_API_VERSION || 'v27.0' },
    saveMetaConfig: ({ appId, redirectUri, appSecret: nextSecret, clearSecret = false }) => {
      const current = parseEnv(fs.readFileSync(config, 'utf8'));
      if (typeof nextSecret === 'string' && nextSecret.trim()) credentialVault.write(nextSecret.trim());
      else if (clearSecret) credentialVault.clear();
      let next = fs.readFileSync(config, 'utf8');
      const savedAppId = String(appId ?? current.META_APP_ID ?? '').trim();
      const savedRedirectUri = String(redirectUri ?? current.META_REDIRECT_URI ?? '').trim();
      next = setEnvValue(next, 'META_APP_ID', savedAppId);
      next = setEnvValue(next, 'META_REDIRECT_URI', savedRedirectUri);
      next = next.split(/\r?\n/).filter((line) => !/^\s*META_APP_SECRET\s*=/i.test(line)).join('\n') + '\n';
      save(config, next);
      return { appId: savedAppId, redirectUri: savedRedirectUri, appSecretConfigured: credentialVault.hasSecret() };
    }
  };
}

export function restore(id) {
  if (typeof id !== 'string' || !backupName.test(id)) throw new Error('Mã bản sao không hợp lệ.');
  const { source, manifest } = readAndVerifyBackup(path.join(backupDir, id));
  const db = migrate(json(path.join(source, dbPath)));
  const staging = fs.mkdtempSync(path.join(profile, 'restore-'));
  try {
    for (const item of manifest.items.filter(item => item.included)) {
      const dest = path.join(staging, item.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.cpSync(path.join(source, item.path), dest, { recursive: true, errorOnExist: true, force: false });
    }
    fs.copyFileSync(path.join(source, 'manifest.json'), path.join(staging, 'manifest.json'));
    readAndVerifyBackup(staging);
    fs.unlinkSync(path.join(staging, 'manifest.json'));
    seed(staging);
    save(path.join(staging, dbPath), JSON.stringify(db, null, 2));
    const connection = path.join(staging, 'data/meta-connections.json');
    if (fs.existsSync(connection) && ![1, 2].includes(json(connection).schema_version)) throw new Error('Phiên bản kết nối Meta không hợp lệ.');
    const before = snapshot();
    // Old schedules must be reviewed before live publishing can resume.
    setPaused(true);
    fs.renameSync(workspaceRoot, previous);
    try {
      fs.renameSync(staging, workspaceRoot);
    } catch (error) {
      fs.renameSync(previous, workspaceRoot);
      throw error;
    }
    // Keep other local files (including job sandboxes) outside the active workspace.
    return before.backup_id;
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true });
  }
}
