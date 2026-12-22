import { computeEffectiveContentHash } from '../services/v1SyncService.js';
import { getReviewChecklistIssues } from '../services/reviewChecklist.js';
import { validateSingleEffectivePost } from '../services/postRulesHelper.js';

export function getPublicationMode() {
  return {
    mode: 'dry_run',
    live_publish_enabled: false,
    facebook_connected: false,
    background_scheduler_enabled: false,
    network_requests_allowed: false
  };
}

export async function dryRunPublication({ uids, state, workspaceRoot, dataDir, now = new Date() }) {
  const posts = (state.posts ?? []).filter((post) => !Array.isArray(uids) || uids.includes(post.uid));
  const duePosts = posts.filter((post) => post.scheduled_at && new Date(post.scheduled_at).getTime() <= now.getTime());
  const futureCount = posts.filter((post) => post.scheduled_at && new Date(post.scheduled_at).getTime() > now.getTime()).length;
  const items = duePosts.map((post) => {
    const reasons = [];
    if (post.v2_status !== 'approved') reasons.push(`Trạng thái hiện tại là ${post.v2_status}, cần approved.`);
    if (!post.approved_hash) reasons.push('Thiếu hash phê duyệt.');
    const currentHash = computeEffectiveContentHash(post, { workspaceRoot, dataDir, mediaList: state.media ?? [] });
    if (post.approved_hash && currentHash !== post.approved_hash) reasons.push('Snapshot nội dung/media đã thay đổi sau khi duyệt.');
    reasons.push(...getReviewChecklistIssues(post, state.media ?? []));
    const validation = validateSingleEffectivePost({
      workspaceRoot,
      post,
      runRecord: (state.runs ?? []).find((run) => run.run_id === post.run_id),
      dataDir,
      mediaList: state.media ?? []
    });
    reasons.push(...validation.errors);
    const uniqueReasons = [...new Set(reasons)];
    return {
      uid: post.uid,
      post_id: post.post_id,
      page_id: post.page_id,
      scheduled_at: post.scheduled_at,
      content_eligible: uniqueReasons.length === 0,
      outcome: uniqueReasons.length === 0 ? 'would_publish_if_live_enabled' : 'blocked',
      reasons: uniqueReasons
    };
  });

  return {
    ...getPublicationMode(),
    checked_at: now.toISOString(),
    due_count: duePosts.length,
    future_count: futureCount,
    checked_count: items.length,
    published_count: 0,
    network_requests: 0,
    items
  };
}
