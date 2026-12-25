import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ENTROPY = Buffer.from('AI Marketing Office Meta App Secret v1', 'utf8');

function loadDpapi() {
  if (process.platform !== 'win32') throw new Error('Lưu App Secret bằng DPAPI chỉ khả dụng trên Windows.');
  const module = require('@primno/dpapi');
  if (!module.isPlatformSupported) throw new Error('DPAPI không khả dụng trên phiên bản Windows này.');
  return module.Dpapi;
}

export function currentUserDpapiAvailable() {
  try { return canProtectForCurrentUser(loadDpapi()); } catch { return false; }
}

function canProtectForCurrentUser(Dpapi) {
  try {
    const challenge = crypto.randomBytes(24);
    const encrypted = Dpapi.protectData(challenge, ENTROPY, 'CurrentUser');
    const decrypted = Dpapi.unprotectData(encrypted, ENTROPY, 'CurrentUser');
    return Buffer.from(decrypted).equals(challenge);
  } catch { return false; }
}

export function protectCurrentUser(value, entropy = ENTROPY) {
  const Dpapi = loadDpapi();
  return Buffer.from(Dpapi.protectData(Buffer.from(String(value), 'utf8'), entropy, 'CurrentUser'));
}

export function unprotectCurrentUser(value, entropy = ENTROPY) {
  const Dpapi = loadDpapi();
  return Buffer.from(Dpapi.unprotectData(Buffer.from(value), entropy, 'CurrentUser')).toString('utf8');
}

export class MetaCredentialVault {
  constructor({ filePath, dpapi } = {}) {
    if (!filePath) throw new Error('Meta credential path is required.');
    this.filePath = path.resolve(filePath);
    this.dpapi = dpapi;
  }

  get configured() {
    try {
      if (!this.dpapi) this.dpapi = loadDpapi();
      return canProtectForCurrentUser(this.dpapi);
    } catch {
      return false;
    }
  }

  protect(secret) {
    const value = String(secret ?? '');
    if (!value) throw new Error('Meta App Secret không được để trống.');
    const Dpapi = this.dpapi ?? loadDpapi();
    const ciphertext = Dpapi.protectData(Buffer.from(value, 'utf8'), ENTROPY, 'CurrentUser');
    return { version: 1, algorithm: 'DPAPI-CURRENT-USER', ciphertext: Buffer.from(ciphertext).toString('base64') };
  }

  unprotect(envelope) {
    if (envelope?.version !== 1 || envelope?.algorithm !== 'DPAPI-CURRENT-USER'
        || typeof envelope.ciphertext !== 'string') throw new Error('Định dạng Meta App Secret mã hóa không hợp lệ.');
    try {
      const Dpapi = this.dpapi ?? loadDpapi();
      return Buffer.from(Dpapi.unprotectData(Buffer.from(envelope.ciphertext, 'base64'), ENTROPY, 'CurrentUser')).toString('utf8');
    } catch {
      throw new Error('Không giải mã được Meta App Secret trong tài khoản Windows hiện tại.');
    }
  }

  read() {
    if (!fs.existsSync(this.filePath)) return '';
    return this.unprotect(JSON.parse(fs.readFileSync(this.filePath, 'utf8')));
  }

  hasSecret() {
    return fs.existsSync(this.filePath);
  }

  write(secret) {
    const envelope = this.protect(secret);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temporary = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(envelope)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    try { fs.chmodSync(temporary, 0o600); } catch { /* Windows ACLs are managed by the current user profile. */ }
    fs.renameSync(temporary, this.filePath);
    try { fs.chmodSync(this.filePath, 0o600); } catch { /* Windows ACLs are managed by the current user profile. */ }
  }

  clear() {
    fs.rmSync(this.filePath, { force: true });
  }
}
