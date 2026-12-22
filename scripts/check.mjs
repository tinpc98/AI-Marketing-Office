import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_STATUSES = ['draft', 'blocked', 'ready_for_review'];
const ALLOWED_CONTENT_TYPES = ['news', 'evergreen', 'promo'];
const ALLOWED_VISUAL_KINDS = ['none', 'brief', 'asset'];
const ALLOWED_TASK_STATUSES = ['pending', 'running', 'completed', 'failed', 'skipped'];
const VN_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\+07:00$/;

/**
 * Validate an ISO-8601 timestamp string in +07:00 timezone including exact calendar date validity.
 */
export function isValidVietnamDateTime(value) {
  if (typeof value !== 'string') return false;
  const match = VN_ISO_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return false;

  const utcCheck = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return (
    utcCheck.getUTCFullYear() === year &&
    utcCheck.getUTCMonth() === month - 1 &&
    utcCheck.getUTCDate() === day &&
    utcCheck.getUTCHours() === hour &&
    utcCheck.getUTCMinutes() === minute &&
    utcCheck.getUTCSeconds() === second
  );
}

/**
 * Verify a relative asset or script path stays inside baseDir, exists on disk, and is non-empty.
 */
export function safeAsset(relPath, baseDir) {
  if (typeof relPath !== 'string' || !relPath.trim() || path.isAbsolute(relPath) || relPath.includes('\\')) {
    return false;
  }
  const full = path.resolve(baseDir, relPath);
  const rel = path.relative(baseDir, full);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(full)) {
    return false;
  }
  const realBase = fs.realpathSync(baseDir);
  const realFull = fs.realpathSync(full);
  const realRel = path.relative(realBase, realFull);
  if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
    return false;
  }
  const stat = fs.statSync(full);
  return stat.isFile() && stat.size > 0;
}

export function normalizeCaption(caption) {
  return caption.trim().replace(/\s+/g, ' ').toLowerCase();
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function loadFanpages(fanpagesDir) {
  const profiles = new Map();
  if (!fs.existsSync(fanpagesDir)) return profiles;
  for (const file of fs.readdirSync(fanpagesDir).filter((name) => name.endsWith('.json')).sort()) {
    const profile = readJson(path.join(fanpagesDir, file));
    if (profile && typeof profile.id === 'string' && profile.id.trim()) {
      profiles.set(profile.id, profile);
    }
  }
  return profiles;
}

export function loadTopicsCatalog(topicsPath) {
  if (!topicsPath || !fs.existsSync(topicsPath)) return null;
  const parsed = readJson(topicsPath);
  if (!parsed || !Array.isArray(parsed.topics)) return null;
  return new Set(parsed.topics.map((item) => item?.code).filter((code) => typeof code === 'string' && code.trim()));
}

export function loadContentCategoryCatalog(categoriesPath) {
  if (!categoriesPath || !fs.existsSync(categoriesPath)) return null;
  const parsed = readJson(categoriesPath);
  if (!parsed || !Array.isArray(parsed.categories)) return null;
  return new Set(parsed.categories.filter((item) => item?.status !== 'inactive').map((item) => item?.code)
    .filter((code) => typeof code === 'string' && code.trim()));
}

export function loadSourcesMap(sourcesPath) {
  if (!sourcesPath || !fs.existsSync(sourcesPath)) return null;
  const parsed = readJson(sourcesPath);
  const list = Array.isArray(parsed) ? parsed : parsed?.sources;
  if (!Array.isArray(list)) {
    throw new Error(`Invalid sources.json format at ${sourcesPath}`);
  }
  const map = new Map();
  for (const item of list) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id, item);
    }
  }
  return map;
}

function getFooterConfig(profile) {
  if (!profile?.footer) return { text: '', scope: [] };
  if (typeof profile.footer === 'string') {
    return { text: profile.footer, scope: profile.footer_scope ?? [] };
  }
  return {
    text: typeof profile.footer.text === 'string' ? profile.footer.text : '',
    scope: profile.footer.scope ?? []
  };
}

