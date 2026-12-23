import { facebookAvatar, facebookPageId, normalizeFacebookUrl, suggestFanpageId } from '../../../shared/facebook.js';
export { normalizeFacebookUrl };

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const ALLOWED_PAGE_STATUSES = ['active', 'sample', 'inactive'];

export function computeFanpageCompleteness(fp) {
  const checks = [
    { key: 'name_verified', label: 'Tên thật Fanpage', ok: Boolean(fp.name_verified) },
    { key: 'audience', label: 'Đối tượng khách hàng', ok: Boolean(fp.audience?.verified && fp.audience?.summary) },
    { key: 'service_area', label: 'Khu vực hoạt động', ok: Boolean(fp.service_area?.verified && fp.service_area?.areas?.length) },
    { key: 'hotline', label: 'Thông tin liên hệ xác nhận', ok: Boolean(fp.cta_rules?.verified_contacts?.length) },
    { key: 'logo', label: 'Logo & bản quyền logo', ok: Boolean(fp.logo?.rights_verified) },
    { key: 'brand_colors', label: 'Màu sắc thương hiệu', ok: Boolean(fp.brand_colors?.verified && fp.brand_colors?.primary) },
    { key: 'tone', label: 'Giọng văn & phong cách', ok: Boolean(String(fp.tone?.voice ?? '').trim()) },
    { key: 'offers', label: 'Sản phẩm / Giá / Ưu đãi', ok: Boolean(fp.offers?.verified) },
    { key: 'approved_sources', label: 'Nguồn thông tin chính thức', ok: Boolean(fp.approved_sources?.verified) },
    { key: 'suggested_times', label: 'Lịch đăng xác nhận', ok: Boolean(fp.suggested_times?.verified && fp.suggested_times?.slots?.length) }
  ];
  const passed = checks.filter((c) => c.ok).length;
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  return {
    score_percent: Math.round((passed / checks.length) * 100),
    verified_count: passed,
    total_checks: checks.length,
    missing_fields: missing
  };
}

export function parseFanpagesCsv(csvText, topicLabelsMap = new Map()) {
  const lines = String(csvText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV phải có dòng tiêu đề và ít nhất 1 dòng dữ liệu Fanpage.');
  }

  const splitCsvRow = (row) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"' && row[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]);
    const raw = {};
    headers.forEach((h, idx) => {
      raw[h] = cols[idx] ?? '';
    });

    const topicCodes = (raw.topics || '')
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const footerScope = (raw.footer_scope || '')
      .split(/[;|]/)
      .map((s) => s.trim())
      .filter(Boolean);

    rows.push({
      id: raw.id,
      name: raw.name,
      name_verified: raw.name_verified === 'true',
      group: raw.group || 'Chung',
      status: raw.status || 'active',
      facebook_url: raw.facebook_url || null,
      facebook_page_id: raw.facebook_page_id || null,
      topics: topicCodes.map((code) => ({ code, label: topicLabelsMap.get(code) ?? code })),
      tone: {
        language: 'vi',
        voice: raw.voice || 'Tiếng Việt, tự nhiên trên Facebook'
      },
      formatting_rules: {
        forbid_markdown_bold: raw.forbid_markdown_bold !== 'false',
        hashtags_before_footer: true,
        max_hashtags: Number(raw.max_hashtags || 5)
      },
      cta_rules: {
        required_for_topics: raw.cta_topics ? raw.cta_topics.split(/[;|]/).map((s) => s.trim()).filter(Boolean) : [],
        verified_contacts: raw.hotline
          ? [{ type: 'hotline', value: raw.hotline, label: 'Hotline liên hệ', verified: true }]
          : [],
        guidelines: ''
      },
      footer: {
        text: raw.footer_text || '',
        scope: footerScope.includes('all') ? 'all' : footerScope,
        position: 'end',
        exact_match: true
      },
      brand_colors: {
        primary: raw.primary_color || '#F37021',
        secondary: raw.secondary_color || '#FFFFFF',
        verified: Boolean(raw.primary_color)
      }
    });
  }
  return rows;
}

