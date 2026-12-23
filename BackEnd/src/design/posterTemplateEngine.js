const SIZES = {
  square: { width: 1080, height: 1080, label: '1080 × 1080' },
  portrait: { width: 1080, height: 1350, label: '1080 × 1350' },
  story: { width: 1080, height: 1920, label: '1080 × 1920' },
  landscape: { width: 1200, height: 630, label: '1200 × 630' }
};

const TEMPLATES = [
  { code: 'football-result', label: 'Kết quả bóng đá', kicker: 'KẾT QUẢ TRẬN ĐẤU' },
  { code: 'match-schedule', label: 'Lịch thi đấu', kicker: 'LỊCH THI ĐẤU' },
  { code: 'standings', label: 'Bảng xếp hạng', kicker: 'BẢNG XẾP HẠNG' },
  { code: 'football-news', label: 'Tin tức bóng đá', kicker: 'TIN BÓNG ĐÁ' },
  { code: 'internet-promo', label: 'Quảng cáo Internet', kicker: 'GIẢI PHÁP KẾT NỐI' },
  { code: 'product-intro', label: 'Giới thiệu sản phẩm', kicker: 'TÌM HIỂU SẢN PHẨM' },
  { code: 'engagement', label: 'Tăng tương tác', kicker: 'CÙNG THAM GIA' },
  { code: 'announcement', label: 'Thông báo', kicker: 'THÔNG BÁO' },
  { code: 'brand-general', label: 'Thương hiệu tổng quát', kicker: 'CÂU CHUYỆN THƯƠNG HIỆU' },
  { code: 'holiday', label: 'Ngày lễ', kicker: 'CHÚC MỪNG NGÀY ĐẶC BIỆT' }
];

