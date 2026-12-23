import crypto from 'node:crypto';

export function decodeEncryptionKey(value) {
  const raw = String(value ?? '').trim();
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
  const key = Buffer.from(raw, 'base64');
  return key.length === 32 && key.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '') ? key : null;
}

export class TokenVault {
  constructor({ key } = {}) {
    this.key = Buffer.isBuffer(key) ? key : decodeEncryptionKey(key ?? process.env.META_TOKEN_ENCRYPTION_KEY);
  }

  get configured() {
    return Boolean(this.key && this.key.length === 32);
  }

  seal(token) {
    if (!this.configured) throw new Error('META_TOKEN_ENCRYPTION_KEY must contain a base64-encoded 32-byte key.');
    if (typeof token !== 'string' || token.length < 8) throw new Error('A valid access token is required.');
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
    if (!this.configured) throw new Error('META_TOKEN_ENCRYPTION_KEY is not configured.');
    if (envelope?.version !== 1 || envelope?.algorithm !== 'A256GCM') throw new Error('Unsupported encrypted token format.');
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
