import fs from 'node:fs';
import path from 'node:path';
import { readAllFanpageFiles, readFanpageTemplate } from './v1Reader.js';
import { duplicateFacebook, fanpageView, validateAndNormalizeFanpage } from './fanpageValidator.js';

export function localFanpages(root, state) {
  const links = new Map(Object.entries(state.profile_links ?? {}).map(([id, profile]) => [profile, id]));
  for (const page of state.pages) {
    if (page.linked_profile_id) links.set(page.linked_profile_id, page.page_id);
  }
  return readAllFanpageFiles(root).map(({ data }) => {
    const page = fanpageView(data);
    if (links.has(page.id)) page.facebook_page_id = links.get(page.id);
    return page;
  });
}

function conflict(message) {
  return Object.assign(new Error(message), { code: 'STATE_CONFLICT' });
}

// Re-check the grant before writing. Browser data never supplies a name, token, URL or link target.
export async function importManagedPages(root, service, body) {
  const ids = body?.page_ids;
  if (body?.confirmed !== true || !Array.isArray(ids) || !ids.length
      || ids.some(id => typeof id !== 'string' || !/^[1-9]\d*$/.test(id))) {
    throw new Error('Chọn Fanpage và xác nhận nhập.');
  }
  if (new Set(ids).size !== ids.length) throw conflict('Trùng Page ID trong danh sách chọn.');
  const before = await service.getStatus();
  if (!before.can_import) throw conflict('Cần kết nối Facebook và cấp quyền đọc danh sách Fanpage.');
  const latest = await service.verify({ checkLinked: false });
  const beforeAccountIds = new Set(before.accounts.filter((account) => account.can_import).map((account) => account.account_id));
  const latestAccountIds = new Set(latest.accounts.filter((account) => account.can_import).map((account) => account.account_id));
  if (!latest.can_import || [...beforeAccountIds].some((id) => !latestAccountIds.has(id))) {
    throw conflict('Không xác minh được quyền Meta. Hãy kiểm tra kết nối và tải lại danh sách.');
  }
  const created = [];
  try {
    return await service.repository.updateState(state => {
      if (![...beforeAccountIds].some((accountId) => state.accounts.some((account) => account.account_id === accountId
          && ['connected', 'missing_permissions'].includes(account.status)))) {
        throw conflict('Phiên Meta đã thay đổi. Hãy tải lại danh sách.');
      }
      const profiles = localFanpages(root, state);
      const reserved = new Set(profiles.map(p => p.id));
      const template = readFanpageTemplate(root);
      const imported = [];
      for (const id of ids) {
        const page = state.pages.find(item => item.page_id === id);
        if (!page || !(page.account_links ?? []).some(link => beforeAccountIds.has(link.account_id))
            || !before.pages.some(p => p.page_id === id)) {
          throw conflict('Page ID ' + id + ' không có trong danh sách được cấp quyền.');
        }
        const result = validateAndNormalizeFanpage({
          name: page.name, facebook_page_id: id, facebook_url: page.facebook_url,
          facebook_avatar_url: page.facebook_avatar_url
        }, template, new Set(), reserved);
        if (!result.ok) throw new Error(result.errors.join('. '));
        const profile = result.value;
        const existing = page.linked_profile_id || duplicateFacebook(profile, profiles)?.id;
        if (existing) throw conflict('Page ID hoặc URL đã có trong hồ sơ ' + existing + '.');
        reserved.add(profile.id);
        profiles.push(profile);
        imported.push(profile);
        page.linked_profile_id = profile.id;
      }
      const dir = path.join(root, 'knowledge/fanpages');
      fs.mkdirSync(dir, { recursive: true });
      for (const page of imported) {
        const file = path.join(dir, page.id + '.json');
        const fd = fs.openSync(file, 'wx', 0o600);
        created.push(file);
        try { fs.writeFileSync(fd, JSON.stringify(page, null, 2)); }
        finally { fs.closeSync(fd); }
      }
      return { imported_count: imported.length, imported };
    });
  } catch (error) {
    // Only undo files exclusively created by this request if a write or the link commit fails.
    for (const file of created) fs.unlinkSync(file);
    throw error;
  }
}
