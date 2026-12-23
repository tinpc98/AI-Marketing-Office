import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPreflightScheduler } from '../BackEnd/src/scheduler/preflightScheduler.js';

const rootDir = path.resolve(process.env.WORKSPACE_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(rootDir, 'data'));
const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS) || 60_000;

console.log(JSON.stringify({ event: 'scheduler_preflight_started', mode: 'dry_run_only', interval_ms: intervalMs }));
const stop = startPreflightScheduler({ workspaceRoot: rootDir, dataDir, intervalMs });
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  stop();
  process.exitCode = 0;
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
