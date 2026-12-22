import { EventEmitter } from 'node:events';

export class ExecutionLogService extends EventEmitter {
  constructor(repository) {
    super();
    this.repository = repository;
  }

  async appendJobLog(jobId, entry) {
    const record = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      job_id: jobId,
      level: entry.level ?? 'info',
      message: entry.message
    };
    await this.repository.updateState((state) => {
      const nextLogs = [...(state.execution_logs ?? []), record];
      state.execution_logs = nextLogs.length > 500 ? nextLogs.slice(-500) : nextLogs;
    });
    this.emit('event', { type: 'execution_log', payload: record });
    return record;
  }

  emitUpdate(type, payload) {
    this.emit('event', { type, payload });
  }
}
