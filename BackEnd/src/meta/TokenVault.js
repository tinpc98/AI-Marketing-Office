import crypto from 'node:crypto';
import { currentUserDpapiAvailable, protectCurrentUser, unprotectCurrentUser } from './MetaCredentialVault.js';

const TOKEN_ENTROPY = Buffer.from('AI Marketing Office Meta OAuth token v2', 'utf8');

export function decodeEncryptionKey(value) {
  const raw = String(value ?? '').trim();
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  const key = Buffer.from(raw, 'base64');
  return key.length === 32 && key.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '') ? key : null;
}

export class TokenVault {
  constructor({ key, useDpapi = process.platform === 'win32', dpapi } = {}) {
    this.key = Buffer.isBuffer(key) ? key : decodeEncryptionKey(key ?? process.env.META_TOKEN_ENCRYPTION_KEY);
    this.useDpapi = Boolean(useDpapi);
    this.dpapi = dpapi ?? null;
  }

  get configured() {
    if (this.useDpapi) return Boolean(this.dpapi || currentUserDpapiAvailable());
    return Boolean(this.key && this.key.length === 32);
  }

  seal(token) {
    if (typeof token !== 'string' || token.length < 8) throw new Error('A valid access token is required.');
    if (this.useDpapi) {
      if (!this.dpapi && !currentUserDpapiAvailable()) {
        throw new Error('DPAPI CurrentUser không khả dụng; credential chưa được lưu.');
      }
      return {
        version: 2,
        algorithm: 'DPAPI-CURRENT-USER',
        ciphertext: Buffer.from(this.dpapi
          ? this.dpapi.protectData(Buffer.from(token, 'utf8'), TOKEN_ENTROPY, 'CurrentUser')
          : protectCurrentUser(token, TOKEN_ENTROPY)).toString('base64')
      };
    }
    if (!this.key || this.key.length !== 32) throw new Error('META_TOKEN_ENCRYPTION_KEY must contain a base64-encoded 32-byte key.');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return {
      version: 1,
      algorithm: 'A256GCM',
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64')
    };
  }

  open(envelope) {
    if (envelope?.version === 2 && envelope?.algorithm === 'DPAPI-CURRENT-USER' && typeof envelope.ciphertext === 'string') {
      try {
        const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
        return this.dpapi
          ? Buffer.from(this.dpapi.unprotectData(ciphertext, TOKEN_ENTROPY, 'CurrentUser')).toString('utf8')
          : unprotectCurrentUser(ciphertext, TOKEN_ENTROPY);
      }
      catch { throw new Error('Không thể giải mã Meta token bằng tài khoản Windows hiện tại.'); }
    }
    if (envelope?.version !== 1 || envelope?.algorithm !== 'A256GCM') throw new Error('Unsupported encrypted token format.');
    if (!this.key || this.key.length !== 32) throw new Error('META_TOKEN_ENCRYPTION_KEY is not configured for the legacy token.');
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(envelope.iv, 'base64'));
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
        decipher.final()
      ]).toString('utf8');
    } catch {
      throw new Error('Unable to decrypt Meta token; verify the separately managed encryption key.');
    }
  }
}
