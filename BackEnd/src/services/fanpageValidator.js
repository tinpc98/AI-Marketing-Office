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
    { key: 'tone', label: 'Giọng văn & phong cách', ok: Boolean(fp.tone?.voice?.trim()) },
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

export function normalizeFacebookUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\/+$/, '').toLowerCase();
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

    const topicCodes = (raw.topics || 'football')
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

export function validateAndNormalizeFanpage(input, existingTemplate, validTopicCodes = new Set()) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Dữ liệu Fanpage không hợp lệ'] };
  }

  const id = typeof input.id === 'string' ? input.id.trim().toLowerCase() : '';
  if (!SLUG_RE.test(id)) {
    errors.push('ID nội bộ phải gồm 2-49 ký tự chữ thường, số hoặc dấu gạch nối (ví dụ: fpt-football)');
  }

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name) {
    errors.push('Tên Fanpage không được để trống');
  }

  const status = input.status ?? 'active';
  if (!ALLOWED_PAGE_STATUSES.includes(status)) {
    errors.push(`Trạng thái Fanpage không hợp lệ (${ALLOWED_PAGE_STATUSES.join(', ')})`);
  }

  if (!Array.isArray(input.topics) || input.topics.length === 0) {
    errors.push('Phải chọn ít nhất 1 chủ đề cho Fanpage');
  } else {
    for (const topic of input.topics) {
      const code = typeof topic === 'string' ? topic : topic?.code;
      if (!code || (validTopicCodes.size > 0 && !validTopicCodes.has(code))) {
        errors.push(`Mã chủ đề "${code}" không hợp lệ với danh mục knowledge/topics.json`);
      }
    }
  }

  const maxHashtags = input.formatting_rules?.max_hashtags;
  if (maxHashtags !== undefined && (typeof maxHashtags !== 'number' || maxHashtags < 0 || maxHashtags > 30)) {
    errors.push('Số lượng hashtag tối đa phải từ 0 đến 30');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const base = existingTemplate ? structuredClone(existingTemplate) : {};
  const normalizedTopics = input.topics.map((t) =>
    typeof t === 'string' ? { code: t, label: t } : { code: t.code, label: t.label || t.code }
  );

  const merged = {
    ...base,
    ...input,
    schema_version: '2.0',
    id,
    name,
    group: typeof input.group === 'string' && input.group.trim() ? input.group.trim() : (base.group || 'Chung'),
    name_verified: Boolean(input.name_verified),
    status,
    facebook_url: input.facebook_url ? String(input.facebook_url).trim() : null,
    timezone: input.timezone || 'Asia/Ho_Chi_Minh',
    topics: normalizedTopics,
    audience: {
      ...(base.audience ?? {}),
      ...(input.audience ?? {}),
      verified: Boolean(input.audience?.verified)
    },
    tone: {
      ...(base.tone ?? {}),
      ...(input.tone ?? {}),
      language: input.tone?.language || 'vi'
    },
    formatting_rules: {
      ...(base.formatting_rules ?? {}),
      ...(input.formatting_rules ?? {}),
      forbid_markdown_bold: Boolean(input.formatting_rules?.forbid_markdown_bold),
      hashtags_before_footer: input.formatting_rules?.hashtags_before_footer !== false,
      max_hashtags: typeof input.formatting_rules?.max_hashtags === 'number' ? input.formatting_rules.max_hashtags : 5,
      default_hashtags: Array.isArray(input.formatting_rules?.default_hashtags) ? input.formatting_rules.default_hashtags : [],
      forbidden_words: Array.isArray(input.formatting_rules?.forbidden_words) ? input.formatting_rules.forbidden_words : []
    },
    cta_rules: {
      ...(base.cta_rules ?? {}),
      ...(input.cta_rules ?? {}),
      required_for_topics: Array.isArray(input.cta_rules?.required_for_topics) ? input.cta_rules.required_for_topics : [],
      verified_contacts: Array.isArray(input.cta_rules?.verified_contacts) ? input.cta_rules.verified_contacts : [],
      cta_templates: Array.isArray(input.cta_rules?.cta_templates) ? input.cta_rules.cta_templates : []
    },
    footer: {
      ...(base.footer ?? {}),
      ...(input.footer ?? {}),
      text: typeof input.footer?.text === 'string' ? input.footer.text : '',
      scope: Array.isArray(input.footer?.scope) || input.footer?.scope === 'all' ? input.footer.scope : [],
      position: 'end',
      exact_match: true
    },
    brand_colors: {
      ...(base.brand_colors ?? {}),
      ...(input.brand_colors ?? {}),
      verified: Boolean(input.brand_colors?.verified),
      palette: [input.brand_colors?.primary, input.brand_colors?.secondary].filter(Boolean)
    },
    logo: {
      ...(base.logo ?? {}),
      ...(input.logo ?? {}),
      rights_verified: Boolean(input.logo?.rights_verified)
    },
    approved_sources: {
      ...(base.approved_sources ?? {}),
      ...(input.approved_sources ?? {}),
      verified: Boolean(input.approved_sources?.verified)
    },
    suggested_times: {
      ...(base.suggested_times ?? {}),
      ...(input.suggested_times ?? {}),
      verified: Boolean(input.suggested_times?.verified)
    },
    review_rules: {
      ...(base.review_rules ?? {}),
      ...(input.review_rules ?? {}),
      allowed_statuses: ['draft', 'blocked', 'ready_for_review']
    },
    deduplication_rules: {
      ...(base.deduplication_rules ?? {}),
      ...(input.deduplication_rules ?? {}),
      check_within_run: true,
      check_across_previous_runs: true,
      scope: 'page',
      normalize_whitespace_and_case: true
    },
    prohibited_content: Array.isArray(input.prohibited_content) ? input.prohibited_content : base.prohibited_content ?? [],
    service_area: {
      ...(base.service_area ?? {}),
      ...(input.service_area ?? {}),
      verified: Boolean(input.service_area?.verified)
    },
    offers: {
      ...(base.offers ?? {}),
      ...(input.offers ?? {}),
      verified: Boolean(input.offers?.verified),
      items: Array.isArray(input.offers?.items) ? input.offers.items : []
    }
  };

  return { ok: true, value: merged };
}
