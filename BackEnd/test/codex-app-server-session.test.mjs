import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CodexAppServerSession } from '../src/providers/CodexAppServerSession.js';
import { CodexCLIProvider } from '../src/providers/CodexCLIProvider.js';

class FakeAppServerChild extends EventEmitter {
  constructor() {
    super();
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.stdin = new PassThrough();
    this.stdin.on('data', (chunk) => {
      for (const line of String(chunk).split(/\r?\n/).filter(Boolean)) {
        const request = JSON.parse(line);
        if (!request.id) continue;
        const result = request.method === 'account/login/start'
          ? { type: 'chatgpt', loginId: 'login-test-id', authUrl: 'https://auth.openai.com/oauth/authorize?state=test' }
          : {};
        this.stdout.write(`${JSON.stringify({ id: request.id, result })}\n`);
      }
    });
  }

  kill() {
    this.emit('close', 0);
    return true;
  }
}

test('Codex App Server session uses official managed login, cancel, logout and account notifications', async () => {
  const child = new FakeAppServerChild();
  const session = new CodexAppServerSession({
    executable: 'codex.exe',
    env: {},
    cwd: os.tmpdir(),
    spawnProcess: () => child
  });
  await session.ready;
  const events = [];
  session.on('account/login/completed', (event) => events.push(event));
  session.on('account/updated', (event) => events.push(event));
  const login = await session.request('account/login/start', {
    type: 'chatgpt',
    useHostedLoginSuccessPage: true,
    appBrand: 'chatgpt'
  });
  assert.equal(login.type, 'chatgpt');
  assert.equal(login.loginId, 'login-test-id');
  assert.match(login.authUrl, /^https:\/\/auth\.openai\.com\//);
  await session.request('account/login/cancel', { loginId: login.loginId });
  await session.request('account/logout', {});
  child.stdout.write(`${JSON.stringify({ method: 'account/login/completed', params: { loginId: login.loginId, success: false } })}\n`);
  child.stdout.write(`${JSON.stringify({ method: 'account/updated', params: { authMode: null, planType: null } })}\n`);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events.map((event) => event.method ?? Object.keys(event)[0]), ['loginId', 'authMode']);
  await session.close();
  assert.equal(session.closed, true);
});

test('CodexCLIProvider validates the official auth URL and persists only the selected model slug', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-provider-settings-'));
  const settingsPath = path.join(dir, 'codex-provider-settings.json');
  const requests = [];
  const fakeSessionFactory = () => {
    const fakeSession = new EventEmitter();
    fakeSession.closed = false;
    fakeSession.ready = Promise.resolve(true);
    fakeSession.request = async (method, params) => {
      requests.push({ method, params });
      return method === 'account/login/start'
        ? { type: 'chatgpt', loginId: 'login-test-id', authUrl: 'https://auth.openai.com/oauth/authorize?state=test' }
        : {};
    };
    fakeSession.close = async () => {
      fakeSession.closed = true;
      fakeSession.emit('closed');
    };
    return fakeSession;
  };

  try {
    const provider = new CodexCLIProvider({
      settingsPath,
      resolveCodexEntry: () => ({ executable: 'codex.exe', prefixArgs: [] }),
      appServerSessionFactory: fakeSessionFactory
    });
    const login = await provider.startChatGPTLogin();
    assert.equal(login.status, 'pending');
    assert.equal(login.auth_url, 'https://auth.openai.com/oauth/authorize?state=test');
    assert.equal(provider.getLoginState().login_id, 'login-test-id');

    provider.getAccountStatus = async () => ({ available: true, models: [{ slug: 'codex-model-a' }] });
    await provider.setDefaultModel('codex-model-a');
    assert.deepEqual(JSON.parse(fs.readFileSync(settingsPath, 'utf8')).default_model, 'codex-model-a');
    await assert.rejects(() => provider.setDefaultModel('unavailable-model'), /MODEL_NOT_AVAILABLE/);
    const cancelled = await provider.cancelChatGPTLogin(login.login_id);
    assert.equal(cancelled.status, 'cancelled');
    await provider.logoutChatGPT();
    assert.deepEqual(requests.map((item) => item.method), [
      'account/login/start', 'account/login/cancel', 'account/logout'
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

