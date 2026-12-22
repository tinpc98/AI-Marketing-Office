import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BaseAIProvider } from './BaseAIProvider.js';

const RATE_LIMIT_RE = /(rate limit|429|usage limit|quota exceeded|too many requests|limit reached)/i;
const AUTH_ERROR_RE = /(not logged in|login required|unauthorized|authentication required|please log in|sign in)/i;

function defaultResolveCodexEntry() {
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || '';
    const candidateJs = path.join(appData, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (candidateJs && fs.existsSync(candidateJs)) {
      return { executable: process.execPath, prefixArgs: [candidateJs] };
    }
  }
  const unixCandidates = ['/usr/local/bin/codex', '/usr/bin/codex'];
  for (const c of unixCandidates) {
    if (fs.existsSync(c)) return { executable: c, prefixArgs: [] };
  }
  return null;
}

function defaultRunProbe(executable, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        resolve({ code: -1, stdout, stderr: `${stderr}\nProbe timeout`, timedOut: true });
      }
    }, timeoutMs);

    child.stdout.on('data', (d) => {
      stdout += String(d);
    });
    child.stderr.on('data', (d) => {
      stderr += String(d);
    });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: err.message, spawnError: err });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: code ?? 0, stdout, stderr });
      }
    });
  });
}

/**
 * Safe path check ensuring sandboxDir stays strictly inside sandboxesRoot.
 */
export function assertWithinSandboxRoot(sandboxesRoot, targetDir) {
  const realRoot = fs.realpathSync(path.resolve(sandboxesRoot));
  const realTarget = fs.realpathSync(path.resolve(targetDir));
  const rel = path.relative(realRoot, realTarget);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Sandbox directory escapes allowed sandboxes root');
  }
  return realTarget;
}

/**
 * Validate prompt contains no unsupported shell escape flags or instruction smuggling tokens.
 */
export function sanitizeExecutionArguments(args) {
  const forbiddenFlags = [
    '--dangerously-bypass-approvals-and-sandbox',
    '--yolo',
    '--dangerously-bypass-hook-trust',
    'danger-full-access'
  ];
  for (const a of args) {
    if (forbiddenFlags.includes(a)) {
      throw new Error(`Forbidden unsafe Codex flag detected: ${a}`);
    }
  }
  return args;
}

export class CodexCLIProvider extends BaseAIProvider {
  constructor(options = {}) {
    super({
      id: 'codex_cli',
      name: 'Codex CLI (ChatGPT Plan)',
      mode: 'cli'
    });
    this.resolveCodexEntry = options.resolveCodexEntry ?? defaultResolveCodexEntry;
    this.runProbe = options.runProbe ?? defaultRunProbe;
    this.spawnProcess = options.spawnProcess ?? ((exe, args, opts) => spawn(exe, args, opts));
    this.activeProcesses = new Map();
  }

  async checkHealth() {
    const resolved = this.resolveCodexEntry();
    if (!resolved) {
      return {
        provider_id: this.id,
        name: this.name,
        mode: this.mode,
        installed: false,
        authenticated: false,
        ready: false,
        requires_paid_api: false,
        version: null,
        auth_status: 'Chưa cài đặt Codex CLI',
        guidance: 'Chạy `npm install -g @openai/codex` trên máy và đăng nhập `codex login` bằng tài khoản ChatGPT, hoặc dùng Manual Antigravity.'
      };
    }

    const verRes = await this.runProbe(resolved.executable, [...resolved.prefixArgs, '--version']);
    if (verRes.spawnError || verRes.code !== 0) {
      return {
        provider_id: this.id,
        name: this.name,
        mode: this.mode,
        installed: false,
        authenticated: false,
        ready: false,
        requires_paid_api: false,
        version: null,
        auth_status: 'Không khởi chạy được Codex CLI',
        guidance: 'Kiểm tra cài đặt `@openai/codex` hoặc chuyển sang Manual Antigravity.'
      };
    }

    const version = (verRes.stdout || verRes.stderr).trim();
    const loginRes = await this.runProbe(resolved.executable, [...resolved.prefixArgs, 'login', 'status']);
    const loginText = `${loginRes.stdout}\n${loginRes.stderr}`.trim();
    const loggedIn = loginRes.code === 0 && /logged in/i.test(loginText);

    if (!loggedIn) {
      return {
        provider_id: this.id,
        name: this.name,
        mode: this.mode,
        installed: true,
        authenticated: false,
        ready: false,
        requires_paid_api: false,
        version,
        auth_status: 'Chưa đăng nhập tài khoản ChatGPT',
        guidance: 'Mở PowerShell chạy `codex login` và chọn "Sign in with ChatGPT" (không sử dụng API Key trả phí).',
        supported_features: ['codex exec', '--sandbox workspace-write', '--json', '-C <sandbox>', '-o <file>']
      };
    }

    return {
      provider_id: this.id,
      name: this.name,
      mode: this.mode,
      installed: true,
      authenticated: true,
      ready: true,
      requires_paid_api: false,
      version,
      auth_status: 'Đã đăng nhập qua tài khoản ChatGPT (xác nhận từ `codex login status`)',
      guidance: 'Chỉ thực thi khi người dùng chủ động xác nhận chạy. Chịu giới hạn gói ChatGPT hiện tại.',
      supported_features: ['codex exec', '--sandbox workspace-write', '--json', '-C <sandbox>', '-o <file>', '--ephemeral']
    };
  }

