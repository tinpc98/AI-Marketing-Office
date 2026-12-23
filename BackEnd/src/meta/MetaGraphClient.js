const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80001]);
const PERMISSION_CODES = new Set([10, 200]);

function cleanMessage(message) {
  return String(message ?? 'Meta Graph API request failed.')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/(access_token|client_secret|code)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 500);
}

export class MetaGraphError extends Error {
  constructor({ message, httpStatus = 0, metaCode = null, metaSubcode = null, transient = false, unknownOutcome = false } = {}) {
    super(cleanMessage(message));
    this.name = 'MetaGraphError';
    this.http_status = httpStatus;
    this.meta_code = metaCode;
    this.meta_subcode = metaSubcode;
    this.is_rate_limited = httpStatus === 429 || RATE_LIMIT_CODES.has(Number(metaCode));
    this.is_auth_error = Number(metaCode) === 190;
    this.is_permission_error = PERMISSION_CODES.has(Number(metaCode));
    this.is_transient = Boolean(transient);
    this.unknown_outcome = Boolean(unknownOutcome);
    this.code = this.unknown_outcome
      ? 'META_UNKNOWN_OUTCOME'
      : this.is_rate_limited
        ? 'META_RATE_LIMITED'
        : this.is_auth_error
          ? 'META_AUTH_ERROR'
          : this.is_permission_error
            ? 'META_PERMISSION_ERROR'
            : 'META_GRAPH_ERROR';
  }
}

export class MetaGraphClient {
  constructor({
    version = 'v27.0',
    fetchImpl = globalThis.fetch,
    timeoutMs = 15000,
    graphBaseUrl = 'https://graph.facebook.com',
    loginBaseUrl = 'https://www.facebook.com'
  } = {}) {
    if (!/^v\d+\.\d+$/.test(version)) throw new Error('Graph API version must use a format such as v27.0.');
    if (typeof fetchImpl !== 'function') throw new Error('A Fetch API implementation is required.');
    this.version = version;
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.graphBaseUrl = graphBaseUrl.replace(/\/$/, '');
    this.loginBaseUrl = loginBaseUrl.replace(/\/$/, '');
  }

  buildUrl(pathname, params = {}) {
    const path = String(pathname).replace(/^\/+/, '');
    if (!path || path.split('/').some((part) => part === '..')) throw new Error('Invalid Graph API path.');
    const url = new URL(`${this.graphBaseUrl}/${this.version}/${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    return url;
  }

  async request(pathname, { method = 'GET', token, params = {}, body, formData, timeoutMs = this.timeoutMs } = {}) {
    const url = this.buildUrl(pathname, params);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = { Accept: 'application/json' };
    let requestBody = body;
    if (formData) {
      requestBody = formData;
      if (token) requestBody.set('access_token', token);
    }
    else if (body && !(body instanceof URLSearchParams) && typeof body !== 'string' && !Buffer.isBuffer(body)) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      requestBody = new URLSearchParams(Object.entries(body).map(([key, value]) => [key, String(value)]));
    }
    if (token && method === 'GET') url.searchParams.set('access_token', token);
    else if (token && requestBody instanceof URLSearchParams) requestBody.set('access_token', token);
    else if (token && method !== 'GET' && !formData && (!requestBody || typeof requestBody === 'string')) {
      requestBody = new URLSearchParams(requestBody ? new URLSearchParams(requestBody) : undefined);
      requestBody.set('access_token', token);
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    try {
      const response = await this.fetchImpl(url, { method, headers, body: method === 'GET' ? undefined : requestBody, signal: controller.signal });
      const raw = await response.text();
      let payload;
      try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { error: { message: 'Meta returned a non-JSON response.' } }; }
      if (!response.ok || payload?.error) {
        const error = payload?.error ?? {};
        throw new MetaGraphError({
          message: error.message ?? `Meta Graph API returned HTTP ${response.status}.`,
          httpStatus: response.status,
          metaCode: error.code,
          metaSubcode: error.error_subcode,
          transient: error.is_transient,
          unknownOutcome: method !== 'GET' && response.status >= 500
        });
      }
      return payload;
    } catch (error) {
      if (error instanceof MetaGraphError) throw error;
      const timedOut = controller.signal.aborted || error?.name === 'AbortError';
      throw new MetaGraphError({
        message: timedOut ? 'Meta Graph API request timed out.' : 'Meta Graph API request failed before a response was received.',
        unknownOutcome: method !== 'GET',
        transient: timedOut
      });
    } finally {
      clearTimeout(timer);
    }
  }

  exchangeCode({ appId, appSecret, code, redirectUri }) {
    return this.request('oauth/access_token', {
      params: { client_id: appId, client_secret: appSecret, code, redirect_uri: redirectUri }
    });
  }

  exchangeForLongLivedToken({ appId, appSecret, shortLivedToken }) {
    return this.request('oauth/access_token', {
      params: {
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortLivedToken
      }
    });
  }

  async getManagedPages(userToken, { after } = {}) {
    const fields = 'id,name,category,access_token,tasks';
    const list = selection => this.request('me/accounts', { token: userToken, params: { fields: selection, limit: 100, after } });
    try {
      return await list(fields + ',link,picture');
    } catch (error) {
      // Some grants allow listing pages but not reading all optional fields.
      if (!error.is_permission_error && Number(error.meta_code) !== 100) throw error;
      return list(fields);
    }
  }

  getPage(pageId, pageToken) {
    return this.request(encodeURIComponent(pageId), { token: pageToken, params: { fields: 'id,name,username,link,picture,tasks,category' } });
  }

  getPost(postId, pageToken) {
    return this.request(encodeURIComponent(postId), { token: pageToken, params: { fields: 'id,message,created_time,permalink_url,is_published' } });
  }
}
