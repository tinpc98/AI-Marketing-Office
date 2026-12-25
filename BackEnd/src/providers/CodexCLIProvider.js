import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BaseAIProvider } from './BaseAIProvider.js';
import { CodexAppServerSession } from './CodexAppServerSession.js';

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

function readModelCatalog(result) {
  const source = Array.isArray(result?.data) ? result.data : Array.isArray(result?.models) ? result.models : [];
  return source
    .filter((item) => item && typeof item === 'object' && item.hidden !== true)
    .map((item) => ({
      slug: String(item.model ?? item.slug ?? item.id ?? '').trim(),
      display_name: String(item.displayName ?? item.display_name ?? item.name ?? item.model ?? item.slug ?? item.id ?? '').trim(),
      description: typeof item.description === 'string' ? item.description : null
    }))
    .filter((item) => item.slug)
    .slice(0, 100);
}

function readRateLimitSnapshot(result) {
  const snapshot = result?.rateLimits ?? result?.rate_limits ?? result;
  if (!snapshot || typeof snapshot !== 'object') return null;
  const window = (value, label) => value && typeof value === 'object' ? {
    label,
    used_percent: Number.isFinite(value.usedPercent) ? value.usedPercent : null,
    remaining_percent: Number.isFinite(value.usedPercent) ? Math.max(0, 100 - value.usedPercent) : null,
    window_duration_minutes: Number.isFinite(value.windowDurationMins) ? value.windowDurationMins : null,
    resets_at: Number.isFinite(value.resetsAt) ? value.resetsAt : null
  } : null;
  const windows = [window(snapshot.primary, 'primary'), window(snapshot.secondary, 'secondary')].filter(Boolean);
  if (!windows.length && snapshot.spendControlReached === undefined && !snapshot.credits) return null;
  return {
    limit_name: typeof snapshot.limitName === 'string' ? snapshot.limitName : null,
    plan_type: typeof snapshot.planType === 'string' ? snapshot.planType : null,
    spend_control_reached: typeof snapshot.spendControlReached === 'boolean' ? snapshot.spendControlReached : null,
    rate_limit_reached_type: typeof snapshot.rateLimitReachedType === 'string' ? snapshot.rateLimitReachedType : null,
    windows,
    credits: snapshot.credits && typeof snapshot.credits === 'object' ? {
      has_credits: Boolean(snapshot.credits.hasCredits),
      unlimited: Boolean(snapshot.credits.unlimited),
      balance: typeof snapshot.credits.balance === 'string' ? snapshot.credits.balance : null
    } : null
  };
}

