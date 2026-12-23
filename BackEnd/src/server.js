import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(process.env.WORKSPACE_ROOT || path.resolve(__dirname, '..', '..'));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(workspaceRoot, 'data'));
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3001;

const { app } = await createApp({
  workspaceRoot,
  dataDir,
  autoSyncOnStartup: true
});

app.listen(PORT, HOST, () => {
  console.log(`AI Marketing Office V3 Backend running at http://${HOST}:${PORT}`);
});
