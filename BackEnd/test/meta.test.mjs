import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConnectionRepository } from '../src/meta/ConnectionRepository.js';
import { TokenVault } from '../src/meta/TokenVault.js';
import { MetaCredentialVault } from '../src/meta/MetaCredentialVault.js';
import { MetaGraphClient, MetaGraphError } from '../src/meta/MetaGraphClient.js';
import { MetaOAuthService, REQUIRED_META_PERMISSIONS } from '../src/meta/MetaOAuthService.js';
import { FacebookPageService } from '../src/meta/FacebookPageService.js';
import { MetaConnectionService } from '../src/meta/MetaConnectionService.js';
import { FacebookInsightsService } from '../src/meta/FacebookInsightsService.js';
import { FacebookPublishingService } from '../src/meta/FacebookPublishingService.js';
import { LivePublishingService } from '../src/publishing/LivePublishingService.js';
import { SchedulerWorker } from '../src/scheduler/SchedulerWorker.js';
import { computeEffectiveContentHash } from '../src/services/v1SyncService.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function tempDir(prefix = 'aimo-meta-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });
}

test('TokenVault encrypts tokens and ConnectionRepository persists ciphertext only with Windows/Linux path APIs', async () => {
  const root = tempDir();
  try {
    const token = 'user-token-secret-123456';
    const key = Buffer.alloc(32, 11).toString('base64');
    const vault = new TokenVault({ key, useDpapi: false });
    assert.equal(vault.open(vault.seal(token)), token);
    assert.throws(() => new TokenVault({ key: Buffer.alloc(32, 12), useDpapi: false }).open(vault.seal(token)), /Unable to decrypt/);

    const repository = await new ConnectionRepository(root).init();
    await repository.saveConnection({ user_id: 'user-1', user_token_encrypted: vault.seal(token), status: 'connected' }, [{
      page_id: 'page-1', page_token_encrypted: vault.seal('page-token-secret-123456'), status: 'available'
    }]);
    const persisted = fs.readFileSync(path.join(root, 'meta-connections.json'), 'utf8');
    assert.equal(persisted.includes(token), false);
    assert.equal(persisted.includes('page-token-secret-123456'), false);
    const state = await repository.getState();
    assert.equal(state.schema_version, 2);
    assert.equal(vault.open(state.accounts[0].user_token_encrypted), token);
    assert.equal(vault.open(state.pages[0].account_links[0].page_token_encrypted), 'page-token-secret-123456');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Windows DPAPI vault envelopes App Secret and access tokens without storing plaintext', () => {
  const root = tempDir();
  try {
    const protectData = (data, entropy, scope) => {
      assert.equal(scope, 'CurrentUser');
      return Buffer.concat([Buffer.from('protected:'), Buffer.from(data), Buffer.from(':') , Buffer.from(entropy)]);
    };
    const unprotectData = (data, entropy, scope) => {
      assert.equal(scope, 'CurrentUser');
      const raw = Buffer.from(data).toString('utf8');
      const prefix = 'protected:';
      const suffix = ':' + Buffer.from(entropy).toString('utf8');
      assert.ok(raw.startsWith(prefix) && raw.endsWith(suffix));
      return Buffer.from(raw.slice(prefix.length, -suffix.length));
    };
    const dpapi = { protectData, unprotectData };
    const vault = new MetaCredentialVault({ filePath: path.join(root, 'app-secret.json'), dpapi });
    vault.write('fixture-secret-123456');
    assert.equal(vault.read(), 'fixture-secret-123456');
    assert.doesNotMatch(fs.readFileSync(vault.filePath, 'utf8'), /fixture-secret-123456/);

    const tokenVault = new TokenVault({ key: Buffer.alloc(32, 3), useDpapi: true, dpapi });
    const envelope = tokenVault.seal('fixture-token-123456');
    assert.equal(envelope.version, 2);
    assert.equal(tokenVault.open(envelope), 'fixture-token-123456');
    assert.doesNotMatch(JSON.stringify(envelope), /fixture-token-123456/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Windows token writes fail closed when CurrentUser DPAPI fails while legacy AES tokens remain readable', () => {
  const key = Buffer.alloc(32, 43).toString('base64');
  const legacyVault = new TokenVault({ key, useDpapi: false });
  const legacyEnvelope = legacyVault.seal('legacy-token-fixture-123456');
  assert.equal(legacyEnvelope.algorithm, 'A256GCM');

  const brokenDpapi = {
    protectData() { throw new Error('Encryption/Decryption failed. Error code: 2'); },
    unprotectData() { throw new Error('Encryption/Decryption failed. Error code: 2'); }
  };
  const windowsVault = new TokenVault({ key, useDpapi: true, dpapi: brokenDpapi });
  assert.equal(windowsVault.open(legacyEnvelope), 'legacy-token-fixture-123456');
  assert.throws(() => windowsVault.seal('new-token-fixture-123456'), /Error code: 2/);
});

test('ConnectionRepository migrates v1 with a sidecar backup and keeps multiple account grants on one deduplicated Page', async () => {
  const root = tempDir();
  try {
    const key = Buffer.alloc(32, 21).toString('base64');
    const vault = new TokenVault({ key, useDpapi: false });
    const file = path.join(root, 'meta-connections.json');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      schema_version: 1, revision: 4, pending_oauth: [],
      connection: {
        user_id: 'user-1', user_name: 'First', status: 'connected',
        user_token_encrypted: vault.seal('user-token-one-123456')
      },
      pages: [{ page_id: '1001', name: 'Shared page', page_token_encrypted: vault.seal('page-token-one-123456'), tasks: ['CREATE_CONTENT'], status: 'available', linked_profile_id: 'local-page' }]
    }, null, 2));
    const repository = await new ConnectionRepository(root).init();
    assert.equal(fs.existsSync(file + '.schema-1.bak'), true);
    let state = await repository.getState();
    assert.equal(state.schema_version, 2);
    assert.equal(state.accounts.length, 1);
    assert.equal(state.accounts[0].account_id, 'meta-user-1');
    assert.equal(state.pages.length, 1);
    assert.equal(state.pages[0].linked_profile_id, 'local-page');

    await repository.saveConnection({
      user_id: 'user-2', user_name: 'Second', status: 'connected',
      user_token_encrypted: vault.seal('user-token-two-123456')
    }, [{ page_id: '1001', name: 'Shared page', page_token_encrypted: vault.seal('page-token-two-123456'), tasks: ['CREATE_CONTENT'], status: 'available' }]);
    await repository.saveConnection({
      user_id: 'user-2', user_name: 'Second', status: 'connected',
      user_token_encrypted: vault.seal('user-token-two-123456')
    }, [
      { page_id: '1001', name: 'Shared page', page_token_encrypted: vault.seal('page-token-two-123456'), tasks: ['CREATE_CONTENT'], status: 'available' },
      { page_id: '1002', name: 'Second page', page_token_encrypted: vault.seal('page-token-three-123456'), tasks: ['CREATE_CONTENT'], status: 'available' }
    ]);
    state = await repository.getState();
    assert.equal(state.accounts.length, 2);
    assert.equal(state.pages.length, 2);
    assert.deepEqual(state.pages.find((page) => page.page_id === '1001').account_links.map((link) => link.account_id), ['meta-user-1', 'meta-user-2']);
    await repository.removeAccount('meta-user-1');
    state = await repository.getState();
    assert.deepEqual(state.accounts.map((account) => account.account_id), ['meta-user-2']);
    assert.deepEqual(state.pages.map((page) => page.page_id).sort(), ['1001', '1002']);
    assert.equal(state.pages.find((page) => page.page_id === '1001').linked_profile_id, 'local-page');
    assert.deepEqual(state.pages.find((page) => page.page_id === '1001').account_links.map((link) => link.account_id), ['meta-user-2']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ConnectionRepository supports one account with 20 Pages and ten accounts with 20 deduplicated Pages', async () => {
  const root = tempDir();
  try {
    const vault = new TokenVault({ key: Buffer.alloc(32, 22).toString('base64'), useDpapi: false });
    const single = await new ConnectionRepository(path.join(root, 'single')).init();
    await single.saveConnection({
      user_id: 'single-user', user_name: 'Single owner', status: 'connected',
      user_token_encrypted: vault.seal('single-user-token-123456')
    }, Array.from({ length: 20 }, (_, index) => ({
      page_id: `single-page-${index + 1}`, name: `Page ${index + 1}`,
      page_token_encrypted: vault.seal(`single-page-token-${index + 1}`),
      tasks: ['CREATE_CONTENT'], status: 'available'
    })));
    let singleState = await single.getState();
    assert.equal(singleState.accounts.length, 1);
    assert.equal(singleState.pages.length, 20);

    const multiple = await new ConnectionRepository(path.join(root, 'multiple')).init();
    for (let index = 0; index < 10; index++) {
      const pageIds = index === 0 ? ['shared-page', 'page-01']
        : index === 1 ? ['shared-page', 'page-02']
          : index === 9 ? ['page-17', 'page-18', 'page-19']
          : [`page-${String(index * 2 - 1).padStart(2, '0')}`, `page-${String(index * 2).padStart(2, '0')}`];
      await multiple.saveConnection({
        user_id: `user-${index + 1}`, user_name: `Account ${index + 1}`, status: 'connected',
        user_token_encrypted: vault.seal(`account-token-${index + 1}`)
      }, pageIds.map((page_id) => ({
        page_id, name: `Page ${page_id}`,
        page_token_encrypted: vault.seal(`page-token-${index + 1}-${page_id}`),
        tasks: ['CREATE_CONTENT'], status: 'available'
      })));
    }
    const multipleState = await multiple.getState();
    assert.equal(multipleState.accounts.length, 10);
    assert.equal(multipleState.pages.length, 20);
    assert.equal(multipleState.pages.find((page) => page.page_id === 'shared-page').account_links.length, 2);
    assert.equal(new Set(multipleState.pages.map((page) => page.page_id)).size, 20);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('MetaGraphClient uses Meta access_token request parameters, classifies errors, and marks ambiguous writes', async () => {
  const calls = [];
  const client = new MetaGraphClient({ fetchImpl: async (url, options) => {
    calls.push({ url: new URL(url), options });
    return jsonResponse({ data: [] });
  } });
  await client.request('me/accounts', { token: 'private-token', params: { fields: 'id,name' } });
  assert.equal(calls[0].url.searchParams.get('access_token'), 'private-token');
  assert.equal(calls[0].options.headers.Authorization, undefined);

  await client.request('123/feed', { method: 'POST', token: 'page-token', body: new URLSearchParams({ message: 'Hello' }) });
  assert.equal(calls[1].options.body.get('access_token'), 'page-token');
  assert.equal(calls[1].url.searchParams.has('access_token'), false);
  assert.throws(() => client.buildUrl('../me'), /Invalid Graph API path/);

  const rateClient = new MetaGraphClient({ fetchImpl: async () => jsonResponse({ error: { message: 'slow down', code: 4 } }, 400) });
  await assert.rejects(rateClient.request('me'), (error) => error instanceof MetaGraphError && error.is_rate_limited);
  const authClient = new MetaGraphClient({ fetchImpl: async () => jsonResponse({ error: { message: 'bad token', code: 190, error_subcode: 463 } }, 400) });
  await assert.rejects(authClient.request('me'), (error) => error.is_auth_error && error.meta_subcode === 463);
  const writeErrorClient = new MetaGraphClient({ fetchImpl: async () => jsonResponse({ error: { message: 'temporary failure', code: 2 } }, 503) });
  await assert.rejects(writeErrorClient.request('123/feed', { method: 'POST' }), (error) => error.unknown_outcome);
  const timeoutClient = new MetaGraphClient({ timeoutMs: 5, fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  }) });
  await assert.rejects(timeoutClient.request('123/feed', { method: 'POST' }), (error) => error.unknown_outcome && error.is_transient);
});

test('Meta OAuth checks HTTPS configuration, consumes one-time CSRF state, and saves encrypted user/Page tokens', async () => {
  const root = tempDir();
  try {
    const repository = await new ConnectionRepository(root).init();
    const tokenVault = new TokenVault({ key: Buffer.alloc(32, 4).toString('base64'), useDpapi: false });
    const calls = [];
    const graphClient = {
      loginBaseUrl: 'https://www.facebook.com',
      exchangeCode: async (params) => { calls.push(['code', params]); return { access_token: 'short-token-secret', expires_in: 3600 }; },
      exchangeForLongLivedToken: async (params) => { calls.push(['long', params]); return { access_token: 'user-token-secret-123456', expires_in: 5184000 }; },
      request: async (edge) => edge === 'me'
        ? { id: 'user-1', name: 'Marketing User' }
        : { data: REQUIRED_META_PERMISSIONS.map((permission) => ({ permission, status: 'granted' })) }
    };
    const pageService = {
      listManagedPages: async () => [{ page_id: 'page-1', name: 'Managed Page', tasks: ['CREATE_CONTENT'], page_access_token: 'page-token-secret-123456' }],
      hasCreateContentTask: (page) => page.tasks.includes('CREATE_CONTENT')
    };
    const service = new MetaOAuthService({
      graphClient,
      repository,
      pageService,
      tokenVault,
      config: { appId: 'test-app', appSecret: 'test-secret', redirectUri: 'https://example.test/api/meta/oauth/callback' }
    });
    assert.equal(service.configurationStatus().configured, true);
    const authorizationUrl = new URL(await service.createAuthorizationUrl());
    assert.equal(authorizationUrl.pathname, '/v27.0/dialog/oauth');
    assert.equal(authorizationUrl.searchParams.get('response_type'), 'code');
    assert.equal(authorizationUrl.searchParams.get('scope'), REQUIRED_META_PERMISSIONS.join(','));
    const state = authorizationUrl.searchParams.get('state');
    const result = await service.handleCallback({ code: 'one-use-code', state });
    assert.equal(result.status, 'connected');
    assert.equal(result.page_count, 1);
    const raw = fs.readFileSync(path.join(root, 'meta-connections.json'), 'utf8');
    assert.equal(raw.includes('user-token-secret-123456'), false);
    assert.equal(raw.includes('page-token-secret-123456'), false);
    await assert.rejects(service.handleCallback({ code: 'one-use-code', state }), /invalid, expired, or already used/);

    const insecure = new MetaOAuthService({ graphClient, repository, pageService, tokenVault, config: {
      appId: 'test-app', appSecret: 'test-secret', redirectUri: 'http://localhost/callback'
    } });
    assert.equal(insecure.configurationStatus().configured, false);
    const loopback = new MetaOAuthService({ graphClient, repository, pageService, tokenVault, config: {
      appId: 'test-app', appSecret: 'test-secret', redirectUri: 'https://localhost/api/meta/oauth/callback'
    } });
    assert.equal(loopback.configurationStatus().configured, false);
    const wrongPath = new MetaOAuthService({ graphClient, repository, pageService, tokenVault, config: {
      appId: 'test-app', appSecret: 'test-secret', redirectUri: 'https://example.test/other-callback'
    } });
    assert.equal(wrongPath.configurationStatus().configured, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('MetaConnectionService separates expired, revoked, and reauthentication token states', async () => {
  const root = tempDir();
  try {
    const repository = await new ConnectionRepository(root).init();
    const tokenVault = new TokenVault({ key: Buffer.alloc(32, 9).toString('base64'), useDpapi: false });
    const expected = new Map([[463, 'token_expired'], [458, 'token_revoked'], [460, 'reauth_required']]);
    for (const [subcode, status] of expected) {
      await repository.saveConnection({
        status: 'connected', user_id: 'user-1', user_name: 'Tester',
        user_token_encrypted: tokenVault.seal(`user-token-${subcode}-secret`),
        granted_permissions: REQUIRED_META_PERMISSIONS, missing_permissions: []
      }, []);
      const graphClient = { request: async () => { throw new MetaGraphError({ message: 'Access token invalid', metaCode: 190, metaSubcode: subcode }); } };
      const service = new MetaConnectionService({
        repository,
        tokenVault,
        graphClient,
        pageService: {},
        oauthService: { configurationStatus: () => ({ configured: true, graph_api_version: 'v27.0', required_permissions: REQUIRED_META_PERMISSIONS }) }
      });
      assert.equal((await service.verify()).status, status);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('FacebookPageService paginates permitted Pages and insights reject unsupported metrics or date ranges', async () => {
  const afterValues = [];
  const pageService = new FacebookPageService({ graphClient: { getManagedPages: async (_token, { after }) => {
    afterValues.push(after ?? null);
    return after
      ? { data: [{ id: 'p2', name: 'Page 2', access_token: 'page-token-2', tasks: ['MANAGE'] }] }
      : { data: [{ id: 'p1', name: 'Page 1', access_token: 'page-token-1', tasks: ['CREATE_CONTENT'] }], paging: { cursors: { after: 'cursor-2' }, next: 'next-url' } };
  } } });
  const pages = await pageService.listManagedPages('user-token');
  assert.deepEqual(afterValues, [null, 'cursor-2']);
  assert.deepEqual(pages.map((page) => page.page_id), ['p1', 'p2']);
  assert.equal(pageService.hasCreateContentTask(pages[1]), true);

  let request;
  const insights = new FacebookInsightsService({ graphClient: { request: async (...args) => { request = args; return { data: [] }; } } });
  await insights.readPageInsights('page-1', 'page-token');
  assert.equal(request[0], 'page-1/insights');
  await assert.rejects(insights.readPageInsights('page-1', 'page-token', { metrics: ['page_impressions'] }), /allowlist/);
  await assert.rejects(insights.readPageInsights('page-1', 'page-token', { since: '2026-12-20', until: '2026-12-19' }), /earlier/);
});

test('FacebookPublishingService submits text, one photo, and attached multi-photo without retrying', async () => {
  const root = tempDir();
  try {
    const pngPath = path.join(root, 'poster.png');
    fs.writeFileSync(pngPath, Buffer.from('png-fixture'));
    const calls = [];
    const graphClient = {
      request: async (edge, options) => {
        calls.push({ edge, options });
        if (edge.endsWith('/photos')) return { id: `photo-${calls.length}`, post_id: 'post-photo' };
        return { id: 'post-text' };
      },
      getPost: async (postId) => ({ id: postId, permalink_url: `https://facebook.example/${postId}`, created_time: '2026-12-23T10:00:00+07:00', is_published: true })
    };
    const service = new FacebookPublishingService({ graphClient });
    assert.equal((await service.publishText({ pageId: 'page-1', pageToken: 'page-token', message: 'Hello' })).facebook_post_id, 'post-text');
    await service.publishText({ pageId: 'page-1', pageToken: 'page-token', message: 'Link', link: 'https://example.test/article' });
    assert.equal(calls[1].options.body.get('link'), 'https://example.test/article');
    assert.equal((await service.publishPhoto({ pageId: 'page-1', pageToken: 'page-token', message: 'Image', mediaPath: pngPath })).facebook_post_id, 'post-photo');
    const multi = await service.publishMultiPhoto({ pageId: 'page-1', pageToken: 'page-token', message: 'Album', mediaPaths: [pngPath, pngPath] });
    assert.equal(multi.facebook_post_id, 'post-text');
    assert.deepEqual(multi.attached_photo_ids, ['photo-4', 'photo-5']);
    assert.equal(calls.length, 6);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Live publisher fails closed by default and never repeats an unknown outcome', async () => {
  let calls = 0;
  const root = tempDir();
  try {
    const service = new LivePublishingService({
      repository: { getState: async () => ({ posts: [{ uid: 'post-1', v2_status: 'approved', publication: { status: 'unknown_outcome' } }], runs: [], media: [] }) },
      workspaceRoot: root,
      dataDir: path.join(root, 'data'),
      connectionService: { getStatus: async () => ({ status: 'connected' }), getLinkedPageToken: async () => { calls += 1; return null; } },
      pageService: { hasCreateContentTask: () => true },
      facebookPublishingService: { publishText: async () => { calls += 1; } },
      enabled: false
    });
    const status = await service.getEligibility('post-1');
    assert.equal(status.eligible, false);
    assert.match(status.reasons.join(' '), /PUBLISHING_ENABLED/);
    await assert.rejects(service.publishNow('post-1', { confirmed: true }));
    assert.equal(calls, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Live publisher claims an approved snapshot once and persists published or unknown outcome without blind retry', async () => {
  const root = tempDir();
  try {
    fs.mkdirSync(path.join(root, 'knowledge', 'fanpages'), { recursive: true });
    fs.mkdirSync(path.join(root, 'output', 'run-test'), { recursive: true });
    fs.copyFileSync(path.join(PROJECT_ROOT, 'knowledge', 'topics.json'), path.join(root, 'knowledge', 'topics.json'));
    fs.copyFileSync(path.join(PROJECT_ROOT, 'knowledge', 'content-categories.json'), path.join(root, 'knowledge', 'content-categories.json'));
    const fanpage = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'knowledge', 'fanpages', 'fpt-football.json'), 'utf8'));
    fanpage.status = 'active';
    fs.writeFileSync(path.join(root, 'knowledge', 'fanpages', 'fpt-football.json'), JSON.stringify(fanpage, null, 2));
    const caption = 'Cùng chia sẻ điều bạn yêu nhất ở bóng đá: tinh thần đồng đội, những pha phối hợp đẹp hay cảm xúc khi cổ vũ cùng bạn bè?\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999';
    const post = {
      uid: 'run-test::post-test', post_id: 'post-test', run_id: 'run-test', task_id: null,
      page_id: 'fpt-football', page_name: fanpage.name, topic: 'football', topic_label: 'Bóng đá',
      content_type: 'evergreen', v1_status: 'ready_for_review', v2_status: 'approved', blocked_reason: null,
      original_proposed_at: '2026-12-30T09:00:00+07:00', scheduled_at: null,
      original_caption: caption, edited_caption: null, source_ids: [], sources: [],
      v1_visual: { kind: 'brief', description: 'Minh họa cộng đồng bóng đá bằng hình khối, không logo.', asset_path: null },
      override_asset_id: null, override_asset_path: null, v1_video_script_path: null,
      approved_at: new Date().toISOString(), requires_rereview: false, version: 1,
      review_checklist: { category: 'evergreen', conflict_detected: false, verified_content_matches_source: true, notes: 'Passed', items: { brand_tone: 'pass', formatting_and_footer: 'pass', asset_rights: 'pass' } },
      history: []
    };
    fs.writeFileSync(path.join(root, 'output', 'run-test', 'posts.json'), JSON.stringify([{
      id: post.post_id, page_id: post.page_id, topic: post.topic, content_type: post.content_type,
      proposed_at: post.original_proposed_at, caption, source_ids: [], status: 'ready_for_review', blocked_reason: null,
      visual: post.v1_visual, video_script_path: null
    }], null, 2));
    fs.writeFileSync(path.join(root, 'output', 'run-test', 'sources.json'), '[]');
    const dataDir = path.join(root, 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const state = {
      posts: [post], runs: [{ run_id: 'run-test', sources: [] }], media: []
    };
    post.approved_hash = computeEffectiveContentHash(post, { workspaceRoot: root, dataDir, mediaList: [] });
    let writeCount = 0;
    const repository = {
      getState: async () => structuredClone(state),
      getMedia: async () => [],
      updateState: async (mutator) => { const draft = structuredClone(state); const result = await mutator(draft); Object.assign(state, draft); return result; }
    };
    const connectionService = {
      getStatus: async () => ({ status: 'connected' }),
      getLinkedPageToken: async () => ({ pageId: 'meta-page-1', token: 'never-log-this-token', page: { status: 'available', tasks: ['CREATE_CONTENT'] } })
    };
    const common = { repository, workspaceRoot: root, dataDir, connectionService, pageService: { hasCreateContentTask: () => true } };
    const publisher = new LivePublishingService({
      ...common,
      facebookPublishingService: { publishText: async ({ message, pageToken }) => { assert.equal(message, caption); assert.equal(pageToken, 'never-log-this-token'); writeCount += 1; return { facebook_post_id: 'meta-post-1', permalink_url: 'https://facebook.example/post-1' }; } },
      enabled: true
    });
    const published = await publisher.publishNow(post.uid, { confirmed: true });
    assert.equal(published.publication.status, 'published');
    assert.equal(published.publication.facebook_post_id, 'meta-post-1');
    await assert.rejects(publisher.publishNow(post.uid, { confirmed: true }), /Bài đã được đăng/);
    assert.equal(writeCount, 1);

    state.posts[0] = { ...post, publication: undefined };
    const unknownPublisher = new LivePublishingService({
      ...common,
      facebookPublishingService: { publishText: async () => { writeCount += 1; throw new MetaGraphError({ message: 'connection lost', unknownOutcome: true }); } },
      enabled: true
    });
    const unknown = await unknownPublisher.publishNow(post.uid, { confirmed: true });
    assert.equal(unknown.publication.status, 'unknown_outcome');
    await assert.rejects(unknownPublisher.publishNow(post.uid, { confirmed: true }), /chưa xác định/);
    assert.equal(writeCount, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Scheduler startup marks missed posts overdue and interrupted publish attempts unknown without retry', async () => {
  const state = { posts: [
    { uid: 'missed', v2_status: 'approved', scheduled_at: '2026-12-22T10:00:00+07:00', publication: { status: 'scheduled' }, history: [] },
    { uid: 'interrupted', v2_status: 'approved', scheduled_at: '2026-12-23T10:00:00+07:00', publication: { status: 'publishing', claim_id: 'claim-1' }, history: [] }
  ] };
  const repository = {
    getState: async () => structuredClone(state),
    updateState: async (mutator) => mutator(state)
  };
  let publishCalls = 0;
  const worker = new SchedulerWorker({
    repository,
    publishingService: { enabled: true, publishScheduled: async () => { publishCalls += 1; } },
    enabled: true,
    intervalMs: 5000
  });
  worker.startedAt = new Date('2026-12-23T04:00:00.000Z');
  const count = await worker.markStartupOverdue(worker.startedAt);
  assert.equal(count, 2);
  assert.equal(state.posts[0].publication.status, 'overdue');
  assert.equal(state.posts[1].publication.status, 'unknown_outcome');
  await worker.stop();
  assert.equal(publishCalls, 0);
});

test('Scheduler worker sends a newly due approved post through the live publisher exactly once', async () => {
  const startedAt = new Date('2026-12-23T04:00:00.000Z');
  const state = { posts: [{ uid: 'due-post', v2_status: 'approved', scheduled_at: '2026-12-23T11:00:05+07:00', publication: { status: 'scheduled' } }] };
  const repository = { getState: async () => structuredClone(state), updateState: async (mutator) => mutator(state) };
  let publishCalls = 0;
  const worker = new SchedulerWorker({
    repository,
    publishingService: { enabled: true, publishScheduled: async (uid) => { assert.equal(uid, 'due-post'); publishCalls += 1; return { publication: { status: 'published' } }; } },
    enabled: true,
    intervalMs: 5000
  });
  worker.startedAt = startedAt;
  worker.stopped = false;
  await worker.tick(new Date(startedAt.getTime() + 6000));
  await worker.stop();
  assert.equal(publishCalls, 1);
});

test('Scheduler retries one explicitly safe Meta rate-limit failure and ignores unknown outcomes', async () => {
  const startedAt = new Date('2026-12-23T04:00:00.000Z');
  const state = { posts: [
    { uid: 'rate-limited', v2_status: 'approved', scheduled_at: '2026-12-23T11:00:05+07:00', publication: { status: 'failed', error_code: 'META_RATE_LIMITED', retryable: true, attempts: 1, next_retry_at: '2026-12-23T04:00:02.000Z' } },
    { uid: 'unknown', v2_status: 'approved', scheduled_at: '2026-12-23T11:00:05+07:00', publication: { status: 'unknown_outcome', attempts: 1 } }
  ] };
  const repository = { getState: async () => structuredClone(state), updateState: async (mutator) => mutator(state) };
  const attempted = [];
  const worker = new SchedulerWorker({
    repository,
    publishingService: { enabled: true, publishScheduled: async (uid) => { attempted.push(uid); return { publication: { status: 'published' } }; } },
    enabled: true,
    intervalMs: 5000
  });
  worker.startedAt = startedAt;
  worker.stopped = false;
  await worker.tick(new Date(startedAt.getTime() + 6000));
  await worker.stop();
  assert.deepEqual(attempted, ['rate-limited']);
});