function footerAppliesToTopic(footerCfg, topic) {
  if (!footerCfg.text.trim()) return false;
  if (footerCfg.scope === 'all' || footerCfg.scope === '*') return true;
  if (Array.isArray(footerCfg.scope)) {
    return footerCfg.scope.includes('all') || footerCfg.scope.includes('*') || footerCfg.scope.includes(topic);
  }
  return false;
}

function getAllowedTopicCodes(profile) {
  if (!Array.isArray(profile?.topics)) return new Set();
  const codes = new Set();
  for (const entry of profile.topics) {
    if (typeof entry === 'string' && entry.trim()) codes.add(entry);
    else if (entry && typeof entry.code === 'string' && entry.code.trim()) codes.add(entry.code);
  }
  return codes;
}

function collectPreviousCaptions(postsFilePath, outputDir) {
  const previous = new Map(); // key: `${pageId}::${normalized}` -> runName
  if (!outputDir || !fs.existsSync(outputDir)) return previous;

  const resolvedPosts = path.resolve(postsFilePath);
  const resolvedOutput = path.resolve(outputDir);
  const relToOutput = path.relative(resolvedOutput, resolvedPosts);
  const isInsideOutput = !relToOutput.startsWith('..') && !path.isAbsolute(relToOutput);
  const currentRunName = isInsideOutput ? relToOutput.split(path.sep)[0] : null;
  const currentMtime = fs.existsSync(resolvedPosts) ? fs.statSync(resolvedPosts).mtimeMs : Date.now();

  const entries = fs.readdirSync(resolvedOutput, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of entries) {
    if (currentRunName && dir.name === currentRunName) continue;
    const candidate = path.join(resolvedOutput, dir.name, 'posts.json');
    if (!fs.existsSync(candidate)) continue;

    if (currentRunName) {
      const candidateMtime = fs.statSync(candidate).mtimeMs;
      const mtimeDiff = candidateMtime - currentMtime;
      // Only compare against runs created earlier; break sub-5ms ties lexicographically.
      if (mtimeDiff > 5 || (Math.abs(mtimeDiff) <= 5 && dir.name > currentRunName)) {
        continue;
      }
    }

    let prevPosts;
    try {
      prevPosts = readJson(candidate);
    } catch {
      continue;
    }
    if (!Array.isArray(prevPosts)) continue;

    for (const prev of prevPosts) {
      if (!prev || typeof prev !== 'object') continue;
      if (prev.status === 'blocked' || typeof prev.caption !== 'string' || !prev.caption.trim()) continue;
      if (typeof prev.page_id !== 'string' || !prev.page_id.trim()) continue;
      const key = `${prev.page_id}::${normalizeCaption(prev.caption)}`;
      if (!previous.has(key)) {
        previous.set(key, dir.name);
      }
    }
  }
  return previous;
}

