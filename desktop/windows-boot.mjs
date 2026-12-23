import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { install, save } from './common.mjs';

// Optional Task Scheduler import. Only Windows handles interactive credentials.
// The normal per-user logon shortcut works without elevation.
export function bootTemplate(remove = false) {
  const system = path.join(process.env.SystemRoot, 'System32');
  const sid = execFileSync(path.join(system, 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'],
    { windowsHide: true, encoding: 'utf8' }).match(/S-1-\d+(?:-\d+)+/i)?.[0];
  if (!sid) throw new Error('Không xác định được tài khoản Windows.');
  const name = 'AI Marketing Office - ' + sid;
  const file = path.join(install, name + '.xml');
  if (remove) {
    const schtasks = (args) => spawnSync(path.join(system, 'schtasks.exe'), args,
      { encoding: 'utf8', windowsHide: true });
    const entry = schtasks(['/Query', '/TN', name, '/XML']);
    if (entry.status === 0 && entry.stdout.includes('AI Marketing Office.exe') &&
        schtasks(['/Delete', '/TN', name, '/F']).status !== 0) throw new Error('Không thể xóa lịch khởi động.');
    return;
  }
  const exe = path.join(install, 'AI Marketing Office.exe').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  save(file, Buffer.from(`\ufeff<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.3" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><URI>\\${name}</URI></RegistrationInfo>
  <Triggers><BootTrigger><Enabled>true</Enabled></BootTrigger></Triggers>
  <Principals><Principal id="User">
    <UserId>${sid}</UserId><LogonType>Password</LogonType><RunLevel>LeastPrivilege</RunLevel>
  </Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
  </Settings>
  <Actions Context="User"><Exec><Command>${exe}</Command><Arguments>--background</Arguments></Exec></Actions>
</Task>`, 'utf16le'));
}
