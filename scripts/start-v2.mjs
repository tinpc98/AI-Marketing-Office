import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(rootDir, 'BackEnd');
const frontendDir = path.join(rootDir, 'FrontEnd');
const isWindows = process.platform === 'win32';

function startProcess(label, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    shell: isWindows,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) console.log(`[${label}] ${line}`);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (line) console.error(`[${label}] ${line}`);
    }
  });
  return child;
}

console.log('Khởi động AI Marketing Office V3 (localhost)...');
const backend = startProcess('BackEnd', 'node', ['src/server.js'], backendDir);
const frontend = startProcess('FrontEnd', isWindows ? 'npm.cmd' : 'npm', ['run', 'dev'], frontendDir);

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
