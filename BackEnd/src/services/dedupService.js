import { normalizeCaption } from '../../../scripts/check.mjs';

function tokenizeVietnamese(text) {
  return normalizeCaption(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function makeTrigrams(tokens) {
  const set = new Set();
  for (let i = 0; i < tokens.length; i++) {
    set.add(tokens[i]);
    if (i + 1 < tokens.length) set.add(`${tokens[i]} ${tokens[i + 1]}`);
    if (i + 2 < tokens.length) set.add(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
  }
  return set;
}

/**
 * Local lexical similarity (0..1) using word + 2/3-gram Jaccard overlap. Zero paid Embedding APIs.
 */
export function computeTextSimilarity(textA, textB) {
  if (!textA?.trim() || !textB?.trim()) return 0;
  const setA = makeTrigrams(tokenizeVietnamese(textA));
  const setB = makeTrigrams(tokenizeVietnamese(textB));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(3));
}

function stripFooterForComparison(caption, footerText) {
  if (!footerText) return caption;
  const trimmed = caption.trimEnd();
  if (trimmed.endsWith(footerText)) {
    return trimmed.slice(0, trimmed.length - footerText.length).trim();
  }
  return caption;
}

/**
 * Analyze duplicate risks for a list of candidate posts against history and sibling posts.
 */
export function analyzePostDuplicates({
  candidatePosts,
  existingPosts = [],
  fanpagesById = new Map(),
  allowCrossPost = false,
  similarityThreshold = 0.65
}) {
  const issues = [];
  const pool = [
    ...existingPosts
      .filter((p) => p.v2_status !== 'blocked' && p.v2_status !== 'rejected')
      .map((p) => ({
        uid: p.uid,
        post_id: p.post_id,
        page_id: p.page_id,
        topic: p.topic,
        date: (p.scheduled_at || p.original_proposed_at || '').slice(0, 10),
        caption: p.edited_caption ?? p.original_caption ?? '',
        source: 'history'
      }))
  ];

  for (const post of candidatePosts) {
    if (post.v2_status === 'blocked' || post.status === 'blocked') continue;
    const rawCaption = post.effective_caption ?? post.edited_caption ?? post.original_caption ?? post.caption ?? '';
    if (!rawCaption.trim()) continue;

    const uid = post.uid ?? `${post.run_id ?? 'new'}::${post.post_id ?? post.id}`;
    const pageId = post.page_id;
    const topic = post.topic;
    const date = (post.scheduled_at || post.proposed_at || post.original_proposed_at || '').slice(0, 10);
    const footerText = fanpagesById.get(pageId)?.footer?.text ?? '';
    const body = stripFooterForComparison(rawCaption, footerText);
    const norm = normalizeCaption(rawCaption);

    for (const prev of pool) {
      if (prev.uid === uid) continue;
      const prevNorm = normalizeCaption(prev.caption);
      const prevFooter = fanpagesById.get(prev.page_id)?.footer?.text ?? '';
      const prevBody = stripFooterForComparison(prev.caption, prevFooter);

      // 1. Exact duplicate on same page or across pages when cross-post not allowed
      if (norm === prevNorm) {
        if (prev.page_id === pageId) {
          issues.push({
            uid,
            other_uid: prev.uid,
            type: 'exact_same_page',
            similarity: 1,
            message: `Trùng chính xác nội dung với bài "${prev.post_id}" trên cùng Fanpage ${pageId}.`
          });
        } else if (!allowCrossPost) {
          issues.push({
            uid,
            other_uid: prev.uid,
            type: 'exact_cross_page',
            similarity: 1,
            message: `Trùng nội dung với Fanpage "${prev.page_id}" (${prev.post_id}) khi chưa bật đăng chéo.`
          });
        }
        continue;
      }

      // 2. Near-duplicate similarity (local algorithm)
      const sim = computeTextSimilarity(body, prevBody);
      if (sim >= similarityThreshold && (prev.page_id === pageId || !allowCrossPost)) {
        issues.push({
          uid,
          other_uid: prev.uid,
          type: 'near_duplicate',
          similarity: sim,
          message: `Nội dung gần giống (${Math.round(sim * 100)}%) với bài "${prev.post_id}" (${prev.page_id}).`
        });
      }

      // 3. Same topic on the same fanpage in the same calendar day
      if (date && prev.date === date && prev.page_id === pageId && prev.topic === topic) {
        issues.push({
          uid,
          other_uid: prev.uid,
          type: 'same_topic_same_day',
          similarity: sim,
          message: `Cùng chủ đề "${topic}" trong ngày ${date} trên Fanpage ${pageId} (${prev.post_id}).`
        });
      }
    }

    pool.push({
      uid,
      post_id: post.post_id ?? post.id,
      page_id: pageId,
      topic,
      date,
      caption: rawCaption,
      source: 'batch'
    });
  }

  return issues;
}