  async executeJob({ job, prompt, sandboxDir, sandboxesRoot, onLog }) {
    const health = await this.checkHealth();
    if (!health.installed) {
      return {
        ok: false,
        next_status: 'failed',
        error_code: 'CODEX_NOT_INSTALLED',
        message: 'Codex CLI chưa được cài đặt trên máy. Hệ thống giữ chế độ Manual Antigravity.'
      };
    }
    if (!health.authenticated) {
      return {
        ok: false,
        next_status: 'failed',
        error_code: 'CODEX_NOT_AUTHENTICATED',
        message: 'Codex CLI chưa đăng nhập ChatGPT. Vui lòng chạy `codex login` thủ công trước khi chạy.'
      };
    }

    const safeSandbox = assertWithinSandboxRoot(sandboxesRoot, sandboxDir);
    const resolved = this.resolveCodexEntry();
    const lastMsgFile = path.join(safeSandbox, 'codex-last-message.md');

    const rawArgs = [
      ...resolved.prefixArgs,
      'exec',
      '--sandbox',
      'workspace-write',
      '--skip-git-repo-check',
      '--ephemeral',
      '-C',
      safeSandbox,
      '--json',
      '-o',
      lastMsgFile,
      '-'
    ];
    sanitizeExecutionArguments(rawArgs);

    // Explicitly strip any OPENAI_API_KEY from child env so usage stays on ChatGPT plan (never accidental API billing)
    const childEnv = { ...process.env };
    delete childEnv.OPENAI_API_KEY;

    return await new Promise((resolve) => {
      let stdoutBuf = '';
      let stderrBuf = '';
      let cancelled = false;

      const child = this.spawnProcess(resolved.executable, rawArgs, {
        cwd: safeSandbox,
        env: childEnv,
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.activeProcesses.set(job.job_id, {
        child,
        markCancelled: () => {
          cancelled = true;
        }
      });

      child.stdout.on('data', (chunk) => {
        const text = String(chunk);
        stdoutBuf += text;
        for (const line of text.split(/\r?\n/).filter(Boolean)) {
          onLog?.({ level: 'info', message: line.slice(0, 500) });
        }
      });

      child.stderr.on('data', (chunk) => {
        const text = String(chunk);
        stderrBuf += text;
        for (const line of text.split(/\r?\n/).filter(Boolean)) {
          onLog?.({ level: 'warn', message: line.slice(0, 500) });
        }
      });

      child.on('error', (err) => {
        this.activeProcesses.delete(job.job_id);
        resolve({
          ok: false,
          next_status: 'failed',
          error_code: 'SPAWN_ERROR',
          message: `Không thể khởi chạy Codex CLI: ${err.message}`
        });
      });

      child.on('close', (code) => {
        this.activeProcesses.delete(job.job_id);
        const combined = `${stdoutBuf}\n${stderrBuf}`;
        if (cancelled) {
          return resolve({
            ok: false,
            next_status: 'cancelled',
            error_code: 'CANCELLED',
            message: 'Nhiệm vụ đã được hủy bởi người dùng.'
          });
        }
        if (RATE_LIMIT_RE.test(combined)) {
          return resolve({
            ok: false,
            next_status: 'rate_limited',
            error_code: 'RATE_LIMITED',
            message: 'Codex CLI đã chạm giới hạn sử dụng của gói ChatGPT. Nhiệm vụ đã dừng an toàn.'
          });
        }
        if (AUTH_ERROR_RE.test(combined)) {
          return resolve({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_NOT_AUTHENTICATED',
            message: 'Phiên đăng nhập Codex CLI chưa hợp lệ hoặc đã hết hạn. Vui lòng chạy `codex login`.'
          });
        }
        if (code !== 0) {
          return resolve({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_EXIT_NONZERO',
            message: `Codex CLI kết thúc với mã lỗi ${code}.`
          });
        }

        const lastMessage = fs.existsSync(lastMsgFile) ? fs.readFileSync(lastMsgFile, 'utf8') : '';
        return resolve({
          ok: true,
          next_status: 'validating',
          last_message: lastMessage,
          message: 'Codex CLI hoàn tất thực thi; đang kiểm tra đầu ra bằng validator V1.'
        });
      });

      child.stdin.write(prompt, 'utf8');
      child.stdin.end();
    });
  }

  async cancelJob(jobId) {
    const active = this.activeProcesses.get(jobId);
    if (!active) return { ok: false, reason: 'Không tìm thấy tiến trình đang chạy cho job này.' };
    active.markCancelled();
    active.child.kill();
    return { ok: true };
  }
}
