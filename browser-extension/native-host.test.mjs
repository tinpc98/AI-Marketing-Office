import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPostForHandoff, localScheduleToIso } from './native-host.mjs';

const post = (overrides = {}) => ({
  uid: 'uid-1',
  post_id: 'POST-1',
  page_id: 'page-1',
  v2_status: 'approved',
  effective_caption: 'Nội dung mẫu đã duyệt',
  effective_media_items: [{ id: 'media-1', format_type: 'png', rights_status: 'verified', size_bytes: 100 }],
  ...overrides
});

test('converts a chosen Planner time to the fixed Vietnam offset', () => {
  assert.equal(localScheduleToIso('2026-12-25T18:30'), '2026-12-25T18:30:00+07:00');
});

test('rejects unapproved content and non-matching local Page profiles', () => {
  assert.throws(() => checkPostForHandoff(post({ v2_status: 'ready_for_review' }), 'page-1', '2026-12-25T18:30'), /approved/);
  assert.throws(() => checkPostForHandoff(post(), 'other-page', '2026-12-25T18:30'), /không khớp/);
});

test('requires verified poster rights and an allowed image type', () => {
  assert.throws(() => checkPostForHandoff(post({ effective_media_items: [{ id: 'm', format_type: 'png', rights_status: 'needs_check', size_bytes: 10 }] }), 'page-1', '2026-12-25T18:30'), /chưa được xác minh/);
  assert.throws(() => checkPostForHandoff(post({ effective_media_items: [{ id: 'm', format_type: 'svg', rights_status: 'verified', size_bytes: 10 }] }), 'page-1', '2026-12-25T18:30'), /chưa có poster/);
});

test('limits poster size and rejects malformed local schedule values', () => {
  assert.throws(() => checkPostForHandoff(post({ effective_media_items: [{ id: 'm', format_type: 'png', rights_status: 'verified', size_bytes: 600 * 1024 }] }), 'page-1', '2026-12-25T18:30'), /512 KiB/);
  assert.throws(() => localScheduleToIso('tomorrow'), /ngày và giờ/);
});

test('returns only approved caption, Page match, verified image and +07:00 time for handoff', () => {
  const result = checkPostForHandoff(post(), 'page-1', '2026-12-25T18:30');
  assert.equal(result.caption, 'Nội dung mẫu đã duyệt');
  assert.equal(result.media.id, 'media-1');
  assert.equal(result.scheduledAt, '2026-12-25T18:30:00+07:00');
});