function probeAppServer({ resolved, spawnProcess, env, timeoutMs = 12000 }) {
  return new Promise((resolve) => {
    let settled = false;
    let buffer = '';
    let stderr = '';
    let initialized = false;
    const responses = new Map();
    const child = spawnProcess(resolved.executable, [...resolved.prefixArgs, 'app-server', '--listen', 'stdio://'], {
      cwd: env.USERPROFILE || process.cwd(),
      env,
      shell: false,
      detached: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
      try { child.stdin.end(); } catch { /* Process may already have closed. */ }
      const closeTimer = setTimeout(() => {
        if (!child.killed) child.kill();
      }, 500);
      closeTimer.unref?.();
    };

    const writeMessage = (message) => {
      if (settled) return false;
      try {
        child.stdin.write(`${JSON.stringify(message)}\n`);
        return true;
      } catch {
        finish({ ok: false, error_code: 'APP_SERVER_WRITE_FAILED' });
        return false;
      }
    };

    const timer = setTimeout(() => finish({ ok: false, error_code: 'APP_SERVER_TIMEOUT' }), timeoutMs);
    timer.unref?.();

    child.stdout.on('data', (chunk) => {
      buffer += String(chunk);
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let message;
        try { message = JSON.parse(line); } catch { continue; }
        if (message.id === 1) {
          if (message.error) return finish({ ok: false, error_code: 'APP_SERVER_INIT_FAILED' });
          if (initialized) continue;
          initialized = true;
          if (!writeMessage({ method: 'initialized', params: {} })) return;
          if (!writeMessage({ id: 2, method: 'model/list', params: {} })) return;
          if (!writeMessage({ id: 3, method: 'account/rateLimits/read', params: {} })) return;
          if (!writeMessage({ id: 4, method: 'account/read', params: {} })) return;
          continue;
        }
        if ([2, 3, 4].includes(message.id)) {
          responses.set(message.id, message);
          if ([2, 3, 4].every((id) => responses.has(id))) {
            const modelResponse = responses.get(2);
            const rateResponse = responses.get(3);
            const accountResponse = responses.get(4);
            const account = accountResponse.result?.account;
            finish({
              ok: true,
              models: readModelCatalog(modelResponse.result),
              rate_limits: rateResponse.error ? null : readRateLimitSnapshot(rateResponse.result),
              rate_limits_error: rateResponse.error?.code === -32600 && rateResponse.error?.data?.reason === 'usageUnavailable'
                ? 'USAGE_UNAVAILABLE'
                : rateResponse.error ? 'USAGE_READ_FAILED' : null,
              account: account && typeof account === 'object' ? {
                email: typeof account.email === 'string' ? account.email : null,
                plan_type: typeof account.planType === 'string' ? account.planType : null
              } : null,
              account_error: accountResponse.error ? 'ACCOUNT_READ_FAILED' : null,
              diagnostics: stderr ? 'app-server emitted a diagnostic; details omitted' : null
            });
          }
        }
      }
    });

    child.stderr.on('data', (chunk) => { stderr = (stderr + String(chunk)).slice(-1200); });
    child.stdin.once?.('error', () => finish({ ok: false, error_code: 'APP_SERVER_WRITE_FAILED' }));
    child.once('error', () => finish({ ok: false, error_code: 'APP_SERVER_SPAWN_FAILED' }));
    child.once('close', (code) => {
      if (!settled) finish({ ok: false, error_code: code === 0 ? 'APP_SERVER_EOF' : 'APP_SERVER_EXIT' });
    });

    writeMessage({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'ai_marketing_office', title: 'AI Marketing Office', version: '3.1.6' } }
    });
  });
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
    this.settingsPath = options.settingsPath ? path.resolve(options.settingsPath) : null;
    this.appServerSessionFactory = options.appServerSessionFactory ?? ((resolved, env) => new CodexAppServerSession({
      executable: resolved.executable,
      prefixArgs: resolved.prefixArgs,
      env,
      cwd: env.USERPROFILE || env.HOME || process.cwd(),
      spawnProcess: this.spawnProcess
    }));
    this.appServerSession = null;
    this.appServerSessionPromise = null;
    this.loginState = null;
    this.authMode = null;
    this.planType = null;
    this.defaultModel = this.readSettings().default_model ?? null;
  }

  readSettings() {
    if (!this.settingsPath) return {};
    try {
      const value = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8'));
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  async persistSettings(patch) {
    if (!this.settingsPath) throw new Error('MODEL_SETTINGS_UNAVAILABLE');
    const next = { ...this.readSettings(), ...patch, updated_at: new Date().toISOString() };
    fs.mkdirSync(path.dirname(this.settingsPath), { recursive: true });
    const tempPath = `${this.settingsPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(next, null, 2), { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(tempPath, this.settingsPath);
    return next;
  }

  async getAppServerSession() {
    if (this.appServerSession && !this.appServerSession.closed) return this.appServerSession;
    if (this.appServerSessionPromise) return this.appServerSessionPromise;
    const resolved = this.resolveCodexEntry();
    if (!resolved) throw new Error('CODEX_NOT_INSTALLED');

    this.appServerSessionPromise = (async () => {
      const session = this.appServerSessionFactory(resolved, this.childEnv);
      session.on('account/updated', (event) => {
        this.authMode = typeof event.authMode === 'string' ? event.authMode : null;
        this.planType = typeof event.planType === 'string' ? event.planType : null;
      });
      session.on('account/login/completed', (event) => {
        if (!this.loginState || this.loginState.status !== 'pending' || (event.loginId && event.loginId !== this.loginState.login_id)) return;
        this.loginState = {
          ...this.loginState,
          status: event.success === true ? 'completed' : 'failed',
          success: event.success === true,
          error_code: event.success === true ? null : 'CHATGPT_LOGIN_FAILED',
          auth_url: null,
          completed_at: new Date().toISOString()
        };
        void session.close();
      });
      session.once('closed', () => {
        if (this.appServerSession === session) this.appServerSession = null;
      });
      try {
        await session.ready;
      } catch {
        await session.close().catch(() => {});
        throw new Error('APP_SERVER_UNAVAILABLE');
      }
      this.appServerSession = session;
      return session;
    })();

    try {
      return await this.appServerSessionPromise;
    } finally {
      this.appServerSessionPromise = null;
    }
  }

  async startChatGPTLogin() {
    if (this.loginState?.status === 'pending') {
      return this.getLoginState();
    }
    const session = await this.getAppServerSession();
    const result = await session.request('account/login/start', {
      type: 'chatgpt'
    });
    const loginId = typeof result.loginId === 'string' ? result.loginId : null;
    let authUrl;
    try {
      const parsed = new URL(String(result.authUrl ?? ''));
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'auth.openai.com' || parsed.username || parsed.password) {
        throw new Error('invalid');
      }
      authUrl = parsed.toString();
    } catch {
      if (loginId) await session.request('account/login/cancel', { loginId }).catch(() => {});
      throw new Error('CHATGPT_LOGIN_URL_INVALID');
    }
    this.loginState = {
      login_id: loginId,
      status: 'pending',
      success: null,
      error_code: null,
      auth_url: authUrl,
      started_at: new Date().toISOString(),
      completed_at: null
    };
    return this.getLoginState();
  }

  getLoginState() {
    if (!this.loginState) return { status: 'idle', auth_url: null };
    return { ...this.loginState };
  }

  async cancelChatGPTLogin(loginId) {
    if (!this.loginState || this.loginState.login_id !== loginId || this.loginState.status !== 'pending') {
      throw new Error('CHATGPT_LOGIN_NOT_PENDING');
    }
    const session = await this.getAppServerSession();
    await session.request('account/login/cancel', { loginId });
    this.loginState = { ...this.loginState, status: 'cancelled', auth_url: null, completed_at: new Date().toISOString() };
    await session.close();
    return this.getLoginState();
  }

  async logoutChatGPT() {
    const session = await this.getAppServerSession();
    await session.request('account/logout', {});
    await session.close();
    this.loginState = null;
    this.authMode = null;
    this.planType = null;
    return { logged_out: true };
  }

  async setDefaultModel(modelSlug) {
    const slug = String(modelSlug ?? '').trim();
    if (!slug || slug.length > 160) throw new Error('MODEL_INVALID');
    const status = await this.getAccountStatus();
    if (!status.available || !status.models.some((model) => model.slug === slug)) {
      throw new Error('MODEL_NOT_AVAILABLE');
    }
    await this.persistSettings({ default_model: slug });
    this.defaultModel = slug;
    return { default_model: slug };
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
        guidance: 'Chưa tìm thấy Codex CLI chính thức. Cài Codex CLI trước, sau đó có thể đăng nhập bằng ChatGPT ngay trong mục Quản lý dịch vụ; hoặc dùng Prompt thủ công.'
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
        guidance: 'Kiểm tra cài đặt `@openai/codex` hoặc chọn Prompt thủ công.'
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
          ? 'Mở Quản lý dịch vụ và bấm “Đăng nhập với ChatGPT” để xác thực qua Codex App Server.'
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
          guidance: 'Không xác minh được các tùy chọn codex exec. Kiểm tra bản CLI chính thức hoặc chọn Prompt thủ công.'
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

  async getAccountStatus() {
    const health = await this.checkHealth();
    if (!health.ready) {
      return {
        available: false,
        authenticated: health.authenticated,
        auth_method: health.auth_method ?? null,
        version: health.version,
        models: [],
        rate_limits: null,
        message: health.guidance
      };
    }
    const resolved = this.resolveCodexEntry();
    if (!resolved) return { available: false, authenticated: true, models: [], rate_limits: null, message: 'Codex CLI không còn khả dụng.' };
    const result = await probeAppServer({ resolved, spawnProcess: this.spawnProcess, env: this.childEnv });
    if (!result.ok) {
      return {
        available: false,
        authenticated: true,
        auth_method: 'chatgpt',
        version: health.version,
        models: [],
        rate_limits: null,
        error_code: result.error_code,
        message: 'App-server chưa trả được danh mục model hoặc hạn mức. Hãy thử lại hoặc mở trang Usage trong ChatGPT.'
      };
    }
    return {
      available: true,
      authenticated: true,
      auth_method: 'chatgpt',
      version: health.version,
      account: result.account,
      models: result.models,
      default_model: this.defaultModel,
      rate_limits: result.rate_limits,
      rate_limits_error: result.rate_limits_error,
      account_error: result.account_error,
      checked_at: new Date().toISOString(),
      message: result.rate_limits ? 'Đã đọc hạn mức ChatGPT qua Codex app-server.' : 'Model đã đọc được; hạn mức hiện không được app-server cung cấp cho tài khoản này.'
    };
  }

  async executeJob({ job, prompt, sandboxDir, sandboxesRoot, onLog, preflightHealth }) {
    const health = preflightHealth ?? await this.checkHealth();
    if (!health.installed) {
      return {
        ok: false,
        next_status: 'failed',
        error_code: 'CODEX_NOT_INSTALLED',
        message: 'Codex CLI chưa được cài đặt trên máy. Có thể dùng chế độ Prompt thủ công.'
      };
    }
    if (!health.authenticated) {
      return {
        ok: false,
        next_status: 'failed',
        error_code: 'CODEX_NOT_AUTHENTICATED',
        message: 'Codex CLI chưa đăng nhập ChatGPT. Hãy dùng nút “Đăng nhập với ChatGPT” trong Quản lý dịch vụ.'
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
      ...(this.defaultModel ? ['--model', this.defaultModel] : []),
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
            message: 'Phiên đăng nhập ChatGPT chưa hợp lệ hoặc đã hết hạn. Hãy đăng nhập lại trong Quản lý dịch vụ.'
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
