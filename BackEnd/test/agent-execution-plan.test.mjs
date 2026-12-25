import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JobRunner } from '../src/jobs/JobRunner.js';
import { createAgentExecutionPlan, buildAgentStepPrompt, reviewNeedsRevision, extractRevisionRequest } from '../src/agents/AgentExecutionPlan.js';

test('agent plan hands role outputs forward and records media roles as skipped when not requested', () => {
  const plan = createAgentExecutionPlan({ formats: ['caption'], visual_requirement: '', video_requirement: '' });
  assert.deepEqual(plan.map((step) => step.agent_id), ['minh', 'nam', 'linh', 'mai', 'huy', 'vy', 'an']);
  assert.equal(plan.find((step) => step.agent_id === 'huy').skipped, true);
  assert.equal(plan.find((step) => step.agent_id === 'vy').skipped, true);
  const prompt = buildAgentStepPrompt({
    job: { task_id: 'task-1', run_id: 'run-1', goal: 'Brief', page_ids: [] },
    originalPrompt: 'Yêu cầu gốc',
    step: plan.find((step) => step.agent_id === 'linh')
  });
  assert.match(prompt, /agents\/minh\.md/);
  assert.match(prompt, /research\.md/);
  assert.match(prompt, /calendar\.md/);
  assert.equal(reviewNeedsRevision('verdict: needs_revision\nrevision_request: sửa nguồn'), true);
  assert.equal(extractRevisionRequest('verdict: needs_revision\nrevision_request: sửa nguồn').trim(), 'sửa nguồn');
});

