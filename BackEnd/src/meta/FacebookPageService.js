import { facebookAvatar, facebookPageId, normalizeFacebookUrl } from '../../../shared/facebook.js';

export class FacebookPageService {
  constructor({ graphClient, maxPages = 20 } = {}) {
    this.graphClient = graphClient;
    this.maxPages = maxPages;
  }

  async listManagedPages(userToken) {
    const pages = [];
    const seen = new Set();
    let after;
    for (let index = 0; index < this.maxPages; index += 1) {
      const response = await this.graphClient.getManagedPages(userToken, { after });
      for (const page of response.data ?? []) {
        if (!page.id || !page.access_token || seen.has(String(page.id))) continue;
        seen.add(String(page.id));
        const link = normalizeFacebookUrl(page.link);
        const linkId = facebookPageId({ facebook_url: link });
        const fallback = normalizeFacebookUrl('facebook.com/' + page.id);
        pages.push({
          page_id: String(page.id),
          name: String(page.name ?? ''),
          facebook_url: link && (!linkId || linkId === String(page.id)) ? link : fallback,
          facebook_avatar_url: facebookAvatar(page.picture?.data?.url),
          category: page.category ?? null,
          tasks: Array.isArray(page.tasks) ? page.tasks.map(String) : [],
          page_access_token: page.access_token
        });
      }
      after = response.paging?.cursors?.after;
      if (!response.paging?.next || !after) break;
    }
    return pages;
  }

  async getDetails(pageId, pageToken) {
    const response = await this.graphClient.getPage(pageId, pageToken);
    return response;
  }

  hasCreateContentTask(page) {
    const tasks = new Set((page?.tasks ?? []).map((task) => String(task).toUpperCase()));
    return tasks.has('CREATE_CONTENT') || tasks.has('MANAGE');
  }
}
