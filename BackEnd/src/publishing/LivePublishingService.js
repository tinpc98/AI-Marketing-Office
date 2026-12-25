import crypto from 'node:crypto';
import path from 'node:path';
import { computeEffectiveContentHash, nowVietnamIso } from '../services/v1SyncService.js';
import { getReviewChecklistIssues } from '../services/reviewChecklist.js';
import { validateSingleEffectivePost } from '../services/postRulesHelper.js';
import { MetaGraphError } from '../meta/MetaGraphClient.js';
import { readAllFanpageFiles } from '../services/v1Reader.js';
import { resolveSafeFile } from '../services/pathSecurity.js';

function schedulingConflict(post, allPosts, pageId, scheduledAt) {
  if (!scheduledAt) return null;
  const targetTime = Date.parse(scheduledAt);
  return allPosts.find((other) => other.uid !== post.uid
    && other.page_id === post.page_id
    && other.scheduled_at
    && other.publication?.status !== 'cancelled'
    && other.publication?.status !== 'published'
    && Math.abs(Date.parse(other.scheduled_at) - targetTime) < 60 * 60 * 1000) ?? null;
}

export class LivePublishingService {
  constructor({ repository, workspaceRoot, dataDir, connectionService, pageService, facebookPublishingService, enabled = process.env.PUBLISHING_ENABLED === 'true' } = {}) {
    this.repository = repository;
    this.workspaceRoot = workspaceRoot;
    this.dataDir = dataDir;
    this.connectionService = connectionService;
    this.pageService = pageService;
    this.facebookPublishingService = facebookPublishingService;
    this.enabled = enabled === true || enabled === 'true';
  }

  async getEligibility(uid, { requireDue = false, now = new Date() } = {}) {
    const state = await this.repository.getState();
    const post = state.posts.find((item) => item.uid === uid);
    if (!post) return { eligible: false, reason: 'Không tìm thấy bài viết.' };
    const reasons = [];
    if (!this.enabled) reasons.push('PUBLISHING_ENABLED đang tắt.');
    if (post.v2_status !== 'approved') reasons.push('Bài viết chưa được người dùng phê duyệt.');
    const currentHash = computeEffectiveContentHash(post, { workspaceRoot: this.workspaceRoot, dataDir: this.dataDir, mediaList: state.media ?? [] });
    if (!post.approved_hash || post.approved_hash !== currentHash) reasons.push('Snapshot caption/media không khớp hash đã phê duyệt.');
    if (post.publication?.status === 'published') reasons.push('Bài đã được đăng.');
    if (['publishing', 'unknown_outcome'].includes(post.publication?.status)) reasons.push('Kết quả đăng đang chạy hoặc chưa xác định; cần đối soát trước khi thử lại.');
    if (requireDue && (!post.scheduled_at || Date.parse(post.scheduled_at) > now.getTime())) reasons.push('Bài chưa đến giờ đăng theo lịch nội bộ.');
    reasons.push(...getReviewChecklistIssues(post, state.media ?? []));
    const validation = validateSingleEffectivePost({
      workspaceRoot: this.workspaceRoot,
      post,
      runRecord: state.runs.find((run) => run.run_id === post.run_id),
      dataDir: this.dataDir,
      mediaList: state.media ?? []
    });
    reasons.push(...validation.errors);
    const localPage = readAllFanpageFiles(this.workspaceRoot).map((file) => file.data).find((page) => page.id === post.page_id);
    if (!localPage || localPage.status !== 'active') reasons.push('Hồ sơ Fanpage không ở trạng thái active.');
    const linked = localPage ? await this.connectionService.getLinkedPageToken(localPage.id) : null;
    if (!linked) reasons.push('Chưa liên kết hồ sơ Fanpage với một Meta Page được cấp quyền.');
    else if (!this.pageService.hasCreateContentTask(linked.page)) reasons.push('Meta Page thiếu quyền tác vụ CREATE_CONTENT/MANAGE.');
    if (linked && linked.page.status !== 'available') reasons.push('Meta Page chưa có tác vụ đăng CREATE_CONTENT/MANAGE.');
    if (linked?.page.paused_for_publishing) reasons.push('Đã tạm dừng xuất bản riêng cho Meta Page này.');
    if (linked) {
      const metaStatus = await this.connectionService.getStatus();
      if (metaStatus.status !== 'connected') reasons.push(`Kết nối Meta chưa sẵn sàng (${metaStatus.status}).`);
    }
    const conflict = schedulingConflict(post, state.posts, linked?.pageId, post.scheduled_at);
    if (conflict) reasons.push(`Xung đột lịch với bài ${conflict.post_id ?? conflict.uid}.`);
    return { eligible: reasons.length === 0, reasons: [...new Set(reasons)], post, localPage, linked };
  }

