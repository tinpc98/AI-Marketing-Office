/**
 * Repository contract for AI Marketing Office V2.
 * Implemented by JsonMarketingRepository in V2; designed for drop-in MongoDB replacement in V3.
 */
export class MarketingRepository {
  async init() { throw new Error('Not implemented'); }
  async getState() { throw new Error('Not implemented'); }
  async saveState(_nextState) { throw new Error('Not implemented'); }
  async getRuns() { throw new Error('Not implemented'); }
  async upsertRun(_runRecord) { throw new Error('Not implemented'); }
  async getPosts() { throw new Error('Not implemented'); }
  async getPostByUid(_uid) { throw new Error('Not implemented'); }
  async savePosts(_posts) { throw new Error('Not implemented'); }
  async getTasks() { throw new Error('Not implemented'); }
  async saveTask(_task) { throw new Error('Not implemented'); }
  async getMedia() { throw new Error('Not implemented'); }
  async saveMediaList(_media) { throw new Error('Not implemented'); }
  async getActivityEvents() { throw new Error('Not implemented'); }
  async saveActivityEvents(_events) { throw new Error('Not implemented'); }
  async getSyncLogs() { throw new Error('Not implemented'); }
  async appendSyncLog(_log) { throw new Error('Not implemented'); }
}
