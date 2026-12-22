/**
 * Recovers interrupted AI jobs after a server restart.
 * Never auto-resumes unfinished runs without explicit user confirmation.
 */
export async function recoverInterruptedJobs(repository, executionLogService) {
  const state = await repository.getState();
  const jobs = state.jobs ?? [];
  let recoveredCount = 0;

  const updated = jobs.map((job) => {
    if (job.status === 'running' || job.status === 'queued') {
      recoveredCount += 1;
      return {
        ...job,
        status: 'interrupted',
        interrupted_at: new Date().toISOString(),
        error: 'Máy chủ khởi động lại khi tác vụ đang chờ hoặc đang chạy; cần người dùng xác nhận chạy lại.'
      };
    }
    return job;
  });

  if (recoveredCount > 0) {
    await repository.saveState({ ...state, jobs: updated }, state._revision);
    for (const j of updated) {
      if (j.status === 'interrupted') {
        await executionLogService?.appendJobLog(j.job_id, {
          level: 'warn',
          message: 'Khôi phục sau restart: tác vụ được chuyển sang trạng thái interrupted.'
        });
      }
    }
  }

  return recoveredCount;
}
