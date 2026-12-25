import path from 'node:path';
import { ManualPromptProvider } from '../providers/ManualPromptProvider.js';
import { CodexCLIProvider } from '../providers/CodexCLIProvider.js';
import { ExecutionLogService } from './executionLogService.js';
import { AgentRegistry } from '../agents/AgentRegistry.js';
import { TaskDispatcher } from '../agents/TaskDispatcher.js';
import { AgentOrchestrator } from '../agents/AgentOrchestrator.js';
import { JobRunner } from '../jobs/JobRunner.js';
import { JobQueue } from '../jobs/JobQueue.js';
import { recoverInterruptedJobs } from '../jobs/JobRecovery.js';

export async function createAIExecutionService({ workspaceRoot, dataDir, repository, customProviders }) {
  const sandboxesRoot = path.join(dataDir, 'sandboxes');
  const logService = new ExecutionLogService(repository);

  const providers = new Map();
  const manual = new ManualPromptProvider();
  providers.set(manual.id, manual);

  if (customProviders && customProviders.length > 0) {
    for (const p of customProviders) providers.set(p.id, p);
  } else {
    const codex = new CodexCLIProvider({ settingsPath: path.join(dataDir, 'codex-provider-settings.json') });
    providers.set(codex.id, codex);
  }

  const registry = new AgentRegistry(workspaceRoot);
  const dispatcher = new TaskDispatcher({ workspaceRoot, sandboxesRoot });
  const runner = new JobRunner({
    workspaceRoot,
    sandboxesRoot,
    repository,
    providers,
    dispatcher,
    logService
  });
  const queue = new JobQueue({ repository, runner, providers, logService });
  const orchestrator = new AgentOrchestrator({ repository, dispatcher, queue, providers });

  const recoveredCount = await recoverInterruptedJobs(repository, logService);

  async function getProvidersHealth() {
    const list = [];
    for (const p of providers.values()) {
      // Never expose mock provider on real operational health list unless explicitly injected for tests
      if (p.mode === 'mock' && !customProviders) continue;
      list.push(await p.checkHealth());
    }
    return list;
  }

  return {
    providers,
    registry,
    dispatcher,
    runner,
    queue,
    orchestrator,
    logService,
    recoveredCount,
    getProvidersHealth
  };
}
