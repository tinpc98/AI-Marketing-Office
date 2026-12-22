import { readStaffSkills } from '../services/v1Reader.js';

function classifyStaffStatus(eventsForStaff) {
  if (!eventsForStaff || eventsForStaff.length === 0) {
    return { code: 'no_tasks', label: 'Chưa có nhiệm vụ' };
  }
  const latest = eventsForStaff[eventsForStaff.length - 1];
  switch (latest.status) {
    case 'pending':
      return { code: 'pending', label: 'Chờ thực hiện' };
    case 'running':
      return { code: 'running_in_log', label: 'Đang thực hiện theo nhật ký' };
    case 'completed':
      return { code: 'completed', label: 'Hoàn thành' };
    case 'failed':
      return { code: 'failed', label: 'Thất bại' };
    case 'skipped':
      return { code: 'skipped', label: 'Bỏ qua' };
    default:
      return { code: 'unknown', label: 'Không xác định trạng thái hiện tại' };
  }
}

export class AgentRegistry {
  constructor(workspaceRoot) {
    this.workspaceRoot = workspaceRoot;
  }

  getStaffRoster(state) {
    const skills = readStaffSkills(this.workspaceRoot);
    const events = state.activity_events ?? [];
    const jobs = state.jobs ?? [];

    return skills.map((member) => {
      const myEvents = events.filter(
        (ev) => ev.role === member.skill_name || (typeof ev.staff === 'string' && ev.staff.startsWith(member.name))
      );

      const latestByTask = new Map();
      for (const ev of myEvents) {
        latestByTask.set(`${ev.run_id}::${ev.task_id}`, ev);
      }
      const taskSnapshots = [...latestByTask.values()];
      const completedCount = taskSnapshots.filter((e) => e.status === 'completed').length;
      const failedCount = taskSnapshots.filter((e) => e.status === 'failed').length;
      const skippedCount = taskSnapshots.filter((e) => e.status === 'skipped').length;
      const latestEvent = myEvents.length > 0 ? myEvents[myEvents.length - 1] : null;
      const createdFiles = [...new Set(myEvents.flatMap((e) => (Array.isArray(e.outputs) ? e.outputs : [])))];

      let startedAt = null;
      let endedAt = null;
      let executionModeLabel = 'Chưa có lượt chạy';
      let hasIndependentSubagentProof = false;

      if (latestEvent) {
        const taskEvents = myEvents.filter(
          (e) => e.run_id === latestEvent.run_id && e.task_id === latestEvent.task_id
        );
        const startEv = taskEvents.find((e) => e.status === 'running' || e.status === 'pending') ?? taskEvents[0];
        const endEv = [...taskEvents].reverse().find((e) => ['completed', 'failed', 'skipped'].includes(e.status));
        startedAt = startEv?.timestamp ?? null;
        endedAt = endEv?.timestamp ?? null;

        const withConvId = [...taskEvents].reverse().find((e) => Boolean(e.agent_conversation_id));
        if (withConvId) {
          hasIndependentSubagentProof = true;
          executionModeLabel = `Subagent độc lập (${withConvId.agent_conversation_id.slice(0, 8)})`;
        } else if (latestEvent.execution_mode === 'coordinator') {
          executionModeLabel = 'Điều phối viên chính (Coordinator)';
        } else {
          executionModeLabel = 'Chế độ tuần tự theo Skills';
        }
      }

      const linkedJob = latestEvent
        ? jobs.find((j) => j.run_id === latestEvent.run_id) ?? null
        : null;

      return {
        ...member,
        status_info: classifyStaffStatus(myEvents),
        latest_task: latestEvent,
        started_at: startedAt,
        ended_at: endedAt,
        latest_error: latestEvent?.error ?? null,
        execution_mode_label: executionModeLabel,
        has_independent_subagent_proof: hasIndependentSubagentProof,
        latest_job_id: linkedJob?.job_id ?? null,
        completed_count: completedCount,
        failed_count: failedCount,
        skipped_count: skippedCount,
        total_events: myEvents.length,
        created_files: createdFiles,
        history: [...myEvents].reverse()
      };
    });
  }
}
