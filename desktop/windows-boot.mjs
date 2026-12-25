import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

export function removeWindowsBoot({ env = process.env, run = spawnSync } = {}) {
  if (process.platform !== 'win32') throw new Error('Thao tác này chỉ khả dụng trên Windows.');
  const system = path.join(env.SystemRoot || 'C:\\Windows', 'System32');
  const sid = execFileSync(path.join(system, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'],
    { windowsHide: true, encoding: 'utf8' }).match(/S-1-\d+(?:-\d+)+/i)?.[0];
  if (!sid) throw new Error('Không xác định được tài khoản Windows hiện tại.');
  const name = 'AI Marketing Office - ' + sid;
  const schtasks = args => run(path.join(system, 'schtasks.exe'), args, { encoding: 'utf8', windowsHide: true });
  const existing = schtasks(['/Query', '/TN', name, '/XML']);
  if (existing.status !== 0) return false;
  if (!String(existing.stdout).includes('AI Marketing Office.exe')) {
    throw new Error('Lịch cùng tên không thuộc AI Marketing Office; không tự xóa lịch này.');
  }
  const removed = schtasks(['/Delete', '/TN', name, '/F']);
  if (removed.status !== 0) throw new Error('Không thể xóa lịch khởi động AI Marketing Office cũ.');
  return true;
}
