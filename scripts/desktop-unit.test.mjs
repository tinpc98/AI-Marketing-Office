import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from '../desktop/storage.mjs';
import { CodexCLIProvider } from '../BackEnd/src/providers/CodexCLIProvider.js';

test('Desktop migrations keep older fields, preserve approval history and reject unknown formats', () => {
  const old = { schema_version: '2.0', posts: [{ approved_hash: 'sample', scheduled_at: '2030-12-10' }], custom: 8 };
  const current = migrate(old);
  assert.deepEqual(current.posts, old.posts);
  assert.equal(current.schema_version, '3.0');
  assert.equal(current.custom, 8);
  assert.deepEqual(current.content_feedback, []);
  assert.deepEqual(migrate(current), current);
  assert.throws(() => migrate({ ...old, schema_version: '4.0' }));
  assert.throws(() => migrate({ ...old, posts: null }));
  assert.throws(() => migrate(null));
});

test('Desktop Codex probe refuses incompatible executables even with valid ChatGPT login', async () => {
  const provider = new CodexCLIProvider({
    verifyExec: true,
    resolveCodexEntry: () => ({ executable: 'test', prefixArgs: [] }),
    runProbe: async (_exe, args) => ({
      code: 0, stderr: '', stdout: args.includes('login') ? 'Logged in using ChatGPT' : 'test'
    }),
    spawnProcess: () => assert.fail('Must not run a job')
  });
  const result = await provider.executeJob({});
  assert.equal(result.error_code, 'CODEX_INCOMPATIBLE');
  provider.runProbe = async (_exe, args) => ({
    code: 0, stderr: '', stdout: args.includes('login') ? 'Logged in using ChatGPT'
      : '--sandbox workspace-write --skip-git-repo-check --ephemeral --cd --json --output-last-message'
  });
  assert.equal((await provider.checkHealth()).ready, true);
});
