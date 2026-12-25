const CHECKLIST_BY_CATEGORY = {
  football_news: [
    'team_names',
    'player_names',
    'tournament',
    'season',
    'match_datetime',
    'score',
    'standings',
    'source_urls',
    'verified_at'
  ],
  news: ['source_urls', 'verified_at'],
  promo: ['valid_price_promo', 'verified_hotline', 'service_area', 'service_commitments', 'asset_rights'],
  evergreen: ['brand_tone', 'formatting_and_footer', 'asset_rights']
};

function normalizeCriterion(value) {
  if (value === true) return 'pass';
  if (value === false || value === null || value === undefined) return 'not_checked';
  if (typeof value === 'object' && value !== null) return normalizeCriterion(value.status);
  const normalized = String(value).trim().toLowerCase();
  if (['pass', 'passed', 'đạt'].includes(normalized)) return 'pass';
  if (['fail', 'failed', 'không đạt'].includes(normalized)) return 'fail';
  if (['not_applicable', 'n/a', 'không áp dụng'].includes(normalized)) return 'not_applicable';
  return 'not_checked';
}

function reasonFor(checklist, key, value) {
  if (typeof value === 'object' && value !== null && typeof value.reason === 'string') return value.reason.trim();
  const reasons = checklist.item_reasons ?? {};
  return typeof reasons[key] === 'string' ? reasons[key].trim() : '';
}

export function getReviewChecklistIssues(post, mediaList = []) {
  const checklist = post.review_checklist;
  if (!checklist || typeof checklist !== 'object') return ['Chưa có checklist kiểm duyệt.'];

  const issues = [];
  if (checklist.conflict_detected === true) issues.push('Có đánh dấu nguồn hoặc thông tin mâu thuẫn.');
  if (checklist.verified_content_matches_source !== true) {
    issues.push('Chưa xác nhận nội dung khớp với nguồn/căn cứ đã kiểm tra.');
  }

  const category = checklist.category || (post.content_type === 'news' ? 'news' : post.content_type === 'promo' ? 'promo' : 'evergreen');
  const required = CHECKLIST_BY_CATEGORY[category];
  if (!required) return [...issues, `Loại checklist "${category}" không được hỗ trợ.`];

  for (const key of required) {
    const value = checklist.items?.[key];
    const status = normalizeCriterion(value);
    if (status === 'pass') continue;
    if (status === 'not_applicable' && reasonFor(checklist, key, value)) continue;
    if (status === 'not_applicable') issues.push(`Mục "${key}" ghi không áp dụng nhưng thiếu căn cứ.`);
    else if (status === 'fail') issues.push(`Mục "${key}" không đạt.`);
    else issues.push(`Mục "${key}" chưa được kiểm tra.`);
  }

  const attachedIds = Array.isArray(post.override_asset_ids) && post.override_asset_ids.length
    ? post.override_asset_ids
    : post.override_asset_id ? [post.override_asset_id] : [];
  const attachedMedia = attachedIds.length
    ? attachedIds.map((id) => mediaList.find((media) => media.id === id)).filter(Boolean)
    : mediaList.filter((media) => media.post_uid === post.uid);
  if (attachedMedia.some((media) => media.rights_status !== 'verified')) {
    issues.push('Tài nguyên gắn với bài chưa được xác nhận quyền sử dụng trong Media Library.');
  }
  if (attachedMedia.length > 0 && normalizeCriterion(checklist.items?.asset_rights) === 'not_applicable') {
    issues.push('Không thể ghi quyền sử dụng asset là không áp dụng khi bài đang gắn media.');
  }

  if (post.content_type === 'news' && !(post.sources ?? []).some((source) => source?.verified && source?.url && source?.accessed_at)) {
    issues.push('Bài tin tức thiếu nguồn đã xác minh, URL và thời điểm truy cập.');
  }
  return issues;
}

export function normalizeReviewCriterion(value) {
  return normalizeCriterion(value);
}
