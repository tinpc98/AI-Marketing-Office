import { IMPORT_PERMISSIONS, readMetaAuthorization } from './MetaOAuthService.js';
import { MetaGraphError } from './MetaGraphClient.js';

function publicPage(page) {
  return {
    page_id: page.page_id,
    name: page.name,
    facebook_url: page.facebook_url ?? null,
    facebook_avatar_url: page.facebook_avatar_url ?? null,
    category: page.category ?? null,
    tasks: page.tasks ?? [],
    status: page.status ?? 'available',
    linked_profile_id: page.linked_profile_id ?? null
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
    const connection = state.connection;
    const status = !config.configured
      ? 'not_configured'
      : !connection
        ? 'not_connected'
        : connection.user_token_expires_at && Date.parse(connection.user_token_expires_at) <= Date.now()
          ? 'token_expired' : connection.status ?? 'connected';
    const canImport = ['connected', 'missing_permissions'].includes(status)
      && IMPORT_PERMISSIONS.every(permission => connection?.granted_permissions?.includes(permission));
    return {
      status,
      configured: config.configured,
      configuration: config,
      user: connection ? { id: connection.user_id, name: connection.user_name } : null,
      granted_permissions: connection?.granted_permissions ?? [],
      missing_permissions: connection?.missing_permissions ?? [],
      connected_at: connection?.connected_at ?? null,
      last_verified_at: connection?.last_verified_at ?? null,
      can_import: canImport,
      pages: canImport ? state.pages.map(publicPage) : []
    };
  }

  async verify({ checkLinked = true } = {}) {
    const state = await this.repository.getState();
    if (!state.connection || !this.oauthService.configurationStatus().configured) return this.getStatus();
    let latest;
    try {
      const userToken = this.tokenVault.open(state.connection.user_token_encrypted);
      latest = await readMetaAuthorization(this, userToken, state.connection.user_id);
      if (checkLinked && latest.connection.status === 'connected') {
        const linked = new Set(state.pages.filter(p => p.linked_profile_id).map(p => p.page_id));
        for (const page of latest.pages.filter(p => linked.has(p.page_id))) {
          await this.pageService.getDetails(page.page_id, this.tokenVault.open(page.page_token_encrypted));
        }
      }
    } catch (error) {
      await this.repository.updateState(draft => {
        if (draft.revision !== state.revision || !draft.connection) throw new Error('Phiên Meta đã thay đổi.');
        draft.connection.status = authFailureStatus(error) ?? 'connection_error';
        draft.connection.last_verified_at = new Date().toISOString();
      });
      return this.getStatus();
    }
    await this.repository.saveConnection({ ...state.connection, ...latest.connection }, latest.pages, state.revision);
    return this.getStatus();
  }

  async linkPage(profileId, pageId) {
    if (!String(profileId ?? '').trim() || !String(pageId ?? '').trim()) throw new Error('Local fanpage and Meta Page IDs are required.');
    await this.repository.setLinkedProfile(String(pageId), String(profileId));
    return this.getStatus();
  }

  async getLinkedPageToken(profileId) {
    const state = await this.repository.getState();
    const page = state.pages.find((item) => item.linked_profile_id === profileId);
    if (!page) return null;
    return { pageId: page.page_id, token: this.tokenVault.open(page.page_token_encrypted), page: publicPage(page) };
  }

  async getPageDetails(pageId) {
    const state = await this.repository.getState();
    const page = state.pages.find((item) => item.page_id === String(pageId));
    if (!page) throw new Error('Meta Page is not connected.');
    return this.pageService.getDetails(page.page_id, this.tokenVault.open(page.page_token_encrypted));
  }

  async disconnect({ revokeRemote = true } = {}) {
    const state = await this.repository.getState();
    let remoteRevoked = false;
    let revokeError = null;
    if (revokeRemote && state.connection?.user_token_encrypted && this.tokenVault.configured) {
      try {
        await this.graphClient.request('me/permissions', {
          method: 'DELETE',
          token: this.tokenVault.open(state.connection.user_token_encrypted)
        });
        remoteRevoked = true;
      } catch (error) {
        revokeError = error.message;
      }
    }
    await this.repository.disconnect();
    return { connected: false, remote_revoked: remoteRevoked, revoke_error: revokeError };
  }
}
