import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { MetaGraphClient, MetaGraphError } from '../src/meta/MetaGraphClient.js';
import { TokenVault } from '../src/meta/TokenVault.js';
import { IMPORT_PERMISSIONS, REQUIRED_META_PERMISSIONS } from '../src/meta/MetaOAuthService.js';
import { facebookAvatar, normalizeFacebookUrl, suggestFanpageId } from '../../shared/facebook.js';

async function fixture(t, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-pages-'));
  const dir = path.join(root, 'knowledge/fanpages');
  fs.mkdirSync(dir, { recursive: true });
  for (const item of ['templates', 'topics.json']) {
    fs.cpSync(path.resolve(import.meta.dirname, '../../knowledge', item), path.join(root, 'knowledge', item), { recursive: true });
  }
  const { app, connectionService } = await createApp({
    workspaceRoot: root, publishingEnabled: false, schedulerEnabled: false,
    metaConfig: { appId: '', appSecret: '', redirectUri: '' }, ...opts
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const request = async (route, body, expected = 200, method = body ? 'POST' : 'GET') => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + route, {
      method, redirect: 'manual', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const text = await response.text();
    assert.equal(response.status, expected, route + ' ' + text.slice(0, 150));
    assert.doesNotMatch(text, /fixture-(?:secret|token)/);
    return response.status === 303 ? response.headers.get('location') : JSON.parse(text);
  };
  return { dir, request, connectionService };
}

test('Vietnamese slug and Facebook identity normalization, no third-party URLs or token in avatar', () => {
  assert.equal(suggestFanpageId('  Đà Nẵng & Huế '), 'da-nang-hue');
  assert.equal(suggestFanpageId('Đi', new Set(['di','di-2'])), 'di-3');
  assert.equal(suggestFanpageId('A'.repeat(300), new Set(['a'.repeat(49)])).length, 49);
  assert.equal(normalizeFacebookUrl('http://m.facebook.com/Thu.Nghiem/?ref=foo'), 'https://www.facebook.com/thu.nghiem');
  for (const link of ['facebook.com/1234', 'facebook.com/profile.php?ref=abc&id=1234#top', 'https://www.facebook.com/people/Name/1234/']) {
    assert.equal(normalizeFacebookUrl(link), 'https://www.facebook.com/profile.php?id=1234');
  }
  for (const link of ['javascript:alert(1)', 'https://facebook.com.evil.test/foo', 'facebook.com/profile.php', 'facebook.com/profile.php?id=xyz', 'facebook.com/profile.php?id=1&id=2', 'facebook.com/foo/posts/123']) {
    assert.equal(normalizeFacebookUrl(link), null);
  }
  assert.equal(facebookAvatar('https://scontent.fbcdn.net/picture?access_token=abc'), null);
  assert.equal(facebookAvatar('https://example.test/picture'), null);
});

test('Name-only creation, missing optional fields, legacy profile edits and validation', async t => {
  const { dir, request } = await fixture(t);
  const old = { id: 'cu', name: 'Cũ', topics: ['technology'], footer: { scope: 'all', text: 'Giữ nguyên' },
    offers: { items: [{ name: 'test', custom: 5 }] }, cta_rules: { verified_contacts: [{ type: 'email', value: 'test@example.test' }] } };
  const file = path.join(dir, 'cu.json');
  fs.writeFileSync(file, JSON.stringify(old));
  assert.equal((await request('fanpages')).fanpages[0].topics[0].code, 'technology');
  assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(old));
  const updated = (await request('fanpages/cu', { name: 'Đổi tên', cta_rules: { guidelines: 'Không đoán' } }, 200, 'PUT')).fanpage;
  assert.deepEqual(updated.footer.scope, 'all');
  assert.equal(updated.footer.text, old.footer.text);
  assert.deepEqual(updated.cta_rules.verified_contacts, old.cta_rules.verified_contacts);
  assert.deepEqual(updated.offers.items, old.offers.items);
  const page = (await request('fanpages', { name: 'Đà Nẵng' }, 201)).fanpage;
  assert.equal(page.id, 'da-nang');
  assert.deepEqual(page.topics, []);
  assert.deepEqual(page.footer.scope, []);
  const other = await request('fanpages', { name: page.name, topics: null, footer: { scope: null }, formatting_rules: { max_hashtags: null } }, 201);
  assert.equal(other.fanpage.id, 'da-nang-2');
  for (const input of [{ name: ' ' }, { name: 'a', id: '../bad' }, { name: 'a', facebook_url: 'notfacebook.com/user' }, { name: 'a', topics: ['nope'] }]) {
    await request('fanpages', input, 400);
  }
  const meta = await request('meta/status');
  assert.equal(meta.status, 'not_configured');
  assert.equal(meta.can_import, false);
  assert.deepEqual(meta.pages, []);
  await request('meta/oauth/start?for=fanpages', undefined, 400);
  await request('meta/pages/import', { confirmed: true, page_ids: ['123'] }, 409);
});

test('Page ID deduplication for URL, manual editing, legacy CSV/JSON, cloning and exports', async t => {
  const { request } = await fixture(t);
  const { fanpage } = await request('fanpages', { name: 'Một', facebook_url: 'm.facebook.com/profile.php?id=123&ref=foo' }, 201);
  assert.equal(fanpage.facebook_page_id, '123');
  await request('fanpages', { name: 'Hai', facebook_url: 'facebook.com/123/' }, 409);
  const { fanpage: clone } = await request('fanpages/mot/clone', { id: 'hai' }, 201);
  assert.equal(clone.facebook_page_id, null);
  assert.equal(clone.facebook_url, null);
  await request('fanpages/hai', { facebook_page_id: '123' }, 409, 'PUT');
  assert.equal((await request('fanpages/import', { items: [{ name: 'Ba', meta_page_id: '123' }] })).rejected_count, 1);
  const csv = await request('fanpages/import', { format: 'csv', content: 'name,facebook_page_id\nBa,456\nBốn,456\nNăm,123' });
  assert.equal(csv.imported_count, 1);
  assert.deepEqual(csv.imported[0].topics, []);
  assert.equal(csv.rejected_count, 2);
  assert.equal((await request('fanpages/export')).fanpages.length, 3);
});

test('Graph listing retries without optional fields when unsupported', async () => {
  const client = new MetaGraphClient();
  const calls = [];
  client.request = async (edge, options) => {
    assert.equal(edge, 'me/accounts');
    calls.push(options.params);
    if (calls.length === 1) throw new MetaGraphError({ metaCode: 100 });
    return { data: [] };
  };
  await client.getManagedPages('fixture-token', { after: 'cursor' });
  assert.match(calls[0].fields, /link,picture/);
  assert.doesNotMatch(calls[1].fields, /link|picture/);
  assert.equal(calls[1].after, 'cursor');
});

// Dependency injection only. These responses are never part of the installed application.
async function authorizedFixture(t) {
  const grant = { permissions: [...IMPORT_PERMISSIONS], revoked: false };
  const page = id => ({ id, name: 'Điện máy', tasks: ['ANALYZE'], access_token: 'fixture-token-' + id });
  const graph = {
    loginBaseUrl: 'https://www.facebook.com',
    exchangeCode: async () => ({ access_token: 'fixture-token-short' }),
    exchangeForLongLivedToken: async () => ({ access_token: 'fixture-token-long' }),
    request: async edge => {
      if (edge === 'me') return { id: '1', name: 'Test' };
      assert.equal(edge, 'me/permissions');
      return { data: grant.permissions.map(permission => ({ permission, status: 'granted' })) };
    },
    getManagedPages: async (_token, { after }) => after
      ? { data: [page('101'), ...(grant.revoked ? [] : [page('102')]), page('103')] }
      : { data: [{ ...page('101'), link: 'facebook.com/TrangThu', picture: { data: { url: 'https://scontent.fbcdn.net/image.jpg' } } }],
          paging: { next: 'ignored', cursors: { after: 'cursor' } } }
  };
  const sb = await fixture(t, { metaGraphClient: graph, metaTokenVault: new TokenVault({ key: Buffer.alloc(32, 8), useDpapi: false }),
    metaConfig: { appId: '111', appSecret: 'fixture-secret', redirectUri: 'https://example.test/api/meta/oauth/callback' },
    desktopOrigin: 'http://127.0.0.1:39831' });
  const start = await sb.request('meta/oauth/start?for=fanpages');
  const url = new URL(start.authorization_url);
  assert.equal(url.searchParams.get('scope'), REQUIRED_META_PERMISSIONS.join(','));
  const callback = 'meta/oauth/callback?code=one&state=' + url.searchParams.get('state');
  assert.equal(await sb.request(callback, undefined, 303), 'http://127.0.0.1:39831/fanpages?meta=missing_permissions');
  assert.match(await sb.request(callback, undefined, 303), /meta_error=failed/);
  return { ...sb, grant };
}

test('Explicit multi-select import, pagination, server-owned metadata, encrypted tokens and duplicate protection', async t => {
  const { request, dir, connectionService } = await authorizedFixture(t);
  const meta = await request('meta/status');
  assert.equal(meta.can_import, true);
  assert.ok(meta.missing_permissions.includes('pages_manage_posts'));
  assert.equal(meta.pages.length, 3);
  const route = 'meta/pages/import';
  await request(route, { page_ids: ['101'] }, 400);
  await request(route, { page_ids: ['101','101'], confirmed: true }, 409);
  await request(route, { page_ids: ['101','404'], confirmed: true }, 409);
  assert.deepEqual(fs.readdirSync(dir), []);
  const result = await request(route, { page_ids: ['101','102'], confirmed: true, name: 'Ignored' }, 201);
  assert.deepEqual(result.imported.map(page => page.id), ['dien-may','dien-may-2']);
  assert.equal(result.imported[0].facebook_url, 'https://www.facebook.com/trangthu');
  assert.equal(result.imported[0].facebook_avatar_url, 'https://scontent.fbcdn.net/image.jpg');
  assert.equal(result.imported[1].facebook_url, 'https://www.facebook.com/profile.php?id=102');
  assert.equal((await request('meta/status')).pages[2].linked_profile_id, null);
  assert.equal(await connectionService.getLinkedPageToken('dien-may'), null);
  await request(route, { confirmed: true, page_ids: ['103','101'] }, 409);
  await request('fanpages', { name: 'Another', facebook_url: 'facebook.com/101' }, 409);
  await request('fanpages/dien-may', { facebook_url: 'facebook.com/555' }, 409, 'PUT');
  assert.equal(fs.readdirSync(dir).length, 2);
  for (const file of [connectionService.repository.filePath, ...fs.readdirSync(dir).map(name => path.join(dir, name))]) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fixture-token|fixture-secret/);
  }
});

