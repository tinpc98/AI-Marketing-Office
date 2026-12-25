import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validatePosts } from '../../../scripts/check.mjs';
import { resolveSafeFile } from './pathSecurity.js';

function verifyEffectiveMedia({ workspaceRoot, dataDir, post, mediaList }) {
  const issues = [];
  const overrideIds = Array.isArray(post.override_asset_ids) && post.override_asset_ids.length
    ? post.override_asset_ids
    : post.override_asset_id ? [post.override_asset_id] : [];
  const overrides = overrideIds.map((id) => (mediaList ?? []).find((item) => item.id === id));
  if (overrides.some((item) => !item)) issues.push('Media gắn vào bài không còn trong thư viện.');

  if (overrides.some(Boolean)) {
    for (const override of overrides.filter(Boolean)) {
    const baseDir = override.storage_root === 'uploads' ? path.join(dataDir, 'uploads') : path.join(workspaceRoot, 'output');
    const resolved = resolveSafeFile(baseDir, override.relative_path);
    if (!resolved.ok || resolved.size <= 0) issues.push('Tệp media gắn vào bài bị thiếu, rỗng hoặc nằm ngoài thư mục dữ liệu cho phép.');
    }
  } else if (!overrideIds.length && post.v1_visual?.asset_path) {
    const rel = path.posix.join(post.run_id, post.v1_visual.asset_path.replace(/\\/g, '/'));
    const resolved = resolveSafeFile(path.join(workspaceRoot, 'output'), rel);
    if (!resolved.ok || resolved.size <= 0) issues.push('Tệp hình ảnh/video trong V1 bị thiếu, rỗng hoặc nằm ngoài thư mục output.');
  }

  if (post.v1_video_script_path) {
    const rel = path.posix.join(post.run_id, post.v1_video_script_path.replace(/\\/g, '/'));
    const resolved = resolveSafeFile(path.join(workspaceRoot, 'output'), rel);
    if (!resolved.ok || resolved.size <= 0) issues.push('Kịch bản video bị thiếu, rỗng hoặc nằm ngoài thư mục output.');
  }
  return issues;
}

/**
 * Validate a single V2 post's effective content against V1 rules without mutating V1 posts.json.
 */
export function validateSingleEffectivePost({ workspaceRoot, post, runRecord, dataDir, mediaList }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-v2-postcheck-'));
  try {
    const effectiveCaption =
      post.edited_caption !== null && post.edited_caption !== undefined
        ? post.edited_caption
        : post.original_caption;
    const effectiveAssetPath = post.override_asset_path ?? post.v1_visual?.asset_path ?? null;
    const mediaErrors = verifyEffectiveMedia({ workspaceRoot, dataDir, post, mediaList });

    let visual = { kind: 'none', description: '', asset_path: null };
    if (effectiveAssetPath) {
      // For files in output/<run-id>/ or data/uploads/, verify file existence directly via caller;
      // pass visual.kind = 'brief' to validatePosts or materialize stub inside tmpDir if needed.
      visual = {
        kind: 'brief',
        description: post.v1_visual?.description || 'Asset verified by V2 media store',
        asset_path: null
      };
    } else if (post.v1_visual) {
      visual = { ...post.v1_visual, asset_path: null };
    }

    const sources = runRecord?.sources ?? post.sources ?? [];
    if (sources.length > 0) {
      fs.writeFileSync(
        path.join(tmpDir, 'sources.json'),
        JSON.stringify({ run_id: post.run_id, sources }, null, 2),
        'utf8'
      );
    }

    const candidate = {
      id: post.post_id,
      page_id: post.page_id,
      topic: post.topic,
      content_type: post.content_type,
      proposed_at: post.scheduled_at || post.original_proposed_at,
      caption: effectiveCaption,
      source_ids: post.source_ids ?? [],
      status: post.v1_status === 'blocked' ? 'blocked' : 'ready_for_review',
      blocked_reason: post.v1_status === 'blocked' ? (post.blocked_reason || 'Blocked in V1') : null,
      visual,
      video_script_path: null
    };

    const postsPath = path.join(tmpDir, 'posts.json');
    fs.writeFileSync(postsPath, JSON.stringify([candidate], null, 2), 'utf8');

    const validation = validatePosts(postsPath, {
      rootDir: workspaceRoot,
      fanpagesDir: path.join(workspaceRoot, 'knowledge', 'fanpages'),
      topicsPath: path.join(workspaceRoot, 'knowledge', 'topics.json'),
      outputDir: null
    });
    return mediaErrors.length > 0
      ? { ...validation, ok: false, errors: [...validation.errors, ...mediaErrors] }
      : validation;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
