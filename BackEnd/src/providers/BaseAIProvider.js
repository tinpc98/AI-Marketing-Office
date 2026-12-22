/**
 * Abstract base class for AI execution providers in AI Marketing Office V2.1.
 */
export class BaseAIProvider {
  constructor({ id, name, mode }) {
    this.id = id;
    this.name = name;
    this.mode = mode; // 'manual' | 'cli' | 'mock'
  }

  async checkHealth() {
    throw new Error('checkHealth() not implemented');
  }

  async executeJob(_context) {
    throw new Error('executeJob() not implemented');
  }

  async cancelJob(_jobId) {
    return { ok: false, reason: 'Cancel not supported' };
  }
}
