import path from 'node:path';
import { CodexCLIProvider } from '../BackEnd/src/providers/CodexCLIProvider.js';

export function createDesktopCodexProvider(workspaceRoot, overrides = {}) {
  return new CodexCLIProvider({
    ...overrides,
    verifyExec: true,
    settingsPath: path.join(workspaceRoot, 'data', 'codex-provider-settings.json')
  });
}
