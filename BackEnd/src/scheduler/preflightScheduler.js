import path from 'node:path';
import { JsonMarketingRepository } from '../repositories/JsonMarketingRepository.js';
import { dryRunPublication } from '../publishing/publicationService.js';

export async function runScheduledPreflight({ workspaceRoot, dataDir, repository, now = new Date() } = {}) {
  const root = path.resolve(workspaceRoot);
  const resolvedDataDir = path.resolve(dataDir || path.join(root, 'data'));
  const repo = repository || new JsonMarketingRepository(resolvedDataDir);
  const state = repository ? await repo.getState() : repo.readCurrentState();
  const result = await dryRunPublication({
    state,
    workspaceRoot: root,
    dataDir: resolvedDataDir,
    now
  });
  return {
    mode: result.mode,
    live_publish_enabled: result.live_publish_enabled,
    background_scheduler_enabled: result.background_scheduler_enabled,
    checked_at: result.checked_at,
    due_count: result.due_count,
    future_count: result.future_count,
    checked_count: result.checked_count,
    eligible_count: result.items.filter((item) => item.content_eligible).length,
    blocked_count: result.items.filter((item) => !item.content_eligible).length,
    published_count: result.published_count,
    network_requests: result.network_requests
  };
}

export function startPreflightScheduler({
  workspaceRoot,
  dataDir,
  intervalMs = 60_000,
  onResult = (result) => console.log(JSON.stringify({ event: 'scheduler_preflight', ...result })),
  onError = (error) => console.error(JSON.stringify({ event: 'scheduler_preflight_error', error: error.message }))
} = {}) {
  let stopped = false;
  let timer;
  const run = async () => {
    try {
      onResult(await runScheduledPreflight({ workspaceRoot, dataDir }));
    } catch (error) {
      onError(error);
    } finally {
      if (!stopped) timer = setTimeout(run, Math.max(5000, intervalMs));
    }
  };
  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
