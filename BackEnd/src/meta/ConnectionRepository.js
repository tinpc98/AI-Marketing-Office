import fs from 'node:fs';
import path from 'node:path';

function emptyState() {
  return { schema_version: 1, revision: 0, pending_oauth: [], connection: null, pages: [] };
}

export class ConnectionRepository {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.filePath = path.join(this.dataDir, 'meta-connections.json');
    this.writeTail = Promise.resolve();
  }

  async init() {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    if (!fs.existsSync(this.filePath)) this.writeState(emptyState());
    return this;
  }

  readState() {
    if (!fs.existsSync(this.filePath)) return emptyState();
    const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    if (!parsed || parsed.schema_version !== 1 || !Array.isArray(parsed.pages)) {
      throw new Error('Meta connection repository has an unsupported format.');
    }
    return { ...emptyState(), ...parsed };
  }

  async getState() {
    await this.init();
    return structuredClone(this.readState());
  }

  async updateState(mutator) {
    const operation = this.writeTail.then(async () => {
      await this.init();
      const draft = structuredClone(this.readState());
      const result = await mutator(draft);
      this.writeState({ ...draft, revision: draft.revision + 1 });
      return result;
    });
    this.writeTail = operation.catch(() => {});
    return operation;
  }

  writeState(state) {
    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    const tempPath = `${this.filePath}.${suffix}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    try {
      fs.chmodSync(tempPath, 0o600);
    } catch {
      // Windows ACLs are managed by the account and filesystem rather than POSIX modes.
    }
    fs.renameSync(tempPath, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {
      // Windows ACLs are managed by the account and filesystem rather than POSIX modes.
    }
  }

  async savePendingOAuth(stateHash, expiresAt) {
    return this.updateState((state) => {
      const now = Date.now();
      state.pending_oauth = state.pending_oauth.filter((item) => Date.parse(item.expires_at) > now);
      state.pending_oauth.push({ state_hash: stateHash, expires_at: expiresAt });
      state.pending_oauth = state.pending_oauth.slice(-10);
    });
  }

  async consumePendingOAuth(stateHash, now = new Date()) {
    return this.updateState((state) => {
      const match = state.pending_oauth.find((item) => item.state_hash === stateHash && Date.parse(item.expires_at) > now.getTime());
      state.pending_oauth = state.pending_oauth.filter((item) => item.state_hash !== stateHash);
      return Boolean(match);
    });
  }

  async saveConnection(connection, pages, expectedRevision) {
    return this.updateState((state) => {
      if (expectedRevision !== undefined && state.revision !== expectedRevision) {
        throw new Error('Phiên kết nối đã thay đổi. Hãy tải lại danh sách.');
      }
      // Only keep the local mapping when Meta no longer returns a page, never a revoked token.
      const links = new Map(Object.entries(state.profile_links ?? {}));
      for (const page of state.pages) {
        if (page.linked_profile_id) links.set(page.page_id, page.linked_profile_id);
      }
      state.profile_links = Object.fromEntries(links);
      state.connection = connection;
      state.pages = pages.map((page) => ({ ...page, linked_profile_id: links.get(page.page_id) ?? null }));
    });
  }

  async setLinkedProfile(pageId, profileId) {
    return this.updateState((state) => {
      const page = state.pages.find((item) => item.page_id === pageId);
      if (!page) throw new Error('Meta Page chưa được cấp quyền hoặc đã bị gỡ khỏi danh sách.');
      if (page.linked_profile_id && page.linked_profile_id !== profileId) {
        throw new Error('Page ID đã liên kết với hồ sơ khác.');
      }
      if (state.pages.some((item) => item.page_id !== pageId && item.linked_profile_id === profileId)) {
        throw new Error('Hồ sơ local đã được liên kết với một Meta Page khác.');
      }
      page.linked_profile_id = profileId || null;
    });
  }

  async disconnect() {
    return this.updateState((state) => {
      state.pending_oauth = [];
      state.profile_links = {};
      state.connection = null;
      state.pages = [];
    });
  }
}
