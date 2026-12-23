import fs from 'node:fs';
import path from 'node:path';
import { MarketingRepository } from './MarketingRepository.js';

export function createEmptyDb() {
  return {
    schema_version: '2.1',
    _revision: 0,
    updated_at: null,
    runs: [],
    posts: [],
    tasks: [],
    jobs: [],
    execution_logs: [],
    chat_messages: [],
    content_feedback: [],
    content_examples: [],
    media: [],
    activity_events: [],
    sync_logs: []
  };
}

export class JsonMarketingRepository extends MarketingRepository {
  constructor(dataDir) {
    super();
    this.dataDir = path.resolve(dataDir);
    this.dbPath = path.join(this.dataDir, 'v2-db.json');
    this.backupPath = `${this.dbPath}.bak`;
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    this.writeTail = Promise.resolve();
  }

  async init() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    if (!fs.existsSync(this.dbPath)) {
      await this.saveState(createEmptyDb());
    }
  }

  async getState() {
    await this.init();
    const raw = fs.readFileSync(this.dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...createEmptyDb(),
      ...parsed
    };
  }

  async saveState(nextState) {
    return this.withWriteLock(() => {
      const current = this.readCurrentState();
      if (Number.isInteger(nextState?._revision) && nextState._revision !== current._revision) {
        const error = new Error('Dữ liệu vừa được cập nhật bởi một thao tác khác. Hãy tải lại rồi thử lại.');
        error.code = 'STATE_CONFLICT';
        throw error;
      }
      return this.writeState(nextState, current._revision + 1);
    });
  }

  async updateState(mutator) {
    return this.withWriteLock(() => {
      const current = this.readCurrentState();
      const draft = structuredClone(current);
      const nextState = mutator(draft) ?? draft;
      return this.writeState(nextState, current._revision + 1);
    });
  }

  readCurrentState() {
    if (!fs.existsSync(this.dbPath)) return createEmptyDb();
    return { ...createEmptyDb(), ...JSON.parse(fs.readFileSync(this.dbPath, 'utf8')) };
  }

  withWriteLock(operation) {
    const result = this.writeTail.then(operation);
    this.writeTail = result.catch(() => {});
    return result;
  }

  writeState(nextState, revision) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const payload = {
      ...createEmptyDb(),
      ...nextState,
      schema_version: nextState.schema_version ?? '2.1',
      _revision: revision,
      updated_at: new Date().toISOString()
    };
    const suffix = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    const tmpPath = `${this.dbPath}.${suffix}.tmp`;
    const backupTmpPath = `${this.backupPath}.${suffix}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', flag: 'wx' });
    if (fs.existsSync(this.dbPath)) {
      fs.copyFileSync(this.dbPath, backupTmpPath);
      fs.renameSync(backupTmpPath, this.backupPath);
    }
    fs.renameSync(tmpPath, this.dbPath);
    return payload;
  }

  async getRuns() {
    return (await this.getState()).runs;
  }

  async upsertRun(runRecord) {
    await this.updateState((state) => {
      const idx = state.runs.findIndex((r) => r.run_id === runRecord.run_id);
      if (idx >= 0) state.runs[idx] = { ...state.runs[idx], ...runRecord };
      else state.runs.push(runRecord);
    });
    return runRecord;
  }

  async getPosts() {
    return (await this.getState()).posts;
  }

  async getPostByUid(uid) {
    return (await this.getPosts()).find((p) => p.uid === uid) ?? null;
  }

  async savePosts(posts, expectedRevision) {
    const state = await this.getState();
    state._revision = expectedRevision ?? state._revision;
    state.posts = posts;
    await this.saveState(state);
    return posts;
  }

  async getTasks() {
    return (await this.getState()).tasks;
  }

  async saveTask(task) {
    await this.updateState((state) => {
      const idx = state.tasks.findIndex((t) => t.task_id === task.task_id);
      if (idx >= 0) state.tasks[idx] = task;
      else state.tasks.unshift(task);
    });
    return task;
  }

  async getMedia() {
    return (await this.getState()).media;
  }

  async saveMediaList(media, expectedRevision) {
    const state = await this.getState();
    state._revision = expectedRevision ?? state._revision;
    state.media = media;
    await this.saveState(state);
    return media;
  }

  async getActivityEvents() {
    return (await this.getState()).activity_events;
  }

  async saveActivityEvents(events) {
    await this.updateState((state) => {
      state.activity_events = events;
    });
    return events;
  }

  async getSyncLogs() {
    return (await this.getState()).sync_logs;
  }

  async appendSyncLog(log) {
    await this.updateState((state) => {
      state.sync_logs.unshift(log);
      if (state.sync_logs.length > 50) state.sync_logs = state.sync_logs.slice(0, 50);
    });
    return log;
  }
}
