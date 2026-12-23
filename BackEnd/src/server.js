import http from 'node:http';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(process.env.WORKSPACE_ROOT || path.resolve(__dirname, '..', '..'));
const localEnvFile = path.join(workspaceRoot, '.env');
if (typeof process.loadEnvFile === 'function' && fs.existsSync(localEnvFile)) process.loadEnvFile(localEnvFile);
const dataDir = path.resolve(process.env.DATA_DIR || path.join(workspaceRoot, 'data'));
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3001;

// Reserve the port before recovery, synchronization or any scheduler tick.
const server = http.createServer();
const starting = (_req, res) => res.writeHead(503).end();
server.on('request', starting);
server.listen(PORT, HOST);
await once(server, 'listening');

const { app } = await createApp({
  workspaceRoot,
  dataDir,
  autoSyncOnStartup: true
});

server.off('request', starting);
server.on('request', app);
console.log(`AI Marketing Office V3 Backend running at http://${HOST}:${PORT}`);
