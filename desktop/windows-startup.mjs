import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { install } from './common.mjs';

const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const valueName = 'AIMarketingOffice';

function regExe(env = process.env) {
  return path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
}

export function startupValue(executable = path.join(install, 'AI Marketing Office.exe')) {
  return `"${executable}" --background`;
}

export function windowsStartupEnabled({ env = process.env, run = execFileSync } = {}) {
  if (process.platform !== 'win32') return false;
  try {
    const output = run(regExe(env), ['query', key, '/v', valueName], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const value = String(output).match(/AIMarketingOffice\s+REG_SZ\s+(.+)/i)?.[1]?.trim();
    return value?.toLowerCase() === startupValue().toLowerCase();
  } catch (error) {
    if (error?.status === 1) return false;
    throw error;
  }
}

export function setWindowsStartup(enabled, { env = process.env, run = execFileSync } = {}) {
  if (process.platform !== 'win32') throw new Error('Khởi động cùng Windows chỉ khả dụng trên Windows.');
  if (typeof enabled !== 'boolean') throw new Error('Trạng thái khởi động không hợp lệ.');
  if (enabled) {
    run(regExe(env), ['add', key, '/v', valueName, '/t', 'REG_SZ', '/d', startupValue(), '/f'], {
      encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
    });
  } else {
    try {
      run(regExe(env), ['delete', key, '/v', valueName, '/f'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      if (error?.status !== 1) throw error;
    }
  }
  return enabled;
}
