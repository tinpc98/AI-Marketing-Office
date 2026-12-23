// Shared by the form and the server. The final availability check is always server-side.
export function suggestFanpageId(name, reserved = new Set()) {
  const slug = String(name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const base = slug.length > 1 ? slug : slug ? 'page-' + slug : 'fanpage';
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? '' : '-' + n;
    const id = base.slice(0, 49 - suffix.length).replace(/-$/, '') + suffix;
    if (!reserved.has(id)) return id;
  }
}

export function normalizeFacebookUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw || /[\s\\]/.test(raw)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    if (!/^(?:(?:m|mbasic|www|web|mobile)\.)?facebook\.com$/.test(url.hostname)
        || url.username || url.password || url.port) return null;
    const path = url.pathname.toLowerCase().replace(/\/+$/, '').slice(1);
    if (path === 'profile.php') {
      const ids = url.searchParams.getAll('id');
      return ids.length === 1 && /^[1-9]\d*$/.test(ids[0]) ? 'https://www.facebook.com/profile.php?id=' + ids[0] : null;
    }
    const pageId = path.match(/^(?:(?:people|pages)\/[^/]+\/)?([1-9]\d*)$/)?.[1];
    if (pageId) return 'https://www.facebook.com/profile.php?id=' + pageId;
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(path) || /(?:\.php|^\d+)$/.test(path)
        || ['groups','watch','share','reel','login','events','pages','people','marketplace'].includes(path)) return null;
    return 'https://www.facebook.com/' + path;
  } catch {
    return null;
  }
}

export function facebookPageId(page) {
  const explicit = page?.facebook_page_id ?? page?.meta_page_id ?? page?.page_id;
  if (/^[1-9]\d*$/.test(String(explicit))) return String(explicit);
  return normalizeFacebookUrl(page?.facebook_url)?.split('?id=')[1] ?? null;
}

export function facebookAvatar(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !/\.(fbcdn\.net|fbsbx\.com|facebook\.com)$/.test(url.hostname)
        || url.port || url.username || url.password) return null;
    for (const key of url.searchParams.keys()) {
      if (/token|secret|appsecret_proof/i.test(key)) return null;
    }
    return url.href;
  } catch {
    return null;
  }
}
