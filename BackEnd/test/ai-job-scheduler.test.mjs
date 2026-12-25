import test from 'node:test';
import assert from 'node:assert/strict';
import { AIJobScheduler } from '../src/scheduler/AIJobScheduler.js';
import { JobQueue } from '../src/jobs/JobQueue.js';

function makeRepository(jobs) {
  const repo = { state: { jobs: structuredClone(jobs) } };
  repo.updateState = async (mutator) => {
    const next = structuredClone(repo.state);
    mutator(next);
    repo.state = next;
  };
  repo.getState = async () => structuredClone(repo.state);
  return repo;
}

test('AI scheduler claims a due one-shot job once and does not requeue it after restart', async () => {
  const now = new Date('2030-01-02T04:00:00.000Z');
  const repository = makeRepository([
    { job_id: 'due', status: 'scheduled', scheduled_for: '2030-01-02T11:00:00+07:00' },
    { job_id: 'future', status: 'scheduled', scheduled_for: '2030-01-02T11:01:00+07:00' }
  ]);
  let executions = 0;
  const queue = { async processNext() { executions += 1; }, logService: { emitUpdate() {} } };
  const scheduler = new AIJobScheduler({ repository, queue, clock: () => now });

  assert.equal(await scheduler.tick(), 1);
  assert.equal(executions, 1);
  let state = await repository.getState();
  assert.equal(state.jobs[0].status, 'queued');
  assert.equal(state.jobs[0].triggered_by, 'ai_scheduler');
  assert.equal(state.jobs[1].status, 'scheduled');

  const restartedScheduler = new AIJobScheduler({ repository, queue, clock: () => now });
  assert.equal(await restartedScheduler.tick(), 0);
  assert.equal(executions, 1);
  state = await repository.getState();
  assert.equal(state.jobs[0].status, 'queued');
});

test('JobQueue schedule requires a Vietnam time and pause/resume preserves queued work', async () => {
  const repository = makeRepository([{ job_id: 'job-1', status: 'pending' }]);
  let processCalls = 0;
  const runner = {
    requestPause: () => true,
    resumePaused() {},
    cancelPaused() {}
  };
  const queue = new JobQueue({ repository, runner, providers: new Map(), logService: { async appendJobLog() {}, emitUpdate() {} } });
  const scheduleTime = new Date(Date.now() + 60_000 + 7 * 60 * 60 * 1000).toISOString().slice(0, 19) + '+07:00';
  const scheduled = await queue.schedule('job-1', scheduleTime);
  assert.equal(scheduled.status, 'scheduled');
  assert.equal(scheduled.scheduled_for, scheduleTime);
  await assert.rejects(() => queue.schedule('job-1', '2030-01-02T11:00:00Z'), /Asia\/Ho_Chi_Minh/);

  queue.processNext = async () => { processCalls += 1; };
  await repository.updateState((state) => { state.jobs[0].status = 'queued'; });
  const paused = await queue.pause('job-1');
  assert.equal(paused.status, 'paused');
  const resumed = await queue.resume('job-1');
  assert.equal(resumed.status, 'queued');
  assert.equal(processCalls, 1);
});