function checkFormattingAndFooter(post, profile, tag, fail) {
  const formatting = profile.formatting_rules ?? {};
  const caption = post.caption;

  if (formatting.forbid_markdown_bold === true && caption.includes('**')) {
    fail(`${tag}: Markdown bold forbidden by fanpage formatting_rules`);
  }

  if (Array.isArray(formatting.forbidden_patterns)) {
    for (const pattern of formatting.forbidden_patterns) {
      if (typeof pattern === 'string' && pattern && caption.includes(pattern)) {
        fail(`${tag}: forbidden pattern "${pattern}" found in caption`);
      }
    }
  }

  if (Array.isArray(formatting.forbidden_words)) {
    const lowerCaption = caption.toLowerCase();
    for (const word of formatting.forbidden_words) {
      if (typeof word === 'string' && word.trim() && lowerCaption.includes(word.trim().toLowerCase())) {
        fail(`${tag}: forbidden word "${word.trim()}" found in caption`);
      }
    }
  }

  if (post.status === 'blocked') return;

  if (typeof formatting.max_hashtags === 'number') {
    const hashtags = caption.match(/(?:^|\s)#[\p{L}\p{N}_]+/gu) ?? [];
    if (hashtags.length > formatting.max_hashtags) {
      fail(`${tag}: exceeds max_hashtags (${hashtags.length} > ${formatting.max_hashtags})`);
    }
  }

  const footerCfg = getFooterConfig(profile);
  if (footerAppliesToTopic(footerCfg, post.topic)) {
    const trimmed = caption.trimEnd();
    if (!trimmed.endsWith(footerCfg.text)) {
      const idx = trimmed.lastIndexOf(footerCfg.text);
      if (idx !== -1 && formatting.hashtags_before_footer !== false) {
        const trailing = trimmed.slice(idx + footerCfg.text.length);
        if (/#[\p{L}\p{N}_]+/u.test(trailing)) {
          fail(`${tag}: hashtags must appear before footer`);
          return;
        }
      }
      fail(`${tag}: missing exact footer`);
    }
  }
}

/**
 * Validate posts.json against fanpages, topics catalog, sources.json, assets, and run history.
 */
export function validatePosts(postsFilePath, options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT;
  const fanpagesDir = options.fanpagesDir ?? path.join(rootDir, 'knowledge', 'fanpages');
  const topicsPath = options.topicsPath ?? path.join(rootDir, 'knowledge', 'topics.json');
  const contentCategoriesPath = options.contentCategoriesPath ?? path.join(rootDir, 'knowledge', 'content-categories.json');
  const outputDir = options.outputDir === null ? null : (options.outputDir ?? path.join(rootDir, 'output'));
  const baseDir = path.dirname(path.resolve(postsFilePath));
  const sourcesPath = options.sourcesPath ?? path.join(baseDir, 'sources.json');

  const errors = [];
  const fail = (msg) => errors.push(msg);

  const posts = readJson(postsFilePath);
  if (!Array.isArray(posts) || posts.length === 0) {
    throw new Error('Expected nonempty array in posts.json');
  }

  const profiles = loadFanpages(fanpagesDir);
  const catalogTopics = loadTopicsCatalog(topicsPath);
  const contentCategories = loadContentCategoryCatalog(contentCategoriesPath);
  const sourcesMap = loadSourcesMap(sourcesPath);
  const previousCaptions = collectPreviousCaptions(postsFilePath, outputDir);

  const ids = new Set();
  const runCaptions = new Set();

  for (const [i, p] of posts.entries()) {
    const tag = `post ${i + 1}`;
    if (!p || typeof p !== 'object' || Array.isArray(p)) {
      fail(`${tag}: invalid record`);
      continue;
    }

    // 1. Unique ID
    if (typeof p.id !== 'string' || !p.id.trim() || ids.has(p.id)) {
      fail(`${tag}: missing/duplicate id`);
    } else {
      ids.add(p.id);
    }

    // 2. Existing Fanpage
    const profile = profiles.get(p.page_id);
    if (!profile) {
      fail(`${tag}: unknown page_id`);
    }

    // 3. Valid topic code for fanpage (and catalog if present)
    if (typeof p.topic !== 'string' || !p.topic.trim()) {
      fail(`${tag}: missing topic`);
    } else if (profile) {
      const allowedTopics = getAllowedTopicCodes(profile);
      if (!allowedTopics.has(p.topic)) {
        fail(`${tag}: topic "${p.topic}" not allowed for fanpage "${p.page_id}"`);
      } else if (catalogTopics && !catalogTopics.has(p.topic)) {
        fail(`${tag}: topic "${p.topic}" not registered in topics catalog`);
      }
    }

    // Content type
    if (!ALLOWED_CONTENT_TYPES.includes(p.content_type)) {
      fail(`${tag}: invalid content_type (expected news, evergreen, or promo)`);
    }
    if (p.content_category_code !== undefined && p.content_category_code !== null) {
      if (typeof p.content_category_code !== 'string' || !contentCategories?.has(p.content_category_code)) {
        fail(`${tag}: content_category_code is not present in active content categories`);
      }
    }

    // 4. Valid Vietnam datetime (+07:00)
    if (!isValidVietnamDateTime(p.proposed_at)) {
      fail(`${tag}: proposed_at must be a valid calendar datetime in +07:00`);
    }

    // 5. Valid status & blocked_reason consistency
    const allowedStatuses = profile?.review_rules?.allowed_statuses ?? ALLOWED_STATUSES;
    if (!allowedStatuses.includes(p.status)) {
      fail(`${tag}: invalid status`);
    }
    if (p.status === 'blocked') {
      if (typeof p.blocked_reason !== 'string' || !p.blocked_reason.trim()) {
        fail(`${tag}: blocked_reason required`);
      }
    } else if (p.blocked_reason !== null) {
      fail(`${tag}: blocked_reason must be null when status is not blocked`);
    }

    // 6, 7, 8, 9. Caption presence, formatting rules, footer, intra-run & cross-run deduplication
    if (typeof p.caption !== 'string' || (p.status !== 'blocked' && !p.caption.trim())) {
      fail(`${tag}: caption missing`);
    } else if (p.caption.trim() && profile) {
      checkFormattingAndFooter(p, profile, tag, fail);

      if (p.status !== 'blocked') {
        const dedup = profile.deduplication_rules ?? {};
        const norm = normalizeCaption(p.caption);
        const scopeKey = dedup.scope === 'global' ? norm : `${p.page_id}::${norm}`;

        if (dedup.check_within_run !== false) {
          if (runCaptions.has(scopeKey)) {
            fail(`${tag}: duplicate caption in current run`);
          }
          runCaptions.add(scopeKey);
        }

        if (dedup.check_across_previous_runs !== false) {
          const prevKey = `${p.page_id}::${norm}`;
          if (previousCaptions.has(prevKey)) {
            fail(`${tag}: duplicate caption from previous run (${previousCaptions.get(prevKey)})`);
          }
        }
      }
    }

    // 10 & 11. Safe paths and existing non-empty asset / video script files
    if (!p.visual || typeof p.visual !== 'object' || !ALLOWED_VISUAL_KINDS.includes(p.visual.kind)) {
      fail(`${tag}: invalid visual kind`);
    } else {
      if (p.visual.kind === 'asset') {
        if (!safeAsset(p.visual.asset_path, baseDir)) {
          fail(`${tag}: asset missing or unsafe path`);
        }
      } else if (p.visual.asset_path !== null) {
        fail(`${tag}: asset_path must be null`);
      }
      if (p.visual.kind === 'brief' && (typeof p.visual.description !== 'string' || !p.visual.description.trim())) {
        fail(`${tag}: missing visual brief`);
      }
    }

    if (p.video_script_path !== null && !safeAsset(p.video_script_path, baseDir)) {
      fail(`${tag}: invalid or missing video script path`);
    }

    // 12 & 13. source_ids verification & news verification rule
    if (!Array.isArray(p.source_ids) || p.source_ids.some((s) => typeof s !== 'string' || !s.trim())) {
      fail(`${tag}: invalid source_ids`);
    } else {
      if (p.source_ids.length > 0 && !sourcesMap) {
        fail(`${tag}: sources.json required when source_ids are specified`);
      } else if (sourcesMap) {
        for (const sid of p.source_ids) {
          const src = sourcesMap.get(sid);
          if (!src) {
            fail(`${tag}: unknown source_id "${sid}" in sources.json`);
          } else if (p.content_type === 'news' && p.status !== 'blocked') {
            if (src.verified !== true) {
              fail(`${tag}: news post references unverified source "${sid}"`);
            }
            if (typeof src.url !== 'string' || !/^https?:\/\/\S+$/i.test(src.url)) {
              fail(`${tag}: source "${sid}" missing valid URL`);
            }
            if (!isValidVietnamDateTime(src.accessed_at)) {
              fail(`${tag}: source "${sid}" missing valid accessed_at (+07:00)`);
            }
          }
        }
      }

      const requireNewsSources = profile?.review_rules?.require_verified_sources_for_news !== false;
      if (requireNewsSources && p.content_type === 'news' && p.status !== 'blocked' && p.source_ids.length === 0) {
        fail(`${tag}: news post requires verified source_ids or must be blocked`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    count: posts.length,
    errors
  };
}

/**
 * Validate activity.jsonl structure and task status enum.
 */
export function validateActivityLog(activityPath) {
  const errors = [];
  if (!fs.existsSync(activityPath)) {
    return { ok: false, count: 0, errors: [`Missing activity log: ${activityPath}`] };
  }
  const raw = fs.readFileSync(activityPath, 'utf8').trim();
  if (!raw) {
    return { ok: false, count: 0, errors: ['activity.jsonl is empty'] };
  }
  const lines = raw.split(/\r?\n/);
  lines.forEach((line, index) => {
    const label = `line ${index + 1}`;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      errors.push(`${label}: invalid JSON`);
      return;
    }
    if (!isValidVietnamDateTime(entry.timestamp)) errors.push(`${label}: invalid timestamp (+07:00 required)`);
    if (typeof entry.run_id !== 'string' || !entry.run_id.trim()) errors.push(`${label}: missing run_id`);
    if (typeof entry.task_id !== 'string' || !entry.task_id.trim()) errors.push(`${label}: missing task_id`);
    if (typeof entry.staff !== 'string' || !entry.staff.trim()) errors.push(`${label}: missing staff`);
    if (typeof entry.summary !== 'string' || !entry.summary.trim()) errors.push(`${label}: missing summary`);
    if (!ALLOWED_TASK_STATUSES.includes(entry.status)) errors.push(`${label}: invalid task status`);
    if (!Array.isArray(entry.outputs)) errors.push(`${label}: outputs must be an array`);
    if (entry.error !== null && typeof entry.error !== 'string') errors.push(`${label}: error must be null or string`);
  });

  return { ok: errors.length === 0, count: lines.length, errors };
}

function parseCliArgs(argv) {
  const args = { file: null, activity: null, outputDir: undefined, fanpagesDir: undefined, sourcesPath: undefined, topicsPath: undefined };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--activity') args.activity = argv[++i];
    else if (token === '--output-dir') args.outputDir = argv[++i];
    else if (token === '--no-history') args.outputDir = null;
    else if (token === '--fanpages-dir') args.fanpagesDir = argv[++i];
    else if (token === '--sources') args.sourcesPath = argv[++i];
    else if (token === '--topics') args.topicsPath = argv[++i];
    else if (!token.startsWith('--') && !args.file) args.file = token;
    else throw new Error(`Unknown or unexpected argument: ${token}`);
  }
  return args;
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCliEntry) {
  try {
    const parsed = parseCliArgs(process.argv.slice(2));
    if (!parsed.file) {
      throw new Error('Usage: node scripts/check.mjs <posts.json> [--activity <activity.jsonl>] [--no-history]');
    }
    const result = validatePosts(parsed.file, {
      outputDir: parsed.outputDir,
      fanpagesDir: parsed.fanpagesDir,
      sourcesPath: parsed.sourcesPath,
      topicsPath: parsed.topicsPath
    });

    const allErrors = [...result.errors];
    let activityMsg = '';
    if (parsed.activity) {
      const actResult = validateActivityLog(parsed.activity);
      if (!actResult.ok) allErrors.push(...actResult.errors.map((e) => `activity: ${e}`));
      else activityMsg = ` Activity log valid (${actResult.count} event(s)).`;
    }

    if (allErrors.length > 0) {
      console.error(allErrors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(`PASS: ${result.count} record(s).${activityMsg} Structural checks only; human review still required.`);
    }
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