test('Deny import when permission or a selected Page is removed after selection, no partial writes', async t => {
  const { dir, request, grant } = await authorizedFixture(t);
  const body = { confirmed: true, page_ids: ['101','102'] };
  grant.revoked = true;
  await request('meta/pages/import', body, 409);
  grant.permissions = ['pages_show_list'];
  await request('meta/pages/import', { ...body, page_ids: ['101'] }, 409);
  const meta = await request('meta/status');
  assert.equal(meta.can_import, false);
  assert.deepEqual(meta.pages, []);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('Manual profile with a matching Page ID stays intact and can be linked explicitly', async t => {
  const { request, dir } = await authorizedFixture(t);
  const manual = { name: 'Hồ sơ cũ', facebook_url: 'facebook.com/101', footer: { text: 'Giữ nguyên', scope: 'all' } };
  const { fanpage } = await request('fanpages', manual, 201);
  const file = path.join(dir, fanpage.id + '.json');
  const original = fs.readFileSync(file);
  await request('meta/pages/import', { confirmed: true, page_ids: ['102','101'] }, 409);
  assert.equal(fs.readdirSync(dir).length, 1);
  assert.equal((await request('meta/status')).pages[0].linked_profile_id, null);
  await request('meta/pages/102/link', { local_profile_id: fanpage.id }, 409);
  const result = await request('meta/pages/101/link', { local_profile_id: fanpage.id });
  assert.equal(result.pages[0].linked_profile_id, fanpage.id);
  assert.deepEqual(fs.readFileSync(file), original);
});

test('Roll back only newly created Fanpage files if saving the link fails', async t => {
  const { request, connectionService, dir } = await authorizedFixture(t);
  await request('fanpages', { name: 'Cũ' }, 201);
  const before = fs.readFileSync(path.join(dir, 'cu.json'));
  const repo = connectionService.repository;
  const write = repo.writeState.bind(repo);
  repo.writeState = state => {
    if (state.pages.some(page => page.linked_profile_id)) throw new Error('Test write failure');
    write(state);
  };
  await request('meta/pages/import', { confirmed: true, page_ids: ['101','102'] }, 400);
  assert.deepEqual(fs.readdirSync(dir), ['cu.json']);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'cu.json')), before);
  assert.ok((await request('meta/status')).pages.every(p => !p.linked_profile_id));
});

