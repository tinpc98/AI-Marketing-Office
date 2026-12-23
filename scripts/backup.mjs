import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackup, parseCliArgs, pruneBackups } from './backup-core.mjs';

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    const workspaceRoot = path.resolve(args.root || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
    const dataDir = path.resolve(args['data-dir'] || process.env.DATA_DIR || path.join(workspaceRoot, 'data'));
    const backupDir = args['backup-dir'] || process.env.BACKUP_DIR;
    const result = createBackup({ workspaceRoot, dataDir, backupDir });
    result.pruned_count = pruneBackups(backupDir || path.join(dataDir, 'backups'), args.keep || process.env.BACKUP_RETENTION || 30);
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
