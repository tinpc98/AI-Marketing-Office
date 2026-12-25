import { IMPORT_PERMISSIONS, readMetaAuthorization } from './MetaOAuthService.js';
import { MetaGraphError } from './MetaGraphClient.js';

function publicPage(page) {
  const links = Array.isArray(page.account_links) ? page.account_links : [];
  const tasks = [...new Set(links.flatMap((link) => link.tasks ?? []))];
  const status = links.some((link) => link.status === 'available')
    ? 'available'
    : links.some((link) => link.status === 'missing_page_task') ? 'missing_page_task' : 'unavailable';
  return {
    page_id: page.page_id,
    name: page.name,
    facebook_url: page.facebook_url ?? null,
    facebook_avatar_url: page.facebook_avatar_url ?? null,
    category: page.category ?? null,
    tasks,
    status,
    account_ids: links.map((link) => link.account_id),
    paused_for_publishing: page.paused_for_publishing === true,
    linked_profile_id: page.linked_profile_id ?? null
  };
}

function accountStatus(account, configured) {
  if (!configured && account.connection_type !== 'page_token_test') return 'not_configured';
  if (account.user_token_expires_at && Date.parse(account.user_token_expires_at) <= Date.now()) return 'token_expired';
  return account.status ?? 'connected';
}

function publicAccount(account, pages, configured) {
  const usablePages = pages.filter((page) => page.account_links.some((link) => link.account_id === account.account_id));
  return {
    account_id: account.account_id,
    connection_type: account.connection_type ?? 'facebook_login',
    user: { id: account.user_id, name: account.user_name },
    status: accountStatus(account, configured),
    granted_permissions: account.granted_permissions ?? [],
    missing_permissions: account.missing_permissions ?? [],
    connected_at: account.connected_at ?? null,
    last_verified_at: account.last_verified_at ?? null,
    user_token_expires_at: account.user_token_expires_at ?? null,
    page_count: usablePages.length,
    can_import: ['connected', 'missing_permissions'].includes(accountStatus(account, configured))
      && account.connection_type !== 'page_token_test'
      && IMPORT_PERMISSIONS.every((permission) => account.granted_permissions?.includes(permission))
  };
}

function authFailureStatus(error) {
  if (!(error instanceof MetaGraphError) || !error.is_auth_error) return null;
  if (Number(error.meta_subcode) === 463) return 'token_expired';
  if (Number(error.meta_subcode) === 458) return 'token_revoked';
  if ([459, 460, 464, 467].includes(Number(error.meta_subcode))) return 'reauth_required';
  return 'token_invalid';
}

export class MetaConnectionService {
  constructor({ repository, tokenVault, graphClient, pageService, oauthService } = {}) {
    this.repository = repository;
    this.tokenVault = tokenVault;
    this.graphClient = graphClient;
    this.pageService = pageService;
    this.oauthService = oauthService;
  }

  async getStatus() {
    const config = this.oauthService.configurationStatus();
    const state = await this.repository.getState();
    const accounts = state.accounts.map((account) => publicAccount(account, state.pages, config.configured));
    const connectedAccount = accounts.find((account) => account.status === 'connected') ?? null;
    const representative = connectedAccount ?? accounts[0] ?? null;
    const status = connectedAccount ? 'connected'
      : !config.configured ? 'not_configured'
        : accounts.length === 0 ? 'not_connected'
          : accounts.some((account) => account.status === 'missing_permissions') ? 'missing_permissions'
            : accounts[0].status;
    const canImport = accounts.some((account) => account.can_import);
    const accountMap = new Map(accounts.map((account) => [account.account_id, account]));
    const pages = state.pages.map(publicPage).filter((page) => page.account_ids.some((id) => {
      const account = accountMap.get(id);
      return account?.can_import || (account?.connection_type === 'page_token_test' && account.status === 'connected');
    }));
    const canViewPages = canImport || accounts.some((account) =>
      account.connection_type === 'page_token_test' && account.status === 'connected');
    return {
      status,
      configured: config.configured,
      configuration: config,
      user: accounts.length === 1 ? accounts[0].user : null,
      accounts,
      granted_permissions: representative?.granted_permissions ?? [],
      missing_permissions: representative?.missing_permissions ?? [],
      connected_at: representative?.connected_at ?? null,
      last_verified_at: representative?.last_verified_at ?? null,
      can_import: canImport,
      pages: canViewPages ? pages : []
    };
  }