export function fanpagesToCsv(fanpages) {
  const headers = [
    'id',
    'name',
    'name_verified',
    'group',
    'status',
    'facebook_url',
    'facebook_page_id',
    'topics',
    'hotline',
    'primary_color',
    'secondary_color',
    'forbid_markdown_bold',
    'footer_text',
    'footer_scope',
    'voice'
  ];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [headers.join(',')];
  for (const fp of fanpages) {
    const hotline = fp.cta_rules?.verified_contacts?.[0]?.value ?? '';
    const topicsStr = (fp.topics ?? []).map((t) => (typeof t === 'string' ? t : t.code)).join(';');
    const scopeStr = fp.footer?.scope === 'all' ? 'all' : (fp.footer?.scope ?? []).join(';');
    lines.push(
      [
        fp.id,
        fp.name,
        Boolean(fp.name_verified),
        fp.group ?? 'Chung',
        fp.status ?? 'active',
        fp.facebook_url ?? '',
        facebookPageId(fp) ?? '',
        topicsStr,
        hotline,
        fp.brand_colors?.primary ?? '',
        fp.brand_colors?.secondary ?? '',
        Boolean(fp.formatting_rules?.forbid_markdown_bold),
        fp.footer?.text ?? '',
        scopeStr,
        fp.tone?.voice ?? ''
      ]
        .map(esc)
        .join(',')
    );
  }
  return lines.join('\n');
}

const array = value => Array.isArray(value) ? value : [];
const strings = value => array(value).filter(item => typeof item === 'string');
const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const text = value => typeof value === 'string' ? value.trim() : '';
const sections = ['audience', 'service_area', 'tone', 'formatting_rules', 'cta_rules', 'footer',
  'brand_colors', 'logo', 'approved_sources', 'suggested_times', 'review_rules', 'deduplication_rules', 'offers'];

// Adapt legacy files in memory. Opening the list never rewrites the user's brand files.
export function fanpageView(source) {
  const fp = { ...source };
  for (const key of sections) fp[key] = { ...record(source[key]) };
  fp.name = text(fp.name);
  fp.group = text(fp.group) || 'Chung';
  fp.status ??= 'active';
  fp.name_verified ??= false;
  fp.timezone ||= 'Asia/Ho_Chi_Minh';
  fp.facebook_url = normalizeFacebookUrl(source.facebook_url);
  fp.facebook_page_id = facebookPageId(source);
  fp.facebook_avatar_url = facebookAvatar(source.facebook_avatar_url);
  fp.topics = (typeof source.topics === 'string' ? [source.topics] : array(source.topics)).flatMap(topic => {
    const code = text(typeof topic === 'string' ? topic : topic?.code);
    return code ? [{ ...record(topic), code, label: text(topic?.label) || code }] : [];
  });
  const scope = fp.footer.scope;
  fp.footer.scope = scope === 'all' || strings(scope).includes('all') ? 'all'
    : typeof scope === 'string' && scope ? [scope] : strings(scope);
  fp.footer.text ??= '';
  fp.footer.position ??= 'end';
  fp.footer.exact_match ??= true;
  fp.tone.language ||= 'vi';
  fp.formatting_rules.max_hashtags ??= 5;
  fp.formatting_rules.forbid_markdown_bold ??= false;
  fp.formatting_rules.hashtags_before_footer ??= true;
  for (const [section, keys] of [
    [fp, ['prohibited_content']],
    [fp.audience, ['segments']],
    [fp.service_area, ['areas']],
    [fp.formatting_rules, ['default_hashtags', 'forbidden_words']],
    [fp.cta_rules, ['required_for_topics', 'cta_templates']],
    [fp.approved_sources, ['domains', 'preferred_sources', 'blocked_sources']],
    [fp.suggested_times, ['slots']]
  ]) {
    for (const key of keys) section[key] = strings(section[key]);
  }
  fp.cta_rules.verified_contacts = array(fp.cta_rules.verified_contacts).filter(c => c && typeof c === 'object');
  fp.offers.items = array(fp.offers.items).filter(item => item && typeof item === 'object');
  return fp;
}

export function duplicateFacebook(profile, others) {
  const id = facebookPageId(profile);
  const url = normalizeFacebookUrl(profile.facebook_url);
  return others.find(other => (id && facebookPageId(other) === id)
    || (url && normalizeFacebookUrl(other.facebook_url) === url));
}

