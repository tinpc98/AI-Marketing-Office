import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(rootDir, 'BackEnd');
const frontendDir = path.join(rootDir, 'FrontEnd');
const viteCli = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');

function startProcess(label, command, args, cwd) {
  const child = spawn(command, args, {
    cwd,
    shell: false,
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
const backend = startProcess('BackEnd', process.execPath, ['src/server.js'], backendDir);
const frontend = startProcess('FrontEnd', process.execPath, [viteCli, '--host', '127.0.0.1', '--port', '5173'], frontendDir);

function shutdown() {
  backend.kill();
  frontend.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
