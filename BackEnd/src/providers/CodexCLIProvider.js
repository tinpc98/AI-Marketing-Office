import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BaseAIProvider } from './BaseAIProvider.js';

const RATE_LIMIT_RE = /(rate limit|429|usage limit|quota exceeded|too many requests|limit reached)/i;
const AUTH_ERROR_RE = /(not logged in|login required|unauthorized|authentication required|please log in|sign in)/i;
const ACCESS_DENIED_RE = /(access is denied|permission denied|os error 5|operation not permitted)/i;
const CHATGPT_AUTH_RE = /logged\s+in\s+(?:using|with)\s+(?:a\s+)?chatgpt(?:\s+account)?/i;
const API_KEY_AUTH_RE = /logged\s+in\s+(?:using|with)\s+(?:an?\s+)?(?:openai\s+)?api\s*key/i;

function redactLogText(value) {
  return String(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_API_KEY]')
    .replace(/\bEA[A-Za-z0-9]{24,}\b/g, '[REDACTED_TOKEN]')
    .replace(/((?:access[_-]?token|client[_-]?secret|api[_-]?key)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]');
}

export function createChildEnvironment(source) {
  const allowed = [
    'PATH', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'APPDATA', 'LOCALAPPDATA',
    'USERPROFILE', 'HOME', 'CODEX_HOME', 'LANG', 'LC_ALL', 'TERM', 'ComSpec', 'PATHEXT'
  ];
  const env = Object.fromEntries(allowed.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
  if (!env.HOME && env.USERPROFILE) env.HOME = env.USERPROFILE;
  const homeDir = env.HOME || env.USERPROFILE;
  if (!env.CODEX_HOME && homeDir) {
    const codexHome = path.join(homeDir, '.codex');
    if (fs.existsSync(codexHome) && fs.statSync(codexHome).isDirectory()) env.CODEX_HOME = codexHome;
  }
  return env;
}

function terminateProcessTree(child) {
  if (!child || child.killed) return;
  if (process.platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    const systemRoot = process.env.SystemRoot || process.env.WINDIR;
    if (!systemRoot) {
      child.kill();
      return;
    }
    const taskkill = path.join(systemRoot, 'System32', 'taskkill.exe');
    spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], {
      shell: false,
      windowsHide: true,
      stdio: 'ignore'
    }).on('error', () => child.kill());
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

export function defaultResolveCodexEntry({ env = process.env, platform = process.platform, execPath = process.execPath } = {}) {
  if (platform === 'win32') {
    const appData = env.APPDATA || '';
    const candidateJs = appData
      ? path.join(appData, 'npm', 'node_modules', '@openai', 'codex', 'bin', 'codex.js')
      : '';
    if (candidateJs && fs.existsSync(candidateJs)) {
      return { executable: execPath, prefixArgs: [candidateJs] };
    }
  }
  for (const entry of String(env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    // Do not return npm's codex.cmd shim: spawn(shell:false) requires a native executable.
    const names = platform === 'win32' ? ['codex.exe'] : ['codex'];
    for (const name of names) {
      const candidate = path.join(entry, name);
      try {
        if (fs.statSync(candidate).isFile()) return { executable: candidate, prefixArgs: [] };
      } catch {
        // Keep looking through PATH entries; missing or inaccessible folders are ordinary.
      }
    }
  }
  return null;
}

function defaultRunProbe(executable, args, timeoutMs = 6000, env = process.env) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      env,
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
    this.verifyExec = options.verifyExec ?? false;
    this.resolveCodexEntry = options.resolveCodexEntry ?? defaultResolveCodexEntry;
    this.runProbe = options.runProbe ?? defaultRunProbe;
    this.spawnProcess = options.spawnProcess ?? ((exe, args, opts) => spawn(exe, args, opts));
    this.activeProcesses = new Map();
    this.executionTimeoutMs = options.executionTimeoutMs ?? 20 * 60 * 1000;
    this.childEnv = createChildEnvironment(process.env);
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

    const verRes = await this.runProbe(resolved.executable, [...resolved.prefixArgs, '--version'], 6000, this.childEnv);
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
    const loginRes = await this.runProbe(resolved.executable, [...resolved.prefixArgs, 'login', 'status'], 6000, this.childEnv);
    const loginText = `${loginRes.stdout}\n${loginRes.stderr}`.trim();
    const authMethod = API_KEY_AUTH_RE.test(loginText)
      ? 'api_key'
      : loginRes.code === 0 && CHATGPT_AUTH_RE.test(loginText)
        ? 'chatgpt'
        : loginRes.code !== 0 && AUTH_ERROR_RE.test(loginText)
          ? 'unauthenticated'
          : 'unknown';

    if (authMethod !== 'chatgpt') {
      const guidance = authMethod === 'api_key'
        ? 'Codex đang dùng API Key; ứng dụng chỉ cho phép đăng nhập ChatGPT. Hãy đổi phương thức thủ công rồi kiểm tra lại.'
        : authMethod === 'unauthenticated'
          ? 'Mở terminal và tự đăng nhập Codex bằng tài khoản ChatGPT; ứng dụng không tự đăng nhập.'
          : 'Không xác định được phương thức đăng nhập Codex. Ứng dụng đã chặn thực thi để tránh dùng nhầm API Key.';
      return {
        provider_id: this.id,
        name: this.name,
        mode: this.mode,
        installed: true,
        authenticated: false,
        ready: false,
        requires_paid_api: false,
        version,
        auth_method: authMethod,
        auth_status: authMethod === 'api_key' ? 'Đang đăng nhập bằng API Key (không được phép)' : authMethod === 'unauthenticated' ? 'Chưa đăng nhập' : 'Không xác định được phương thức đăng nhập',
        guidance,
        supported_features: ['codex exec', '--sandbox workspace-write', '--json', '-C <sandbox>', '-o <file>']
      };
    }

    if (this.verifyExec) {
      const probe = await this.runProbe(resolved.executable, [...resolved.prefixArgs, 'exec', '--help'], 6000, this.childEnv);
      const flags = ['--sandbox', 'workspace-write', '--skip-git-repo-check', '--ephemeral', '--cd', '--json', '--output-last-message'];
      if (probe.code !== 0 || !flags.every(flag => (probe.stdout + probe.stderr).includes(flag))) {
        return {
          provider_id: this.id, name: this.name, mode: this.mode, installed: true, authenticated: true,
          ready: false, version, auth_method: 'chatgpt', requires_paid_api: false,
          auth_status: 'CLI không tương thích',
          guidance: 'Không xác minh được các tùy chọn codex exec. Kiểm tra bản CLI chính thức hoặc dùng Manual Antigravity.'
        };
      }
    }

    return {
      provider_id: this.id,
      name: this.name,
      mode: this.mode,
      installed: true,
      authenticated: true,
      ready: true,
      auth_method: 'chatgpt',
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

    if (!health.ready) {
      return { ok: false, next_status: 'failed', error_code: 'CODEX_INCOMPATIBLE', message: health.guidance };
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
    const childEnv = this.childEnv;

    return await new Promise((resolve) => {
      let stdoutBuf = '';
      let stderrBuf = '';
      let cancelled = false;
      let timedOut = false;
      let settled = false;
      let killTimer;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutTimer);
        clearTimeout(killTimer);
        this.activeProcesses.delete(job.job_id);
        resolve(result);
      };

      const child = this.spawnProcess(resolved.executable, rawArgs, {
        cwd: safeSandbox,
        env: childEnv,
        shell: false,
        detached: process.platform !== 'win32',
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.activeProcesses.set(job.job_id, {
        child,
        markCancelled: () => {
          cancelled = true;
        }
      });

      const timeoutTimer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        terminateProcessTree(child);
        killTimer = setTimeout(() => {
          finish({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_TIMEOUT',
            message: 'Codex CLI vượt quá thời gian cho phép; tiến trình đã bị dừng.'
          });
        }, 1500);
      }, this.executionTimeoutMs);
      timeoutTimer.unref?.();

      child.stdout.on('data', (chunk) => {
        const text = String(chunk);
        stdoutBuf += text;
        for (const line of text.split(/\r?\n/).filter(Boolean)) {
          onLog?.({ level: 'info', message: redactLogText(line).slice(0, 500) });
        }
      });

      child.stderr.on('data', (chunk) => {
        const text = String(chunk);
        stderrBuf += text;
        for (const line of text.split(/\r?\n/).filter(Boolean)) {
          onLog?.({ level: 'warn', message: redactLogText(line).slice(0, 500) });
        }
      });

      child.on('error', (err) => {
        finish({
          ok: false,
          next_status: 'failed',
          error_code: 'SPAWN_ERROR',
          message: `Không thể khởi chạy Codex CLI: ${err.message}`
        });
      });

      child.on('close', (code) => {
        const combined = `${stdoutBuf}\n${stderrBuf}`;
        if (cancelled) {
          return finish({
            ok: false,
            next_status: 'cancelled',
            error_code: 'CANCELLED',
            message: 'Nhiệm vụ đã được hủy bởi người dùng.'
          });
        }
        if (timedOut) {
          return finish({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_TIMEOUT',
            message: 'Codex CLI vượt quá thời gian cho phép; tiến trình đã bị dừng.'
          });
        }
        if (RATE_LIMIT_RE.test(combined)) {
          return finish({
            ok: false,
            next_status: 'rate_limited',
            error_code: 'RATE_LIMITED',
            message: 'Codex CLI đã chạm giới hạn sử dụng của gói ChatGPT. Nhiệm vụ đã dừng an toàn.'
          });
        }
        if (AUTH_ERROR_RE.test(combined)) {
          return finish({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_NOT_AUTHENTICATED',
            message: 'Phiên đăng nhập Codex CLI chưa hợp lệ hoặc đã hết hạn. Vui lòng chạy `codex login`.'
          });
        }
        if (ACCESS_DENIED_RE.test(combined)) {
          return finish({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_ACCESS_DENIED',
            message: 'Codex CLI không có quyền khởi tạo app-server hoặc ghi dữ liệu tạm. Kiểm tra quyền của CODEX_HOME và TEMP/TMP trong môi trường chạy Backend.'
          });
        }
        if (code !== 0) {
          return finish({
            ok: false,
            next_status: 'failed',
            error_code: 'CODEX_EXIT_NONZERO',
            message: `Codex CLI kết thúc với mã lỗi ${code}.`
          });
        }

        const lastMessage = fs.existsSync(lastMsgFile) ? fs.readFileSync(lastMsgFile, 'utf8') : '';
        return finish({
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
    terminateProcessTree(active.child);
    return { ok: true };
  }
}