test('JobRunner records only provider-executed role steps and transfers files to the reviewer', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-pipeline-'));
  const workspaceRoot = path.join(root, 'workspace');
  const dataRoot = path.join(root, 'data');
  const sandboxDir = path.join(dataRoot, 'sandboxes', 'job-1');
  const runDir = path.join(sandboxDir, 'output', 'run-1');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'brief.md'), 'test brief', 'utf8');
  const updates = [];
  const provider = {
    mode: 'cli',
    async checkHealth() { return { ready: true }; },
    async executeJob({ prompt }) {
      const staff = prompt.match(/nhân viên (.+?) trong nhiệm vụ/)?.[1] ?? '';
      if (staff.startsWith('Minh')) fs.writeFileSync(path.join(runDir, 'agents', 'minh.md'), 'Phạm vi', 'utf8');
      if (staff.startsWith('Nam')) {
        fs.writeFileSync(path.join(runDir, 'agents', 'nam.md'), 'Không cần nguồn mới', 'utf8');
        fs.writeFileSync(path.join(runDir, 'research.md'), 'Nghiên cứu nội bộ', 'utf8');
        fs.writeFileSync(path.join(runDir, 'sources.json'), '[]', 'utf8');
      }
      if (staff.startsWith('Linh')) {
        fs.writeFileSync(path.join(runDir, 'agents', 'linh.md'), 'Kế hoạch', 'utf8');
        fs.writeFileSync(path.join(runDir, 'calendar.md'), 'Lịch nội bộ', 'utf8');
      }
      if (staff.startsWith('Mai')) {
        fs.writeFileSync(path.join(runDir, 'agents', 'mai.md'), 'Nội dung', 'utf8');
        fs.writeFileSync(path.join(runDir, 'posts.draft.json'), '[]', 'utf8');
      }
      if (staff.startsWith('An')) {
        fs.writeFileSync(path.join(runDir, 'agents', 'an.md'), 'Đã kiểm', 'utf8');
        fs.writeFileSync(path.join(runDir, 'review.md'), 'verdict: pass\n', 'utf8');
        fs.writeFileSync(path.join(runDir, 'posts.json'), '[]', 'utf8');
      }
      return { ok: true, next_status: 'validating' };
    }
  };
  const repository = {
    async updateState(mutator) {
      const state = { jobs: [{ job_id: 'job-1', status: 'running' }] };
      mutator(state);
      updates.push(state.jobs[0]);
    },
    async getState() { return { jobs: [{ job_id: 'job-1', status: 'running' }] }; }
  };
  const runner = new JobRunner({
    workspaceRoot,
    sandboxesRoot: path.join(dataRoot, 'sandboxes'),
    repository,
    providers: new Map(),
    dispatcher: {},
    logService: { async appendJobLog() {}, emitUpdate() {} }
  });

  try {
    const result = await runner.executeAgentPipeline({
      job: { job_id: 'job-1', task_id: 'task-1', run_id: 'run-1', goal: 'Brief', formats: ['caption'], page_ids: [] },
      promptText: 'Original request',
      provider,
      sandboxDir
    });
    assert.equal(result.ok, true);
    const activity = fs.readFileSync(path.join(runDir, 'activity.jsonl'), 'utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line));
    assert.equal(activity.filter((event) => event.status === 'completed').length, 5);
    assert.equal(activity.filter((event) => event.status === 'skipped').length, 2);
    assert.ok(activity.some((event) => event.staff.startsWith('An') && event.status === 'completed'));
    assert.ok(updates.some((job) => job.agent_steps?.some((step) => step.agent_id === 'nam')));
    assert.equal(fs.existsSync(path.join(runDir, 'posts.json')), true);
    assert.equal(fs.existsSync(path.join(runDir, 'report.md')), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Vy is marked failed when a requested video task has no actual script output', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-video-pipeline-'));
  const sandboxDir = path.join(root, 'sandboxes', 'job-video');
  const runDir = path.join(sandboxDir, 'output', 'run-video');
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'brief.md'), 'Video yêu cầu', 'utf8');
  const updates = [];
  const jobState = { jobs: [{ job_id: 'job-video', status: 'running' }] };
  const repository = {
    async updateState(mutator) { mutator(jobState); updates.push(structuredClone(jobState.jobs[0])); },
    async getState() { return structuredClone(jobState); }
  };
  const provider = {
    async checkHealth() { return { ready: true, installed: true, authenticated: true }; },
    async executeJob({ prompt }) {
      const staff = prompt.match(/nhân viên (.+?) trong nhiệm vụ/)?.[1] ?? '';
      const write = (relative, content) => {
        const full = path.join(runDir, relative);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content, 'utf8');
      };
      if (staff.startsWith('Minh')) write('agents/minh.md', 'Phạm vi');
      if (staff.startsWith('Nam')) { write('agents/nam.md', 'Nghiên cứu'); write('research.md', 'Nghiên cứu'); write('sources.json', '[]'); }
      if (staff.startsWith('Linh')) { write('agents/linh.md', 'Kế hoạch'); write('calendar.md', 'Lịch'); }
      if (staff.startsWith('Mai')) { write('agents/mai.md', 'Bài viết'); write('posts.draft.json', '[]'); }
      if (staff.startsWith('Vy')) write('agents/vy.md', 'Bước Vy đã chạy nhưng chưa tạo kịch bản');
      return { ok: true };
    }
  };
  const runner = new JobRunner({
    workspaceRoot: path.join(root, 'workspace'),
    sandboxesRoot: path.join(root, 'sandboxes'),
    repository,
    providers: new Map(),
    dispatcher: {},
    logService: { async appendJobLog() {}, emitUpdate() {} }
  });

  try {
    const result = await runner.executeAgentPipeline({
      job: { job_id: 'job-video', task_id: 'task-video', run_id: 'run-video', goal: 'Tạo video', formats: ['video_script'], video_requirement: '30 giây', page_ids: [] },
      promptText: 'Yêu cầu video',
      provider,
      sandboxDir
    });
    assert.equal(result.ok, false);
    assert.equal(result.error_code, 'AGENT_OUTPUT_MISSING');
    assert.ok(updates.some((job) => job.agent_steps?.some((step) => step.agent_id === 'vy' && step.status === 'failed')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

