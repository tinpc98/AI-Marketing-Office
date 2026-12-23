import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const install = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const windows = process.platform === 'win32';
export const profile = windows
  ? path.join(process.env.LOCALAPPDATA, 'AI Marketing Office')
  : path.join(os.homedir(), '.local/share/ai-marketing-office');
export const workspaceRoot = path.join(profile, 'workspace');
export const backupDir = path.join(profile, 'backups');
export const port = 39831;
export const origin = 'http://127.0.0.1:' + port;
export const random = () => randomBytes(32).toString('hex');
export const sign = (key, message) => createHmac('sha256', key).update(message).digest('hex');
export const controlFile = path.join(profile, 'control.key');
export const unit = 'ai-marketing-office.service';

export function privateDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || (!windows && stat.uid !== process.getuid())) throw new Error('Thư mục dữ liệu không an toàn.');
  if (!windows) fs.chmodSync(dir, 0o700);
}

export function save(file, contents) {
  const temp = file + '.' + random() + '.tmp';
  fs.writeFileSync(temp, contents, { flag: 'wx', mode: 0o600, flush: true });
  fs.renameSync(temp, file);
}

export function setup() {
  if (process.getuid?.() === 0) throw new Error('Hãy mở ứng dụng bằng tài khoản thường.');
  process.umask(0o077);
  process.env.NODE_ENV = 'production';
  process.env.TZ = 'Asia/Ho_Chi_Minh';
  privateDirectory(profile);
  process.env.PATH = [path.dirname(process.execPath), path.join(os.homedir(), '.local/bin'), process.env.PATH].join(path.delimiter);
  delete process.env.CHROME_NO_SANDBOX;
}
