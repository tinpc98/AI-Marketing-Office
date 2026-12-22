import fs from 'node:fs';
import path from 'node:path';
import { MarketingRepository } from './MarketingRepository.js';

function createEmptyDb() {
  return {
    schema_version: '2.1',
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
    this.uploadsDir = path.join(this.dataDir, 'uploads');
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
    fs.mkdirSync(this.dataDir, { recursive: true });
    const payload = {
      ...createEmptyDb(),
      ...nextState,
      schema_version: '2.1',
      updated_at: new Date().toISOString()
    };
    const tmpPath = `${this.dbPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
    return payload;
  }

  async getRuns() {
    return (await this.getState()).runs;
  }

  async upsertRun(runRecord) {
    const state = await this.getState();
    const idx = state.runs.findIndex((r) => r.run_id === runRecord.run_id);
    if (idx >= 0) state.runs[idx] = { ...state.runs[idx], ...runRecord };
    else state.runs.push(runRecord);
    await this.saveState(state);
    return runRecord;
  }

  async getPosts() {
    return (await this.getState()).posts;
  }

  async getPostByUid(uid) {
    return (await this.getPosts()).find((p) => p.uid === uid) ?? null;
  }

  async savePosts(posts) {
    const state = await this.getState();
    state.posts = posts;
    await this.saveState(state);
    return posts;
  }

  async getTasks() {
    return (await this.getState()).tasks;
  }

  async saveTask(task) {
    const state = await this.getState();
    const idx = state.tasks.findIndex((t) => t.task_id === task.task_id);
    if (idx >= 0) state.tasks[idx] = task;
    else state.tasks.unshift(task);
    await this.saveState(state);
    return task;
  }

  async getMedia() {
    return (await this.getState()).media;
  }

  async saveMediaList(media) {
    const state = await this.getState();
    state.media = media;
    await this.saveState(state);
    return media;
  }

  async getActivityEvents() {
    return (await this.getState()).activity_events;
  }

  async saveActivityEvents(events) {
    const state = await this.getState();
    state.activity_events = events;
    await this.saveState(state);
    return events;
  }

  async getSyncLogs() {
    return (await this.getState()).sync_logs;
  }

  async appendSyncLog(log) {
    const state = await this.getState();
    state.sync_logs.unshift(log);
    if (state.sync_logs.length > 50) {
      state.sync_logs = state.sync_logs.slice(0, 50);
    }
    await this.saveState(state);
    return log;
  }
}
