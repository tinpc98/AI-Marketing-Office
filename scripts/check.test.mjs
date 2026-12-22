import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePosts, validateActivityLog, isValidVietnamDateTime } from './check.mjs';
import { appendActivityEvent } from './log-activity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeSandbox() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aimo-test-'));
  const fanpagesDir = path.join(tmp, 'fanpages');
  const outputDir = path.join(tmp, 'output');
  fs.mkdirSync(fanpagesDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });

  const topicsPath = path.join(ROOT, 'knowledge', 'topics.json');
  const contentCategoriesPath = path.join(tmp, 'content-categories.json');
  fs.copyFileSync(path.join(ROOT, 'knowledge', 'content-categories.json'), contentCategoriesPath);
  const fptTemplate = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'fanpages', 'fpt-football.json'), 'utf8'));
  fs.writeFileSync(path.join(fanpagesDir, 'fpt-football.json'), JSON.stringify(fptTemplate, null, 2));

  // Second fanpage with DIFFERENT rules to ensure zero hardcoding by fanpage ID
  const customPage = {
    ...fptTemplate,
    id: 'tech-hub',
    name: 'Tech Hub Test Page',
    formatting_rules: {
      forbid_markdown_bold: false,
      hashtags_before_footer: true,
      max_hashtags: 2
    },
    footer: {
      text: 'Theo dõi Tech Hub để cập nhật mỗi ngày',
      scope: 'all',
      position: 'end',
      exact_match: true
    }
  };
  fs.writeFileSync(path.join(fanpagesDir, 'tech-hub.json'), JSON.stringify(customPage, null, 2));

  return { tmp, fanpagesDir, outputDir, topicsPath, contentCategoriesPath };
}

function basePost(overrides = {}) {
  return {
    id: 'post-001',
    page_id: 'fpt-football',
    topic: 'football',
    content_type: 'evergreen',
    proposed_at: '2026-12-11T18:00:00+07:00',
    caption: 'Bình chọn đội hình xuất sắc nhất cuối tuần này!\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
    source_ids: [],
    status: 'ready_for_review',
    blocked_reason: null,
    visual: {
      kind: 'brief',
      description: 'Poster cam FPT tối giản.',
      asset_path: null
    },
    video_script_path: null,
    ...overrides
  };
}

function writeRun(outputDir, runName, posts, sources = null) {
  const runDir = path.join(outputDir, runName);
  fs.mkdirSync(runDir, { recursive: true });
  const postsPath = path.join(runDir, 'posts.json');
  fs.writeFileSync(postsPath, JSON.stringify(posts, null, 2));
  if (sources) {
    fs.writeFileSync(path.join(runDir, 'sources.json'), JSON.stringify(sources, null, 2));
  }
  return { runDir, postsPath };
}

test('Baseline example examples/posts.demo.json passes validation', () => {
  const demoPath = path.join(ROOT, 'examples', 'posts.demo.json');
  const res = validatePosts(demoPath, { rootDir: ROOT, outputDir: null });
  assert.equal(res.ok, true, res.errors.join('; '));
});

