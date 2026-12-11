const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const ALLOWED_PAGE_STATUSES = ['active', 'sample', 'inactive'];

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
