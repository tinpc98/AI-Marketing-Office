import test from 'node:test';
import assert from 'node:assert/strict';
import { MockGraphClient } from './mocks/MockGraphClient.mjs';

test('Mock Graph Client reports connection success, failure, missing permission and expired token distinctly', async () => {
  const ok = await new MockGraphClient().connect();
  assert.equal(ok.mode, 'mock');
  assert.equal(ok.connected, true);
  assert.ok(ok.permissions.includes('pages_manage_posts'));

  for (const [scenario, code] of [
    ['connect_failure', 'MOCK_CONNECTION_FAILED'],
    ['missing_permission', 'MOCK_PERMISSION_MISSING'],
    ['token_expired', 'MOCK_TOKEN_EXPIRED']
  ]) {
    await assert.rejects(new MockGraphClient({ scenario }).connect(), (error) => error.code === code);
  }
});

test('Mock Graph Client handles text/photo calls, API failures, rate limits, ambiguous timeout and idempotency', async () => {
  const mock = new MockGraphClient();
  const text = await mock.publish({ page_id: 'mock-page-01', message: 'Mock only', idempotency_key: 'text-1' });
  assert.equal(text.mode, 'mock');
  assert.equal(text.content_type, 'text');
  const photo = await mock.publish({ page_id: 'mock-page-01', message: 'Mock photo', image_path: 'assets/mock.png', idempotency_key: 'photo-1' });
  assert.equal(photo.content_type, 'photo');
  const duplicate = await mock.publish({ page_id: 'mock-page-01', message: 'Mock only', idempotency_key: 'text-1' });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.id, text.id);

  await assert.rejects(
    new MockGraphClient({ scenario: 'api_error' }).publish({ page_id: 'mock-page-01', message: 'x', idempotency_key: 'api-1' }),
    (error) => error.code === 'MOCK_API_ERROR'
  );
  await assert.rejects(
    new MockGraphClient({ scenario: 'rate_limit' }).publish({ page_id: 'mock-page-01', message: 'x', idempotency_key: 'rate-1' }),
    (error) => error.code === 'MOCK_RATE_LIMITED' && error.retryable
  );

  const ambiguous = new MockGraphClient({ scenario: 'timeout_ambiguous' });
  await assert.rejects(
    ambiguous.publish({ page_id: 'mock-page-01', message: 'x', idempotency_key: 'ambiguous-1' }),
    (error) => error.code === 'MOCK_OUTCOME_UNKNOWN'
  );
  assert.equal((await ambiguous.lookup('ambiguous-1')).id, 'mock-post-1');
  const retry = await ambiguous.publish({ page_id: 'mock-page-01', message: 'x', idempotency_key: 'ambiguous-1' });
  assert.equal(retry.duplicate, true);
  assert.equal(ambiguous.calls, 2);
});