  async verify({ accountId, checkLinked = true } = {}) {
    const initial = await this.repository.getState();
    const targets = accountId
      ? initial.accounts.filter((account) => account.account_id === String(accountId))
      : initial.accounts;
    if (!targets.length) return this.getStatus();
    for (const connection of targets) {
      const state = await this.repository.getState();
      const current = state.accounts.find((account) => account.account_id === connection.account_id);
      if (!current) continue;
      try {
        if (current.connection_type === 'page_token_test') {
          const pageToken = this.tokenVault.open(current.user_token_encrypted);
          const details = await this.pageService.getDetails(current.user_id, pageToken);
          const page = {
            page_id: String(details.id ?? current.user_id), name: String(details.name ?? current.user_name),
            facebook_url: details.link ?? null, facebook_avatar_url: details.picture?.data?.url ?? null,
            category: details.category ?? null, tasks: Array.isArray(details.tasks) ? details.tasks.map(String) : [],
            status: this.pageService.hasCreateContentTask(details) ? 'available' : 'missing_page_task',
            page_token_encrypted: this.tokenVault.seal(pageToken)
          };
          await this.repository.saveConnection({
            ...current,
            status: page.status === 'available' ? 'connected' : 'missing_page_task',
            last_verified_at: new Date().toISOString()
          }, [page]);
          continue;
        }
        if (!this.oauthService.configurationStatus().configured) continue;
        const userToken = this.tokenVault.open(current.user_token_encrypted);
        const latest = await readMetaAuthorization(this, userToken, current.user_id);
        if (checkLinked && latest.connection.status === 'connected') {
          const linked = new Set(state.pages.filter((page) => page.linked_profile_id).map((page) => page.page_id));
          for (const page of latest.pages.filter((item) => linked.has(item.page_id))) {
            await this.pageService.getDetails(page.page_id, this.tokenVault.open(page.page_token_encrypted));
          }
        }
        await this.repository.saveConnection({
          ...current,
          ...latest.connection,
          account_id: current.account_id,
          user_token_encrypted: current.user_token_encrypted
        }, latest.pages);
      } catch (error) {
        await this.repository.updateState((draft) => {
          const latestAccount = draft.accounts.find((item) => item.account_id === current.account_id);
          if (!latestAccount) return;
          latestAccount.status = authFailureStatus(error) ?? 'connection_error';
          latestAccount.last_verified_at = new Date().toISOString();
        });
      }
    }
    return this.getStatus();
  }

  async addPageAccessToken(token) {
    const value = String(token ?? '').trim();
    if (value.length < 8 || value.length > 4096 || /\s/.test(value)) throw new Error('Page Access Token không hợp lệ.');
    const profile = await this.graphClient.request('me', { token: value, params: { fields: 'id,name' } });
    if (!/^[1-9]\d*$/.test(String(profile.id ?? ''))) throw new Error('Token không đại diện cho một Facebook Page hợp lệ.');
    const details = await this.pageService.getDetails(String(profile.id), value);
    const account = {
      account_id: `meta-page-token-${profile.id}`,
      connection_type: 'page_token_test',
      user_id: String(profile.id),
      user_name: String(details.name ?? profile.name ?? `Facebook Page ${profile.id}`),
      status: this.pageService.hasCreateContentTask(details) ? 'connected' : 'missing_page_task',
      granted_permissions: [],
      missing_permissions: [],
      user_token_encrypted: this.tokenVault.seal(value),
      connected_at: new Date().toISOString(),
      last_verified_at: new Date().toISOString()
    };
    const page = {
      page_id: String(profile.id),
      name: String(details.name ?? profile.name ?? ''),
      facebook_url: details.link ?? null,
      facebook_avatar_url: details.picture?.data?.url ?? null,
      category: details.category ?? null,
      tasks: Array.isArray(details.tasks) ? details.tasks.map(String) : [],
      status: this.pageService.hasCreateContentTask(details) ? 'available' : 'missing_page_task',
      page_token_encrypted: this.tokenVault.seal(value)
    };
    await this.repository.saveConnection(account, [page]);
    return this.getStatus();
  }

  async linkPage(profileId, pageId) {
    if (!String(profileId ?? '').trim() || !String(pageId ?? '').trim()) throw new Error('Local fanpage and Meta Page IDs are required.');
    await this.repository.setLinkedProfile(String(pageId), String(profileId));
    return this.getStatus();
  }

  async setPagePaused(pageId, paused) {
    await this.repository.setPagePaused(String(pageId), paused);
    return this.getStatus();
  }

  async getLinkedPageToken(profileId) {
    const state = await this.repository.getState();
    const page = state.pages.find((item) => item.linked_profile_id === profileId);
    if (!page) return null;
    const accountById = new Map(state.accounts.map((account) => [account.account_id, account]));
    const link = page.account_links.find((item) => {
      const account = accountById.get(item.account_id);
      return account && accountStatus(account, this.oauthService.configurationStatus().configured) === 'connected'
        && item.status === 'available';
    });
    if (!link) return null;
    return {
      pageId: page.page_id,
      accountId: link.account_id,
      token: this.tokenVault.open(link.page_token_encrypted),
      page: { ...publicPage(page), tasks: link.tasks ?? [], status: link.status }
    };
  }

  async getPageDetails(pageId, accountId) {
    const state = await this.repository.getState();
    const page = state.pages.find((item) => item.page_id === String(pageId));
    if (!page) throw new Error('Meta Page is not connected.');
    const link = page.account_links.find((item) => !accountId || item.account_id === String(accountId));
    if (!link) throw new Error('Tài khoản này không được cấp quyền trên Meta Page.');
    return this.pageService.getDetails(page.page_id, this.tokenVault.open(link.page_token_encrypted));
  }

  async disconnect({ accountId, revokeRemote = true } = {}) {
    const state = await this.repository.getState();
    let remoteRevoked = false;
    let revokeError = null;
    const connection = state.accounts.find((account) => account.account_id === String(accountId));
    if (accountId && !connection) throw new Error('Không tìm thấy tài khoản Meta cần ngắt.');
    if (revokeRemote && connection?.connection_type !== 'page_token_test'
        && connection?.user_token_encrypted && this.tokenVault.configured) {
      try {
        await this.graphClient.request('me/permissions', {
          method: 'DELETE',
          token: this.tokenVault.open(connection.user_token_encrypted)
        });
        remoteRevoked = true;
      } catch (error) {
        revokeError = error.message;
      }
    }
    if (accountId) await this.repository.removeAccount(String(accountId));
    else await this.repository.disconnect();
    const remaining = await this.repository.getState();
    return { connected: remaining.accounts.length > 0, remote_revoked: remoteRevoked, revoke_error: revokeError };
  }
}