test('Meta setup accepts HTTPS settings, encrypts the secret through its vault, and never returns the secret', async t => {
  let secret = '';
  const metaCredentialVault = {
    configured: true,
    hasSecret: () => Boolean(secret),
    read: () => secret,
    write: value => { secret = value; },
    clear: () => { secret = ''; }
  };
  const saveMetaConfig = ({ appId, redirectUri, appSecret, clearSecret }) => {
    if (appSecret?.trim()) metaCredentialVault.write(appSecret.trim());
    if (clearSecret) metaCredentialVault.clear();
    return { appId, redirectUri, appSecretConfigured: metaCredentialVault.hasSecret() };
  };
  const { request } = await fixture(t, {
    metaCredentialVault,
    saveMetaConfig,
    metaTokenVault: new TokenVault({ key: Buffer.alloc(32, 17), useDpapi: false })
  });
  await request('meta/config', { app_id: '12345', redirect_uri: 'https://example.test/api/meta/oauth/callback', app_secret: 'fixture-secret-123456' }, 200, 'PUT')
    .then(response => assert.doesNotMatch(JSON.stringify(response), /fixture-secret-123456/));
  assert.equal(secret, 'fixture-secret-123456');
  const meta = await request('meta/status');
  assert.equal(meta.configured, true);
  assert.equal(meta.configuration.app_secret_configured, true);
  assert.doesNotMatch(JSON.stringify(meta), /fixture-secret-123456/);
  await request('meta/config', { app_id: '12345', redirect_uri: 'http://localhost/callback' }, 400, 'PUT');
  await request('meta/config', { app_id: '12345', redirect_uri: 'https://localhost/api/meta/oauth/callback' }, 400, 'PUT');
  await request('meta/config', { app_id: '12345', redirect_uri: 'https://127.0.0.1/api/meta/oauth/callback' }, 400, 'PUT');
  await request('meta/config', { app_id: '12345', redirect_uri: 'https://example.test/other-callback' }, 400, 'PUT');
  assert.equal(secret, 'fixture-secret-123456');
});

test('Manual Facebook composer creates one draft per Page and idempotency prevents duplicate records', async t => {
  const { request } = await fixture(t);
  const first = (await request('fanpages', { name: 'Trang Một', topics: ['football'] }, 201)).fanpage;
  const second = (await request('fanpages', { name: 'Trang Hai', topics: ['football'] }, 201)).fanpage;
  const body = {
    request_id: 'composer-request-001', page_ids: [first.id, second.id], caption: 'Bài do người dùng soạn.',
    action: 'draft', asset_ids: []
  };
  const created = await request('facebook/composer', body, 201);
  assert.equal(created.results.length, 2);
  assert.deepEqual(created.results.map(item => item.status), ['draft', 'draft']);
  const replay = await request('facebook/composer', body, 200);
  assert.equal(replay.idempotent_replay, true);
  assert.equal((await request('posts')).posts.filter(post => post.composer_request_id === body.request_id).length, 2);
  await request('facebook/composer', { ...body, request_id: 'composer-request-002', action: 'publish_now' }, 400);
});
