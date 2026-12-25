import crypto from 'node:crypto';
import { isIP } from 'node:net';

export const IMPORT_PERMISSIONS = ['pages_show_list', 'pages_read_engagement'];

export const REQUIRED_META_PERMISSIONS = [
  ...IMPORT_PERMISSIONS,
  'pages_manage_posts'
];
export function isValidMetaRedirectUri(value) {
  try {
    const uri = new URL(String(value ?? '').trim());
    const hostname = uri.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
    return uri.protocol === 'https:' && !uri.username && !uri.password && !uri.hash
      && uri.pathname === '/api/meta/oauth/callback'
      && hostname !== 'localhost' && !hostname.endsWith('.localhost') && isIP(hostname) === 0;
  } catch {
    return false;
  }
}

function expiryFromResponse(response, fallbackMs = 60 * 60 * 1000) {
  const seconds = Number(response?.expires_in);
  return new Date(Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : fallbackMs)).toISOString();
}

export class MetaOAuthService {
  constructor({ graphClient, repository, pageService, tokenVault, config = {} } = {}) {
    this.graphClient = graphClient;
    this.repository = repository;
    this.pageService = pageService;
    this.tokenVault = tokenVault;
    this.config = {
      appId: config.appId ?? process.env.META_APP_ID ?? '',
      appSecret: config.appSecret ?? process.env.META_APP_SECRET ?? '',
      redirectUri: config.redirectUri ?? process.env.META_REDIRECT_URI ?? '',
      graphVersion: config.graphVersion ?? process.env.META_GRAPH_API_VERSION ?? 'v27.0',
      scopes: config.scopes ?? REQUIRED_META_PERMISSIONS
    };
  }

  setConfiguration({ appId, appSecret, redirectUri, graphVersion } = {}) {
    const next = {
      appId: String(appId ?? '').trim(),
      appSecret: String(appSecret ?? ''),
      redirectUri: String(redirectUri ?? '').trim(),
      graphVersion: graphVersion ?? this.config.graphVersion,
      scopes: this.config.scopes
    };
    this.config = next;
    return this.configurationStatus();
  }

  configurationStatus() {
    const redirectValid = isValidMetaRedirectUri(this.config.redirectUri);
    const appIdConfigured = Boolean(String(this.config.appId).trim());
    const appSecretConfigured = Boolean(String(this.config.appSecret).trim());
    const encryptionConfigured = this.tokenVault?.configured === true;
    const configured = appIdConfigured && appSecretConfigured && redirectValid && encryptionConfigured;
    return {
      configured,
      app_id_configured: appIdConfigured,
      app_secret_configured: appSecretConfigured,
      redirect_uri_configured: redirectValid,
      token_encryption_configured: encryptionConfigured,
      graph_api_version: this.config.graphVersion,
      import_permissions: [...IMPORT_PERMISSIONS],
      required_permissions: [...REQUIRED_META_PERMISSIONS],
      status: configured ? 'configured' : 'not_configured',
      reason: configured ? null : 'Cần Meta App ID, App Secret, HTTPS Redirect URI hợp lệ và khóa mã hóa token 32-byte.'
    };
  }

  async createAuthorizationUrl(forFanpages = false) {
    if (!this.configurationStatus().configured) throw new Error('Meta OAuth chưa được cấu hình an toàn.');
    const state = (forFanpages ? 'pages.' : '') + crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const stateHash = crypto.createHash('sha256').update(state).digest('hex');
    await this.repository.savePendingOAuth(stateHash, expiresAt);
    const url = new URL(`${this.graphClient.loginBaseUrl}/${this.config.graphVersion}/dialog/oauth`);
    url.searchParams.set('client_id', this.config.appId);
    url.searchParams.set('redirect_uri', this.config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('state', state);
    url.searchParams.set('scope', this.config.scopes.join(','));
    if (forFanpages) url.searchParams.set('auth_type', 'rerequest');
    return url.toString();
  }

  async handleCallback({ code, state, error } = {}) {
    if (!state || typeof state !== 'string' || state.length > 256) throw new Error('OAuth state is missing or invalid.');
    const stateHash = crypto.createHash('sha256').update(state).digest('hex');
    if (!(await this.repository.consumePendingOAuth(stateHash))) throw new Error('OAuth state is invalid, expired, or already used.');
    if (error) throw new Error(`Meta authorization was not completed (${String(error).slice(0, 80)}).`);
    if (typeof code !== 'string' || code.length < 1 || code.length > 4096) throw new Error('Meta authorization code is missing or invalid.');
    if (!this.configurationStatus().configured) throw new Error('Meta OAuth configuration changed during authorization.');

    const shortToken = await this.graphClient.exchangeCode({
      appId: this.config.appId,
      appSecret: this.config.appSecret,
      code,
      redirectUri: this.config.redirectUri
    });
    if (typeof shortToken.access_token !== 'string') throw new Error('Meta did not return an access token.');
    const tokenResponse = await this.graphClient.exchangeForLongLivedToken({
      appId: this.config.appId,
      appSecret: this.config.appSecret,
      shortLivedToken: shortToken.access_token
    });
    const userToken = tokenResponse.access_token;
    if (typeof userToken !== 'string') throw new Error('Meta did not return a long-lived access token.');

    const { connection, pages } = await readMetaAuthorization(this, userToken);
    await this.repository.saveConnection({
      ...connection,
      user_token_encrypted: this.tokenVault.seal(userToken),
      user_token_expires_at: expiryFromResponse(tokenResponse),
      connected_at: new Date().toISOString()
    }, pages);
    return { status: connection.status, missing_permissions: connection.missing_permissions, page_count: pages.length };
  }
}

export async function readMetaAuthorization({ graphClient, pageService, tokenVault }, userToken, expectedUser) {
  const profile = await graphClient.request('me', { token: userToken, params: { fields: 'id,name' } });
  if (!profile.id || (expectedUser && String(profile.id) !== String(expectedUser))) {
    throw new Error('Tài khoản Meta đã thay đổi. Hãy kết nối lại.');
  }
  const permissionResponse = await graphClient.request('me/permissions', { token: userToken });
  const granted = (permissionResponse.data ?? []).filter(p => p.status === 'granted').map(p => String(p.permission));
  const missing = REQUIRED_META_PERMISSIONS.filter(permission => !granted.includes(permission));
  const canList = IMPORT_PERMISSIONS.every(permission => granted.includes(permission));
  const pages = canList ? await pageService.listManagedPages(userToken) : [];
  return {
    connection: {
      status: missing.length ? 'missing_permissions' : 'connected',
      user_id: String(profile.id), user_name: String(profile.name ?? ''),
      granted_permissions: granted, missing_permissions: missing,
      last_verified_at: new Date().toISOString()
    },
    pages: pages.map(({ page_access_token, ...page }) => ({
      ...page, page_token_encrypted: tokenVault.seal(page_access_token),
      status: pageService.hasCreateContentTask(page) ? 'available' : 'missing_page_task'
    }))
  };
}
