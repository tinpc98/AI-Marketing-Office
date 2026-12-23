import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCliArgs, restoreBackup } from './backup-core.mjs';

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const workspaceRoot = path.resolve(args.root || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
    const dataDir = path.resolve(args['data-dir'] || process.env.DATA_DIR || path.join(workspaceRoot, 'data'));
    const result = restoreBackup({
      sourceDir: args.source,
      workspaceRoot,
      dataDir,
      backupDir: args['backup-dir'],
      confirmed: Boolean(args['confirm-restore'])
    });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
