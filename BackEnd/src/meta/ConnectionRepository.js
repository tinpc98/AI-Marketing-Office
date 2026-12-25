import fs from 'node:fs';
import path from 'node:path';

function emptyState() {
  return { schema_version: 2, revision: 0, pending_oauth: [], accounts: [], pages: [], profile_links: {} };
}

function accountIdFor(userId) {
  return `meta-${String(userId ?? '').trim()}`;
}

function normalizeAccount(account) {
  return {
    ...account,
    account_id: account.account_id || accountIdFor(account.user_id),
    status: account.status ?? 'connected'
  };
}

function normalizePage(page, accountId) {
  const currentLinks = Array.isArray(page.account_links) ? page.account_links : [];
  const links = accountId && page.page_token_encrypted
    ? [...currentLinks.filter((link) => link.account_id !== accountId), {
      account_id: accountId,
      page_token_encrypted: page.page_token_encrypted,
      tasks: page.tasks ?? [],
      status: page.status ?? 'available'
    }]
    : currentLinks;
  const { page_token_encrypted: _legacyToken, ...shared } = page;
  return { ...shared, account_links: links };
}

function migrateState(parsed) {
  if (parsed?.schema_version === 2 && Array.isArray(parsed.accounts) && Array.isArray(parsed.pages)) {
    return { ...emptyState(), ...parsed };
  }
  if (parsed?.schema_version !== 1 || !Array.isArray(parsed.pages)) {
    throw new Error('Meta connection repository has an unsupported format.');
  }

  const account = parsed.connection ? normalizeAccount(parsed.connection) : null;
  const accountId = account?.account_id ?? null;
  const profileLinks = { ...(parsed.profile_links ?? {}) };
  const pages = parsed.pages.map((page) => {
    if (page.linked_profile_id) profileLinks[page.page_id] = page.linked_profile_id;
    return normalizePage({ ...page, linked_profile_id: profileLinks[page.page_id] ?? page.linked_profile_id ?? null }, accountId);
  });
  return {
    ...emptyState(),
    revision: Number.isSafeInteger(parsed.revision) ? parsed.revision : 0,
    pending_oauth: Array.isArray(parsed.pending_oauth) ? parsed.pending_oauth : [],
    accounts: account ? [account] : [],
    pages,
    profile_links: profileLinks
  };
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
    else {
      const current = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (current?.schema_version === 1) {
        const backupPath = `${this.filePath}.schema-1.bak`;
        if (!fs.existsSync(backupPath)) fs.copyFileSync(this.filePath, backupPath, fs.constants.COPYFILE_EXCL);
        this.writeState(migrateState(current));
      }
    }
    return this;
  }

  readState() {
    if (!fs.existsSync(this.filePath)) return emptyState();
    const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
    return migrateState(parsed);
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
      const account = normalizeAccount(connection);
      state.profile_links ??= {};
      for (const page of state.pages) if (page.linked_profile_id) state.profile_links[page.page_id] = page.linked_profile_id;
      const index = state.accounts.findIndex((item) => item.account_id === account.account_id || item.user_id === account.user_id);
      if (index < 0) state.accounts.push(account);
      else state.accounts[index] = { ...state.accounts[index], ...account, account_id: state.accounts[index].account_id };
      const accountId = index < 0 ? account.account_id : state.accounts[index].account_id;
      const byId = new Map(state.pages.map((page) => [String(page.page_id), page]));
      const incomingIds = new Set(pages.map((page) => String(page.page_id)));
      for (const incoming of pages) {
        const pageId = String(incoming.page_id);
        const existing = byId.get(pageId) ?? { page_id: pageId, linked_profile_id: state.profile_links?.[pageId] ?? null, account_links: [] };
        const shared = {
          ...existing,
          ...incoming,
          page_id: pageId,
          account_links: existing.account_links ?? [],
          linked_profile_id: existing.linked_profile_id ?? state.profile_links?.[pageId] ?? null
        };
        byId.set(pageId, normalizePage(shared, accountId));
      }
      for (const [pageId, page] of byId) {
        if (!incomingIds.has(pageId)) {
          page.account_links = page.account_links.filter((link) => link.account_id !== accountId);
          if (page.account_links.length === 0) byId.delete(pageId);
        }
      }
      state.pages = [...byId.values()];
    });
  }

  async removeAccount(accountId) {
    return this.updateState((state) => {
      state.accounts = state.accounts.filter((item) => item.account_id !== String(accountId));
      state.pages = state.pages.map((page) => ({
        ...page,
        account_links: page.account_links.filter((link) => link.account_id !== String(accountId))
      })).filter((page) => page.account_links.length > 0);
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
      state.profile_links ??= {};
      if (profileId) state.profile_links[pageId] = profileId;
      else delete state.profile_links[pageId];
    });
  }

  async setPagePaused(pageId, paused) {
    return this.updateState((state) => {
      const page = state.pages.find((item) => item.page_id === String(pageId));
      if (!page) throw new Error('Không tìm thấy Meta Page cần cập nhật.');
      page.paused_for_publishing = paused === true;
    });
  }

  async disconnect() {
    return this.updateState((state) => {
      state.pending_oauth = [];
      state.profile_links = {};
      state.accounts = [];
      state.pages = [];
    });
  }
}
