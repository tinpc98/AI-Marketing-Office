import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_STATUSES = ['pending', 'running', 'completed', 'failed', 'skipped'];

/**
 * Format current wall-clock time as ISO-8601 in Asia/Ho_Chi_Minh (+07:00).
 */
export function nowVietnamIso(date = new Date()) {
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(vn.getUTCDate())}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}:${pad(vn.getUTCSeconds())}+07:00`;
}

/**
 * Append one structured activity event to <runDir>/activity.jsonl.
 */
export function appendActivityEvent(runDir, event) {
  if (!ALLOWED_STATUSES.includes(event.status)) {
    throw new Error(`Invalid task status "${event.status}". Expected one of: ${ALLOWED_STATUSES.join(', ')}`);
  }
  const entry = {
    timestamp: event.timestamp ?? nowVietnamIso(),
    run_id: event.run_id,
    task_id: event.task_id,
    staff: event.staff,
    role: event.role,
    execution_mode: event.execution_mode ?? 'coordinator',
    agent_conversation_id: event.agent_conversation_id ?? null,
    summary: event.summary,
    status: event.status,
    outputs: Array.isArray(event.outputs) ? event.outputs : [],
    error: event.error ?? null
  };

  fs.mkdirSync(runDir, { recursive: true });
  const logPath = path.join(runDir, 'activity.jsonl');
  fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!flag.startsWith('--')) throw new Error(`Unexpected argument: ${flag}`);
    const key = flag.slice(2);
    opts[key] = argv[++i];
  }
  return opts;
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts['run-dir'] || !opts['run-id'] || !opts['task-id'] || !opts.staff || !opts.role || !opts.summary || !opts.status) {
      throw new Error(
        'Usage: node scripts/log-activity.mjs --run-dir <dir> --run-id <id> --task-id <tid> --staff <name> --role <role> --summary <text> --status <pending|running|completed|failed|skipped> [--mode <mode>] [--conv-id <id>] [--outputs <a,b>] [--error <msg>]'
      );
    }
    const outputs = opts.outputs ? opts.outputs.split(',').map((s) => s.trim()).filter(Boolean) : [];
    const entry = appendActivityEvent(opts['run-dir'], {
      run_id: opts['run-id'],
      task_id: opts['task-id'],
      staff: opts.staff,
      role: opts.role,
      execution_mode: opts.mode ?? 'coordinator',
      agent_conversation_id: opts['conv-id'] ?? null,
      summary: opts.summary,
      status: opts.status,
      outputs,
      error: opts.error ?? null
    });
    console.log(JSON.stringify(entry));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
