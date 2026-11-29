/**
 * Restore a Settings → Disaster Recovery archive into a MongoDB database.
 *
 *   npm run backup:restore -- <archive.json> [--into <dbName>] [--force]
 *
 * Default target is a NEW database (hrm_restored_YYYYMMDD) so the live data is never touched;
 * inspect it, then point MONGO_URI at it (or re-run with --into <liveDb> --force).
 */
import path from 'path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { restoreArchive } from '../jobs/backup.job.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--into');
const into = args.includes('--into') ? args[args.indexOf('--into') + 1] : null;
const force = args.includes('--force');

if (!file) {
  console.error('Usage: npm run backup:restore -- <archive.json> [--into <dbName>] [--force]');
  process.exit(1);
}

const target = into || `hrm_restored_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

const run = async () => {
  await mongoose.connect(env.MONGO_URI);
  try {
    const result = await restoreArchive(path.resolve(file), mongoose.connection.useDb(target), { force });
    console.log(`Restored ${result.collections} collections into "${result.database}":`);
    for (const [name, count] of Object.entries(result.restored)) console.log(`  ${name}: ${count}`);
  } finally {
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error(`Restore failed: ${err.message}`);
  process.exit(1);
});
