export class MockGraphClient {
  constructor({ scenario = 'success' } = {}) {
    this.scenario = scenario;
    this.posts = new Map();
    this.calls = 0;
  }

  async connect() {
    if (this.scenario === 'connect_failure') throw Object.assign(new Error('Mock connection failed'), { code: 'MOCK_CONNECTION_FAILED' });
    if (this.scenario === 'missing_permission') throw Object.assign(new Error('Missing pages_manage_posts'), { code: 'MOCK_PERMISSION_MISSING' });
    if (this.scenario === 'token_expired') throw Object.assign(new Error('Mock token expired'), { code: 'MOCK_TOKEN_EXPIRED' });
    return { mode: 'mock', connected: true, page_id: 'mock-page-01', permissions: ['pages_manage_posts', 'pages_read_engagement', 'pages_show_list'] };
  }

  async publish({ page_id, message, image_path = null, idempotency_key }) {
    this.calls += 1;
    if (!page_id || (!message && !image_path)) throw Object.assign(new Error('Missing required mock post fields'), { code: 'MOCK_INVALID_REQUEST' });
    if (!idempotency_key) throw Object.assign(new Error('Missing idempotency key'), { code: 'MOCK_IDEMPOTENCY_REQUIRED' });
    if (this.posts.has(idempotency_key)) return { ...this.posts.get(idempotency_key), duplicate: true };
    if (this.scenario === 'api_error') throw Object.assign(new Error('Mock Graph API failure'), { code: 'MOCK_API_ERROR' });
    if (this.scenario === 'rate_limit') throw Object.assign(new Error('Mock rate limit'), { code: 'MOCK_RATE_LIMITED', retryable: true });

    const result = {
      mode: 'mock',
      id: `mock-post-${this.posts.size + 1}`,
      page_id,
      content_type: image_path ? 'photo' : 'text',
      message,
      image_path,
      published_at: '2026-12-22T10:00:00+07:00'
    };
    this.posts.set(idempotency_key, result);
    if (this.scenario === 'timeout_ambiguous') throw Object.assign(new Error('Mock timeout after request acceptance'), { code: 'MOCK_OUTCOME_UNKNOWN' });
    return result;
  }

  async lookup(idempotency_key) {
    return this.posts.get(idempotency_key) ?? null;
  }
}
