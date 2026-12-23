const ALLOWED_PAGE_METRICS = new Set([
  'page_media_view',
  'page_total_media_view_unique',
  'page_actions_post_reactions_total',
  'page_follows',
  'page_fan_adds',
  'page_fan_removes'
]);

export class FacebookInsightsService {
  constructor({ graphClient } = {}) {
    this.graphClient = graphClient;
  }

  async readPageInsights(pageId, pageToken, { metrics = ['page_media_view', 'page_total_media_view_unique'], period = 'day', since, until } = {}) {
    const requested = [...new Set(metrics.map(String))];
    if (requested.length === 0 || requested.some((metric) => !ALLOWED_PAGE_METRICS.has(metric))) {
      throw new Error('Insights request contains a metric that is not supported by the current allowlist.');
    }
    if (!['day', 'week', 'days_28'].includes(period)) throw new Error('Insights period must be day, week, or days_28.');
    if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('since must use YYYY-MM-DD.');
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new Error('until must use YYYY-MM-DD.');
    if (since && until && Date.parse(`${until}T00:00:00Z`) < Date.parse(`${since}T00:00:00Z`)) throw new Error('until must not be earlier than since.');
    return this.graphClient.request(`${encodeURIComponent(pageId)}/insights`, {
      token: pageToken,
      params: { metric: requested.join(','), period, since, until }
    });
  }
}