const DEFAULT_PRIMARY = '#F37021';
const DEFAULT_SECONDARY = '#FFFFFF';
const DEFAULT_BACKGROUND = '#101B2B';
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(value, maxChars, maxLines) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (Array.from(next).length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
    if (lines.length >= maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function fitText(value, maxChars, maxLines, field) {
  const normalized = String(value ?? '').trim().split(/\s+/).filter(Boolean).join(' ');
  if (!normalized) return [];
  const lines = wrapText(normalized, maxChars, maxLines);
  if (lines.join(' ') !== normalized || lines.some((line) => Array.from(line).length > maxChars)) {
    throw Object.assign(new Error(`TrÆ°á»ng ${field} quÃ¡ dÃ i Ä‘á»ƒ hiá»ƒn thá»‹ vá»«a máº«u poster.`), { statusCode: 400 });
  }
  return lines;
}

function textLines(lines, { x, y, size, fill, weight = 400, lineHeight = 1.25 }) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Noto Sans, Arial, sans-serif" font-size="${size}" font-weight="${weight}">${lines
    .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : size * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('')}</text>`;
}

function templateDecoration(code, width, height, margin, primary) {
  const x = width - margin * 0.35;
  const y = Math.round(height * 0.16);
  const opacity = '0.18';
  switch (code) {
    case 'football-result':
      return `<circle cx="${x - 42}" cy="${y}" r="30" fill="none" stroke="${primary}" stroke-width="8" opacity="${opacity}"/><circle cx="${x + 42}" cy="${y}" r="30" fill="none" stroke="${primary}" stroke-width="8" opacity="${opacity}"/><circle cx="${x}" cy="${y}" r="5" fill="${primary}" opacity="${opacity}"/>`;
    case 'match-schedule':
      return `<path d="M${x - 45} ${y - 40}v80" stroke="${primary}" stroke-width="5" opacity="${opacity}"/><circle cx="${x - 45}" cy="${y - 38}" r="10" fill="${primary}" opacity="${opacity}"/><circle cx="${x - 45}" cy="${y}" r="10" fill="${primary}" opacity="${opacity}"/><circle cx="${x - 45}" cy="${y + 38}" r="10" fill="${primary}" opacity="${opacity}"/>`;
    case 'standings':
      return `<rect x="${x - 72}" y="${y - 34}" width="22" height="66" rx="8" fill="${primary}" opacity="${opacity}"/><rect x="${x - 38}" y="${y - 54}" width="22" height="86" rx="8" fill="${primary}" opacity="${opacity}"/><rect x="${x - 4}" y="${y - 18}" width="22" height="50" rx="8" fill="${primary}" opacity="${opacity}"/>`;
    case 'football-news':
      return `<text x="${x - 72}" y="${y + 62}" fill="${primary}" font-family="Arial, sans-serif" font-size="150" font-weight="700" opacity="${opacity}">”</text>`;
    case 'internet-promo':
      return `<rect x="${x - 92}" y="${y - 38}" width="112" height="76" rx="38" fill="none" stroke="${primary}" stroke-width="8" opacity="${opacity}"/><circle cx="${x - 36}" cy="${y}" r="9" fill="${primary}" opacity="${opacity}"/>`;
    case 'product-intro':
      return `<circle cx="${x - 36}" cy="${y}" r="46" fill="${primary}" opacity="${opacity}"/><circle cx="${x - 72}" cy="${y + 38}" r="18" fill="${primary}" opacity="${opacity}"/>`;
    case 'engagement':
      return `<path d="M${x - 90} ${y - 48}h100a18 18 0 0 1 18 18v42a18 18 0 0 1-18 18h-38l-28 24v-24h-34a18 18 0 0 1-18-18v-42a18 18 0 0 1 18-18z" fill="${primary}" opacity="${opacity}"/><text x="${x - 50}" y="${y + 18}" fill="${primary}" font-family="Arial, sans-serif" font-size="54" font-weight="700" opacity="0.65">?</text>`;
    case 'announcement':
      return `<path d="M${x - 100} ${y - 58}h100v100z" fill="${primary}" opacity="${opacity}"/><path d="M${x - 74} ${y - 40}v48h48" fill="none" stroke="${primary}" stroke-width="5" opacity="0.45"/>`;
    case 'holiday':
      return `<path d="M${x - 40} ${y - 64}l16 43 46 2-36 28 12 44-38-25-38 25 12-44-36-28 46-2z" fill="${primary}" opacity="${opacity}"/>`;
    default:
      return `<circle cx="${x - 32}" cy="${y}" r="76" fill="${primary}" opacity="${opacity}"/><circle cx="${x - 32}" cy="${y}" r="46" fill="none" stroke="${primary}" stroke-width="5" opacity="0.45"/>`;
  }
}

export function listPosterTemplates() {
  return {
    sizes: Object.entries(SIZES).map(([code, size]) => ({ code, ...size })),
    templates: TEMPLATES.map((template) => ({ ...template, output: 'SVG vector, no embedded image or logo' }))
  };
}

export function renderPosterSvg(input = {}) {
  const template = TEMPLATES.find((item) => item.code === input.template_code);
  if (!template) throw Object.assign(new Error('Mẫu poster không hợp lệ.'), { statusCode: 400 });
  const size = SIZES[input.size_code ?? 'square'];
  if (!size) throw Object.assign(new Error('Kích thước poster không hợp lệ.'), { statusCode: 400 });

  const fields = ['title', 'body', 'kicker', 'cta', 'footer', 'hotline'];
  for (const field of fields) {
    if (input[field] !== undefined && typeof input[field] !== 'string') {
      throw Object.assign(new Error(`Trường ${field} phải là chuỗi.`), { statusCode: 400 });
    }
    if (String(input[field] ?? '').length > (field === 'body' ? 1500 : 200)) {
      throw Object.assign(new Error(`Trường ${field} vượt giới hạn ký tự.`), { statusCode: 400 });
    }
  }
  if (typeof input.title !== 'string' || !input.title.trim()) {
    throw Object.assign(new Error('Tiêu đề poster là bắt buộc.'), { statusCode: 400 });
  }

  const primary = input.primary_color ?? DEFAULT_PRIMARY;
  const secondary = input.secondary_color ?? DEFAULT_SECONDARY;
  const background = input.background_color ?? DEFAULT_BACKGROUND;
  if (![primary, secondary, background].every((color) => typeof color === 'string' && COLOR_RE.test(color))) {
    throw Object.assign(new Error('Màu sắc phải ở dạng #RRGGBB.'), { statusCode: 400 });
  }

  const { width, height } = size;
  const margin = Math.round(width * 0.075);
  const contentWidth = width - margin * 2;
  const kickerSize = Math.round(width * 0.023);
  const titleSize = Math.round(width * (height > width ? 0.065 : width > height ? 0.06 : 0.07));
  const bodySize = Math.round(width * 0.026);
  const kicker = fitText(input.kicker || template.kicker, Math.floor(contentWidth / (kickerSize * 0.56)), 1, 'kicker');
  const titleMaxLines = height > width * 1.5 ? 5 : height > width ? 3 : width > height ? 2 : 3;
  const title = fitText(input.title, Math.floor(contentWidth / (titleSize * 0.56)), titleMaxLines, 'title');
  const titleY = Math.round(height * 0.34);
  const bodyY = Math.round(titleY + title.length * titleSize * 1.13 + height * 0.035);
  const ctaY = height - Math.round(height * 0.19);
  const bodyLinesAvailable = Math.max(1, Math.floor((ctaY - bodyY - bodySize * 0.8) / (bodySize * 1.45)));
  const bodyMaxLines = Math.min(height > width * 1.5 ? 8 : 5, bodyLinesAvailable);
  const body = fitText(input.body || '', Math.floor(contentWidth / (bodySize * 0.56)), bodyMaxLines, 'body');
  const cta = String(input.cta ?? '').trim();
  const hotline = String(input.hotline ?? '').trim();
  const footer = String(input.footer ?? '').trim();
  const ctaFontSize = Math.round(width * 0.028);
  const hotlineFontSize = Math.round(width * 0.022);
  const footerFontSize = Math.round(width * 0.015);
  const ctaLines = fitText(cta, Math.floor(contentWidth / (ctaFontSize * 0.56)), 1, 'cta');
  const hotlineLines = fitText(hotline, Math.floor(contentWidth / (hotlineFontSize * 0.56)), 1, 'hotline');
  const footerLines = fitText(footer, Math.floor(contentWidth / (footerFontSize * 0.56)), 1, 'footer');
  const bottomLines = [cta, hotline].filter(Boolean);
  const bottom = bottomLines.map((line, index) => textLines(index === 0 && cta ? ctaLines : hotlineLines, {
    x: margin,
    y: ctaY + index * Math.round(height * 0.045),
    size: index === 0 && cta ? ctaFontSize : hotlineFontSize,
    fill: index === 0 && cta ? primary : secondary,
    weight: 700
  })).join('');
  const footerSvg = footerLines.length
    ? textLines(footerLines, { x: margin, y: height - Math.round(height * 0.045), size: footerFontSize, fill: secondary })
    : '';

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="poster-title">`,
    `<title id="poster-title">${escapeXml(input.title)}</title>`,
    `<rect width="${width}" height="${height}" fill="${background}"/>`,
    `<rect x="0" y="0" width="${width}" height="${Math.round(height * 0.014)}" fill="${primary}"/>`,
    templateDecoration(template.code, width, height, margin, primary),
    `<rect x="${margin}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.12)}" height="${Math.max(8, Math.round(height * 0.009))}" rx="5" fill="${primary}"/>`,
    textLines(kicker, { x: margin, y: Math.round(height * 0.19), size: kickerSize, fill: primary, weight: 700 }),
    textLines(title, { x: margin, y: titleY, size: titleSize, fill: secondary, weight: 700, lineHeight: 1.14 }),
    body.length ? textLines(body, { x: margin, y: bodyY, size: bodySize, fill: secondary, lineHeight: 1.45 }) : '',
    `<rect x="${margin}" y="${ctaY - Math.round(height * 0.045)}" width="${contentWidth}" height="${Math.round(height * 0.16)}" rx="${Math.round(width * 0.025)}" fill="#FFFFFF" opacity="0.075"/>`,
    bottom,
    footerSvg,
    '</svg>'
  ].join('');

  return {
    filename: `poster-${template.code}-${input.size_code ?? 'square'}.svg`,
    mime_type: 'image/svg+xml; charset=utf-8',
    template_code: template.code,
    size_code: input.size_code ?? 'square',
    svg
  };
}