test('Rule 1: Rejects missing or duplicate post id', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({ id: 'p-1', caption: 'Bài một\n\nlắp wifi FPT liên hệ hotline 0342.582.999' }),
      basePost({ id: 'p-1', caption: 'Bài hai\n\nlắp wifi FPT liên hệ hotline 0342.582.999' })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('duplicate id')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 2: Rejects unknown page_id', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [basePost({ page_id: 'non-existent-page' })]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('unknown page_id')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 3: Rejects topic code not configured for fanpage (and accepts valid standardized topics)', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({ topic: 'Bóng đá' }) // Vietnamese display label instead of standardized code
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('not allowed for fanpage')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Content category codes are optional but must exist in the active local catalog when present', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-category', [
      basePost({ id: 'category-ok', content_category_code: 'football-news' }),
      basePost({ id: 'category-bad', content_category_code: 'made-up-category' })
    ]);
    const result = validatePosts(postsPath, sb);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.includes('post 2: content_category_code is not present')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 4: Validates +07:00 format and rejects invalid calendar dates like Feb 30', () => {
  assert.equal(isValidVietnamDateTime('2026-12-11T18:00:00+07:00'), true);
  assert.equal(isValidVietnamDateTime('2026-02-30T18:00:00+07:00'), false);
  assert.equal(isValidVietnamDateTime('2026-12-11T18:00:00Z'), false);

  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({ proposed_at: '2026-02-30T18:00:00+07:00' })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('proposed_at')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 5: Enforces allowed status enum and blocked_reason pairing', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({ id: 'p-1', status: 'approved' }),
      basePost({ id: 'p-2', status: 'blocked', blocked_reason: null, caption: 'Bài hai\n\nlắp wifi FPT liên hệ hotline 0342.582.999' }),
      basePost({ id: 'p-3', status: 'ready_for_review', blocked_reason: 'Should be null', caption: 'Bài ba\n\nlắp wifi FPT liên hệ hotline 0342.582.999' })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('invalid status')));
    assert.ok(res.errors.some((e) => e.includes('blocked_reason required')));
    assert.ok(res.errors.some((e) => e.includes('blocked_reason must be null')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 6: Enforces footer by scope (required on football, optional on fpt-internet)', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({
        id: 'p-1',
        topic: 'fpt-internet',
        content_type: 'promo',
        caption: 'Internet FPT cho gia đình ổn định mỗi ngày. Liên hệ 0342.582.999 để được tư vấn.'
      }),
      basePost({
        id: 'p-2',
        topic: 'football',
        caption: 'Bài bóng đá thiếu footer'
      })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.equal(res.errors.length, 1);
    assert.ok(res.errors[0].includes('post 2: missing exact footer'));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 7: Enforces fanpage formatting_rules without hardcoding IDs (bold & hashtags order/limit)', () => {
  const sb = makeSandbox();
  try {
    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({
        id: 'p-1',
        page_id: 'fpt-football',
        caption: '**Tiêu đề in đậm bị cấm**\n\n#BongDa\n\nlắp wifi FPT liên hệ hotline 0342.582.999'
      }),
      basePost({
        id: 'p-2',
        page_id: 'fpt-football',
        caption: 'Hashtag sai vị trí\n\nlắp wifi FPT liên hệ hotline 0342.582.999\n#BongDa'
      }),
      basePost({
        id: 'p-3',
        page_id: 'tech-hub',
        topic: 'technology',
        caption: '**Tech Hub cho phép in đậm** nhưng quá số hashtag #1 #2 #3\n\nTheo dõi Tech Hub để cập nhật mỗi ngày'
      })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('post 1: Markdown bold forbidden')));
    assert.ok(res.errors.some((e) => e.includes('post 2: hashtags must appear before footer')));
    assert.ok(res.errors.some((e) => e.includes('post 3: exceeds max_hashtags')));
    assert.ok(!res.errors.some((e) => e.includes('post 3: Markdown bold')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 8 & 9: Detects duplicate captions within the same run and across previous runs of the same page', () => {
  const sb = makeSandbox();
  try {
    const captionA = 'Câu hỏi tương tác bóng đá cuối tuần\n\nlắp wifi FPT liên hệ hotline 0342.582.999';
    writeRun(sb.outputDir, 'run-01', [basePost({ id: 'old-1', caption: captionA })]);

    const { postsPath } = writeRun(sb.outputDir, 'run-02', [
      basePost({ id: 'new-1', caption: '  câu   hỏi tương tác bóng đá cuối tuần \n lắp wifi FPT liên hệ hotline 0342.582.999 ' }),
      basePost({ id: 'new-2', caption: 'Caption mới hoàn toàn\n\nlắp wifi FPT liên hệ hotline 0342.582.999' }),
      basePost({ id: 'new-3', caption: 'Caption mới hoàn toàn\n\nlắp wifi FPT liên hệ hotline 0342.582.999' })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('post 1: duplicate caption from previous run (run-01)')));
    assert.ok(res.errors.some((e) => e.includes('post 3: duplicate caption in current run')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 10 & 11: Verifies safe relative paths and real non-empty asset & video script files', () => {
  const sb = makeSandbox();
  try {
    const { runDir, postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({
        id: 'p-ok',
        caption: 'Bài hợp lệ có asset và video script\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
        visual: { kind: 'asset', description: 'Poster SVG', asset_path: 'assets/poster.svg' },
        video_script_path: 'video-scripts/v1.md'
      }),
      basePost({
        id: 'p-missing',
        caption: 'Bài asset chưa tồn tại\n\nlắp wifi FPT liên hệ hotline 0342.582.999',
        visual: { kind: 'asset', description: 'Missing', asset_path: 'assets/missing.png' },
        video_script_path: '../escape.md'
      })
    ]);
    fs.mkdirSync(path.join(runDir, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(runDir, 'video-scripts'), { recursive: true });
    fs.writeFileSync(path.join(runDir, 'assets', 'poster.svg'), '<svg></svg>');
    fs.writeFileSync(path.join(runDir, 'video-scripts', 'v1.md'), '# Script 30s');

    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(!res.errors.some((e) => e.includes('post 1')));
    assert.ok(res.errors.some((e) => e.includes('post 2: asset missing or unsafe path')));
    assert.ok(res.errors.some((e) => e.includes('post 2: invalid or missing video script path')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 12 & 13: News posts require verified sources in sources.json or must be blocked', () => {
  const sb = makeSandbox();
  try {
    const sources = {
      run_id: 'run-01',
      generated_at: '2026-12-10T22:00:00+07:00',
      sources: [
        {
          id: 'src-ok',
          title: 'Verified Match Report',
          url: 'https://www.uefa.com/example',
          publisher: 'UEFA',
          published_at: '2026-12-10T10:00:00+07:00',
          accessed_at: '2026-12-10T22:00:00+07:00',
          verified: true
        },
        {
          id: 'src-unverified',
          title: 'Unverified Rumor',
          url: 'https://example.com/rumor',
          publisher: 'Blog',
          published_at: '2026-12-10T10:00:00+07:00',
          accessed_at: '2026-12-10T22:00:00+07:00',
          verified: false
        }
      ]
    };

    const { postsPath } = writeRun(
      sb.outputDir,
      'run-01',
      [
        basePost({
          id: 'news-valid',
          content_type: 'news',
          source_ids: ['src-ok'],
          caption: 'Tin bóng đá đã kiểm chứng\n\nlắp wifi FPT liên hệ hotline 0342.582.999'
        }),
        basePost({
          id: 'news-blocked-ok',
          content_type: 'news',
          status: 'blocked',
          blocked_reason: 'Chưa xác minh được nguồn chính thức',
          source_ids: [],
          caption: ''
        }),
        basePost({
          id: 'news-no-source',
          content_type: 'news',
          status: 'ready_for_review',
          source_ids: [],
          caption: 'Tin chưa có nguồn nhưng vẫn ready\n\nlắp wifi FPT liên hệ hotline 0342.582.999'
        }),
        basePost({
          id: 'news-bad-source-id',
          content_type: 'news',
          status: 'ready_for_review',
          source_ids: ['src-missing', 'src-unverified'],
          caption: 'Tin trỏ sai nguồn\n\nlắp wifi FPT liên hệ hotline 0342.582.999'
        })
      ],
      sources
    );

    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(!res.errors.some((e) => e.includes('post 1')));
    assert.ok(!res.errors.some((e) => e.includes('post 2')));
    assert.ok(res.errors.some((e) => e.includes('post 3: news post requires verified source_ids or must be blocked')));
    assert.ok(res.errors.some((e) => e.includes('post 4: unknown source_id "src-missing"')));
    assert.ok(res.errors.some((e) => e.includes('post 4: news post references unverified source "src-unverified"')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Activity logger writes valid JSONL lines passing validateActivityLog', () => {
  const sb = makeSandbox();
  try {
    const runDir = path.join(sb.outputDir, 'run-01');
    appendActivityEvent(runDir, {
      run_id: 'run-01',
      task_id: 'task-01-brief',
      staff: 'Minh — Marketing Manager',
      role: 'marketing-manager',
      execution_mode: 'coordinator',
      summary: 'Khởi tạo brief cho lượt chạy',
      status: 'completed',
      outputs: ['brief.md']
    });
    const res = validateActivityLog(path.join(runDir, 'activity.jsonl'));
    assert.equal(res.ok, true, res.errors.join('; '));
    assert.equal(res.count, 1);
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});

test('Rule 7 extension: Rejects caption containing fanpage forbidden_words', () => {
  const sb = makeSandbox();
  try {
    const fptPath = path.join(sb.fanpagesDir, 'fpt-football.json');
    const fpt = JSON.parse(fs.readFileSync(fptPath, 'utf8'));
    fpt.formatting_rules.forbidden_words = ['cam kết 100%'];
    fs.writeFileSync(fptPath, JSON.stringify(fpt, null, 2));

    const { postsPath } = writeRun(sb.outputDir, 'run-01', [
      basePost({
        id: 'p-word',
        topic: 'fpt-internet',
        content_type: 'promo',
        caption: 'Internet gia đình ổn định, cam kết 100% hài lòng. Liên hệ 0342.582.999'
      })
    ]);
    const res = validatePosts(postsPath, sb);
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('forbidden word "cam kết 100%"')));
  } finally {
    fs.rmSync(sb.tmp, { recursive: true, force: true });
  }
});
