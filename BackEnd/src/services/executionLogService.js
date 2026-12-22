import { EventEmitter } from 'node:events';

export class ExecutionLogService extends EventEmitter {
  constructor(repository) {
    super();
    this.repository = repository;
  }

  async appendJobLog(jobId, entry) {
    const state = await this.repository.getState();
    const logs = state.execution_logs ?? [];
    const record = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      job_id: jobId,
      level: entry.level ?? 'info',
      message: entry.message
    };
    logs.push(record);
    // Cap stored execution logs safely
    const trimmed = logs.length > 500 ? logs.slice(-500) : logs;
    await this.repository.saveState({ ...state, execution_logs: trimmed });
    this.emit('event', { type: 'execution_log', payload: record });
    return record;
  }

  emitUpdate(type, payload) {
    this.emit('event', { type, payload });
  }
}