export function validateAndNormalizeFanpage(input, existingTemplate, validTopicCodes = new Set(), reservedIds = new Set()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Dữ liệu Fanpage không hợp lệ'] };
  }
  const errors = [];
  const base = existingTemplate ?? {};
  const editing = base.id && base.status !== 'template' && base.id === input.id;
  const name = text(input.name === undefined && editing ? base.name : input.name);
  if (!name) errors.push('Tên Fanpage không được để trống');
  const id = text(input.id).toLowerCase() || suggestFanpageId(name, reservedIds);
  if (!SLUG_RE.test(id) || (input.id != null && typeof input.id !== 'string')) {
    errors.push('ID nội bộ cần 2–49 ký tự chữ thường, số hoặc gạch nối, bắt đầu bằng chữ hoặc số.');
  }
  const status = input.status ?? (editing ? base.status : null) ?? 'active';
  if (!ALLOWED_PAGE_STATUSES.includes(status)) errors.push('Trạng thái Fanpage không hợp lệ');
  const topics = input.topics === undefined && editing ? base.topics : input.topics;
  const list = typeof topics === 'string' ? [topics] : topics ?? [];
  if (!Array.isArray(list)) errors.push('Danh mục chủ đề không hợp lệ.');
  for (const topic of array(list)) {
    const code = text(typeof topic === 'string' ? topic : topic?.code);
    if (!code || (validTopicCodes.size && !validTopicCodes.has(code))) errors.push('Mã chủ đề không hợp lệ trong knowledge/topics.json: ' + code);
  }
  const max = input.formatting_rules?.max_hashtags;
  if (max != null && (!Number.isInteger(max) || max < 0 || max > 30)) errors.push('Số lượng hashtag tối đa phải từ 0 đến 30');
  const rawUrl = input.facebook_url === undefined && editing ? base.facebook_url : input.facebook_url;
  const url = normalizeFacebookUrl(rawUrl);
  if (input.facebook_url != null && String(input.facebook_url).trim() && !url) {
    errors.push('URL Facebook không hợp lệ. Dùng facebook.com/ten.trang hoặc facebook.com/profile.php?id=123.');
  }
  const suppliedId = input.facebook_page_id ?? input.meta_page_id ?? input.page_id;
  if (suppliedId != null && suppliedId !== '' && (!/^[1-9]\d*$/.test(String(suppliedId))
      || (typeof suppliedId !== 'string' && !Number.isSafeInteger(suppliedId)))) {
    errors.push('Page ID Facebook phải là chuỗi chữ số.');
  }
  const urlId = facebookPageId({ facebook_url: url });
  if (suppliedId && urlId && String(suppliedId) !== urlId) errors.push('Page ID không khớp với URL Facebook.');
  if (errors.length) return { ok: false, errors };

  const merged = { ...base, ...input, schema_version: '2.0', id, name, status, topics: list,
    facebook_url: url, facebook_page_id: urlId || (suppliedId && String(suppliedId))
      || (editing && (url || input.facebook_url === undefined) ? facebookPageId(base) : null) };
  for (const key of sections) merged[key] = { ...record(base[key]), ...record(input[key]) };
  if (input.brand_colors && ('primary' in record(input.brand_colors) || 'secondary' in record(input.brand_colors))
      && !input.brand_colors.palette) {
    merged.brand_colors.palette = [merged.brand_colors.primary, merged.brand_colors.secondary].filter(Boolean);
  }
  merged.review_rules.allowed_statuses = ['draft', 'blocked', 'ready_for_review'];
  merged.deduplication_rules = { ...merged.deduplication_rules, check_within_run: true,
    check_across_previous_runs: true, scope: 'page', normalize_whitespace_and_case: true };
  for (const key of ['page_id', 'meta_page_id', 'access_token', 'page_access_token', 'page_token_encrypted',
    'completeness', 'post_count', 'examples_count']) delete merged[key];
  const value = fanpageView(merged);
  if (editing && input.facebook_url === undefined) value.facebook_url = base.facebook_url ?? null;
  return { ok: true, value };
}
