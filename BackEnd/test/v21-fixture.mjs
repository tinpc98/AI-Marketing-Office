export function initialRunActivity(runId = 'run-20261210-v1') {
  const people = [
    { staff: 'Minh', role: 'marketing-manager', task_id: 'MKT-FIXTURE-01' },
    { staff: 'Minh', role: 'marketing-manager', task_id: 'MKT-FIXTURE-02' },
    ...['Nam', 'Linh', 'Mai', 'Huy', 'Vy', 'An', 'Nam', 'Linh', 'Mai', 'Huy', 'Vy', 'An', 'Mai']
      .map((staff) => ({ staff, role: staff.toLowerCase(), task_id: 'MKT-FIXTURE-01' }))
  ];
  return people.map((person, index) => ({
    timestamp: `2026-12-10T${String(10 + Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00+07:00`,
    run_id: runId,
    task_id: person.task_id,
    staff: person.staff,
    role: person.role,
    execution_mode: 'coordinator',
    agent_conversation_id: null,
    summary: `Fixture event ${index + 1}`,
    status: 'completed',
    outputs: [],
    error: null
  }));
}
