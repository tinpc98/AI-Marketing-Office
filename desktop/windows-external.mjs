import path from 'node:path';
import { spawn } from 'node:child_process';

const META_LOGIN_PATH = /^\/v\d+\.\d+\/dialog\/oauth$/;

export function createWindowsSystemBrowserOpener({
  platform = process.platform,
  systemRoot = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows',
  spawnProcess = spawn
} = {}) {
  return async function openMetaLogin(urlValue) {
    if (platform !== 'win32') throw new Error('Mở Facebook Login bằng browser hệ thống chỉ khả dụng trên Windows.');
    let url;
    try { url = new URL(urlValue); } catch { throw new Error('Địa chỉ Facebook Login không hợp lệ.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'www.facebook.com' || url.port
        || url.username || url.password || url.hash || !META_LOGIN_PATH.test(url.pathname)) {
      throw new Error('Chỉ được mở URL Facebook Login hợp lệ.');
    }

    const child = spawnProcess(path.win32.join(systemRoot, 'explorer.exe'), [url.href], {
      shell: false,
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref?.();
  };
}