  async publishNow(uid, { confirmed = false } = {}) {
    if (!confirmed) throw Object.assign(new Error('Đăng ngay cần xác nhận tường minh từ người dùng.'), { statusCode: 400 });
    return this.publish(uid, { source: 'user', requireDue: false });
  }

  async publishScheduled(uid, { now = new Date() } = {}) {
    return this.publish(uid, { source: 'scheduler', requireDue: true, now });
  }

  async publish(uid, { source, requireDue, now = new Date() }) {
    const eligibility = await this.getEligibility(uid, { requireDue, now });
    if (!eligibility.eligible) throw Object.assign(new Error(eligibility.reasons.join(' ')), { statusCode: 409, reasons: eligibility.reasons });
    const claimId = crypto.randomUUID();
    let claimError = null;
    await this.repository.updateState((state) => {
      const index = state.posts.findIndex((post) => post.uid === uid);
      if (index < 0) { claimError = 'Không tìm thấy bài viết.'; return; }
      const post = state.posts[index];
      if (post.v2_status !== 'approved' || post.approved_hash !== computeEffectiveContentHash(post, { workspaceRoot: this.workspaceRoot, dataDir: this.dataDir, mediaList: state.media ?? [] })) {
        claimError = 'Bài viết hoặc media thay đổi trong lúc claim; cần kiểm duyệt lại.';
        return;
      }
      if (['publishing', 'published', 'unknown_outcome'].includes(post.publication?.status)) {
        claimError = `Publication đã ở trạng thái ${post.publication.status}; không tạo job trùng.`;
        return;
      }
      if (requireDue && (!post.scheduled_at || Date.parse(post.scheduled_at) > now.getTime())) {
        claimError = 'Bài chưa đến giờ đăng.';
        return;
      }
      state.posts[index] = {
        ...post,
        publication: { status: 'publishing', claim_id: claimId, source, started_at: now.toISOString(), attempts: Number(post.publication?.attempts ?? 0) + 1 },
        history: [...(post.history ?? []), { at: nowVietnamIso(), action: 'publication_started', status: 'publishing', note: source === 'scheduler' ? 'Scheduler đã claim job xuất bản.' : 'Người dùng xác nhận đăng ngay.' }]
      };
    });
    if (claimError) throw Object.assign(new Error(claimError), { statusCode: 409 });

    try {
      const mediaIds = Array.isArray(eligibility.post.override_asset_ids) && eligibility.post.override_asset_ids.length
        ? eligibility.post.override_asset_ids
        : eligibility.post.override_asset_id ? [eligibility.post.override_asset_id] : [];
      const mediaList = await this.repository.getMedia();
      const selectedMedia = mediaIds.map((id) => mediaList.find((item) => item.id === id));
      if (selectedMedia.some((item) => !item)) throw new Error('Media của bài không còn trong Media Library.');
      const mediaPaths = [];
      for (const media of selectedMedia.filter(Boolean)) {
        const mediaRoot = media.storage_root === 'uploads'
          ? path.join(this.dataDir, 'uploads')
          : path.join(this.workspaceRoot, 'output');
        const safeMedia = resolveSafeFile(mediaRoot, media.relative_path);
        if (!safeMedia.ok) throw new Error('Media của bài không còn truy cập an toàn để đăng.');
        mediaPaths.push(safeMedia.fullPath);
      }
      if (!mediaPaths.length && eligibility.post.v1_visual?.kind === 'asset' && eligibility.post.v1_visual.asset_path) {
        const relativePath = path.posix.join(eligibility.post.run_id, eligibility.post.v1_visual.asset_path.replace(/\\/g, '/'));
        const safeMedia = resolveSafeFile(path.join(this.workspaceRoot, 'output'), relativePath);
        if (!safeMedia.ok) throw new Error('Asset V1 của bài không còn truy cập an toàn để đăng.');
        mediaPaths.push(safeMedia.fullPath);
      }
      let result;
      if (mediaPaths.length === 1) {
        result = await this.facebookPublishingService.publishPhoto({ pageId: eligibility.linked.pageId, pageToken: eligibility.linked.token, message: eligibility.post.edited_caption ?? eligibility.post.original_caption ?? eligibility.post.caption, mediaPath: mediaPaths[0] });
      } else if (mediaPaths.length > 1) {
        result = await this.facebookPublishingService.publishMultiPhoto({
          pageId: eligibility.linked.pageId,
          pageToken: eligibility.linked.token,
          message: eligibility.post.edited_caption ?? eligibility.post.original_caption ?? eligibility.post.caption,
          mediaPaths
        });
      } else {
        result = await this.facebookPublishingService.publishText({
          pageId: eligibility.linked.pageId,
          pageToken: eligibility.linked.token,
          message: eligibility.post.edited_caption ?? eligibility.post.original_caption ?? eligibility.post.caption,
          link: eligibility.post.link_url ?? eligibility.post.link ?? undefined
        });
      }
      return await this.finish(uid, claimId, {
        status: 'published',
        facebook_post_id: result.facebook_post_id,
        permalink_url: result.permalink_url,
        published_at: result.created_time ?? new Date().toISOString(),
        attempts: Number(eligibility.post.publication?.attempts ?? 0) + 1
      });
    } catch (error) {
      const status = error instanceof MetaGraphError && error.unknown_outcome ? 'unknown_outcome' : 'failed';
      const attempts = Number(eligibility.post.publication?.attempts ?? 0) + 1;
      const retryableRateLimit = status === 'failed' && error instanceof MetaGraphError && error.is_rate_limited && attempts < 2;
      return await this.finish(uid, claimId, {
        status,
        error_code: error.code ?? 'PUBLISH_FAILED',
        error: error.message,
        failed_at: new Date().toISOString(),
        attempts,
        retryable: retryableRateLimit,
        ...(retryableRateLimit ? { next_retry_at: new Date(now.getTime() + 5 * 60 * 1000).toISOString() } : {})
      });
    }
  }

  async finish(uid, claimId, publication) {
    let updated = null;
    await this.repository.updateState((state) => {
      const index = state.posts.findIndex((post) => post.uid === uid);
      if (index < 0 || state.posts[index].publication?.claim_id !== claimId) return;
      const post = { ...state.posts[index], publication: { ...state.posts[index].publication, ...publication } };
      post.history = [...(post.history ?? []), {
        at: nowVietnamIso(),
        action: publication.status === 'published' ? 'published' : publication.status === 'unknown_outcome' ? 'publication_unknown_outcome' : 'publication_failed',
        status: publication.status,
        note: publication.status === 'published' ? `Đã nhận Facebook Post ID ${publication.facebook_post_id}.` : (publication.error ?? 'Publication failed.')
      }];
      state.posts[index] = post;
      updated = post;
    });
    if (!updated) throw new Error('Publication claim changed before the result was saved.');
    return updated;
  }
}
