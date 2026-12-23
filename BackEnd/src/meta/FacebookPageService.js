export class FacebookPageService {
  constructor({ graphClient, maxPages = 20 } = {}) {
    this.graphClient = graphClient;
    this.maxPages = maxPages;
  }

  async listManagedPages(userToken) {
    const pages = [];
    let after;
    for (let index = 0; index < this.maxPages; index += 1) {
      const response = await this.graphClient.getManagedPages(userToken, { after });
      for (const page of response.data ?? []) {
        if (!page.id || !page.access_token) continue;
        pages.push({
          page_id: String(page.id),
          name: String(page.name ?? ''),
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
