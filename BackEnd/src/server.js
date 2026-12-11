import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, '..', '..');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 3001;

const { app } = await createApp({
  workspaceRoot,
  dataDir: path.join(workspaceRoot, 'data'),
  autoSyncOnStartup: true
});

app.listen(PORT, HOST, () => {
  console.log(`AI Marketing Office V2 BackEnd running at http://${HOST}:${PORT}`);
});
