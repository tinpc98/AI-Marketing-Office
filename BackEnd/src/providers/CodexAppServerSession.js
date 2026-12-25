import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';

/**
 * A small JSONL client for the local Codex App Server stdio protocol.
 * It only forwards managed account operations and never reads auth files.
 */
export class CodexAppServerSession extends EventEmitter {
  constructor({ executable, prefixArgs = [], env, cwd, spawnProcess, timeoutMs = 15000 }) {
    super();
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    this.timeoutMs = timeoutMs;
    this.child = spawnProcess(executable, [...prefixArgs, 'app-server', '--listen', 'stdio://'], {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      detached: false,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    this.reader = createInterface({ input: this.child.stdout });
    this.reader.on('line', (line) => this.handleLine(line));
    this.child.stderr.on('data', () => {
      // Diagnostics may contain local account details; do not retain or log them.
    });
    this.child.once('error', () => this.failAll('APP_SERVER_SPAWN_FAILED'));
    this.child.once('close', () => {
      this.closed = true;
      process.removeListener('exit', this.processExitHandler);
      this.failAll('APP_SERVER_CLOSED');
      this.emit('closed');
    });
    this.processExitHandler = () => {
      if (!this.closed) this.child.kill();
    };
    process.on('exit', this.processExitHandler);

    this.ready = this.initialize();
  }

  async initialize() {
    await this.sendRequest('initialize', {
      clientInfo: {
        name: 'ai_marketing_office',
        title: 'AI Marketing Office',
        version: '3.1.6'
      }
    });
    this.sendNotification('initialized', {});
    return true;
  }

  async request(method, params = {}) {
    await this.ready;
    if (this.closed) throw new Error('APP_SERVER_CLOSED');
    return this.sendRequest(method, params);
  }

  sendRequest(method, params = {}) {
    if (this.closed || !this.child?.stdin?.writable) return Promise.reject(new Error('APP_SERVER_CLOSED'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('APP_SERVER_TIMEOUT'));
      }, this.timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin.write(`${JSON.stringify({ id, method, params })}\n`, 'utf8', (error) => {
          if (!error) return;
          const pending = this.pending.get(id);
          if (!pending) return;
          this.pending.delete(id);
          clearTimeout(pending.timer);
          pending.reject(new Error('APP_SERVER_WRITE_FAILED'));
        });
      } catch {
        const pending = this.pending.get(id);
        if (pending) {
          this.pending.delete(id);
          clearTimeout(pending.timer);
          pending.reject(new Error('APP_SERVER_WRITE_FAILED'));
        }
      }
    });
  }

  sendNotification(method, params = {}) {
    if (this.closed || !this.child?.stdin?.writable) return false;
    try {
      this.child.stdin.write(`${JSON.stringify({ method, params })}\n`, 'utf8');
      return true;
    } catch {
      return false;
    }
  }

  handleLine(line) {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message && Object.hasOwn(message, 'id')) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new Error(`APP_SERVER_REQUEST_FAILED:${Number(message.error.code) || 'unknown'}`));
      } else {
        pending.resolve(message.result ?? {});
      }
      return;
    }
    if (typeof message?.method === 'string') {
      this.emit(message.method, message.params ?? {});
    }
  }

  failAll(code) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(code));
    }
    this.pending.clear();
  }

  async close() {
    if (this.closed) return;
    this.reader.close();
    try { this.child.stdin.end(); } catch { /* The child may already have exited. */ }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (!this.closed) this.child.kill();
        resolve();
      }, 500);
      this.child.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}
