/**
 * @file backup.job.js
 * @description Database backup (daily cron + manual trigger), integrity check and restore.
 *
 * - Scope: every collection in the connected MongoDB database (not just registered models).
 * - Format: MongoDB Extended JSON (canonical) so ObjectId / Date / Decimal types survive a restore.
 *   v1 archives (plain JSON, ids as strings) can be inspected but not restored.
 * - Storage: BACKUP_DIR env var, default <backend>/backups on the app server. 30-day retention.
 * - Not included: uploaded files (Cloudinary / local uploads folder) — those live outside MongoDB.
 */

import fs from 'fs';
import path from 'path';
import cron from 'node-cron';
import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';

const { EJSON } = mongoose.mongo.BSON;

const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), 'backups'));
const RETENTION_DAYS = 30;
const FORMAT_VERSION = '2.0.0';
const SCHEDULE_LABEL = 'Daily at 12:00 AM (PKT)';
const isBackupFile = (f) => f.startsWith('backup-hrm-') && f.endsWith('.json');

let backupInProgress = false;

const ensureBackupDir = () => {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
};

/**
 * Export every collection of the connected database into one EJSON archive
 * @returns {Promise<Object>}
 */
export const executeBackup = async () => {
  if (backupInProgress) {
    throw new ApiError(409, 'A backup is already running. Please wait for it to finish.');
  }
  backupInProgress = true;
  try {
    ensureBackupDir();
    const db = mongoose.connection.db;
    if (!db) throw new ApiError(503, 'Database is not connected');

    const names = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((n) => !n.startsWith('system.'))
      .sort();

    const data = {};
    const counts = {};
    for (const name of names) {
      data[name] = await db.collection(name).find({}).toArray();
      counts[name] = data[name].length;
    }

    const createdAt = new Date().toISOString();
    const filename = `backup-hrm-${createdAt.replace(/[:.]/g, '-')}.json`;
    const filePath = path.join(BACKUP_DIR, filename);
    const payload = {
      format: 'hrm-backup',
      version: FORMAT_VERSION,
      createdAt,
      database: mongoose.connection.name,
      collectionsCount: names.length,
      counts,
      data
    };

    // Write to a temp name first so a crash never leaves a half-written archive in the list
    fs.writeFileSync(`${filePath}.tmp`, EJSON.stringify(payload, { relaxed: false }), 'utf-8');
    fs.renameSync(`${filePath}.tmp`, filePath);

    cleanOldBackups();

    return {
      filename,
      sizeBytes: fs.statSync(filePath).size,
      collectionsCount: names.length,
      totalRecords: Object.values(counts).reduce((a, b) => a + b, 0),
      timestamp: createdAt,
      status: 'success'
    };
  } finally {
    backupInProgress = false;
  }
};

/**
 * Storage status for the Settings → Disaster Recovery cards
 * @returns {Object}
 */
export const getBackupStatus = () => {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR).filter(isBackupFile).sort().reverse();
  const base = { totalBackups: files.length, retentionDays: RETENTION_DAYS, schedule: SCHEDULE_LABEL, storagePath: BACKUP_DIR };

  if (files.length === 0) {
    return { ...base, lastBackup: null, health: 'no_backups_found' };
  }

  const stats = fs.statSync(path.join(BACKUP_DIR, files[0]));
  // The nightly job should keep the newest archive under ~a day old
  const stale = Date.now() - stats.mtimeMs > 26 * 60 * 60 * 1000;
  return {
    ...base,
    lastBackup: { filename: files[0], sizeBytes: stats.size, timestamp: stats.mtime.toISOString() },
    health: stale ? 'stale' : 'healthy'
  };
};

/**
 * @returns {Array<Object>}
 */
export const listBackups = () => {
  ensureBackupDir();
  return fs
    .readdirSync(BACKUP_DIR)
    .filter(isBackupFile)
    .sort()
    .reverse()
    .map((filename) => {
      const stats = fs.statSync(path.join(BACKUP_DIR, filename));
      return {
        filename,
        sizeBytes: stats.size,
        createdAt: stats.birthtime?.toISOString() || stats.mtime.toISOString(),
        updatedAt: stats.mtime.toISOString()
      };
    });
};

/**
 * Validate the name (no path traversal) and return the archive's absolute path
 * @param {string} filename
 * @returns {string}
 */
export const getBackupFilePath = (filename) => {
  ensureBackupDir();
  const cleanFilename = path.basename(String(filename || ''));
  if (!isBackupFile(cleanFilename)) {
    throw new Error('Invalid backup archive filename');
  }
  const fullPath = path.join(BACKUP_DIR, cleanFilename);
  if (!fs.existsSync(fullPath)) {
    throw new Error('Backup archive does not exist');
  }
  return fullPath;
};

const readArchive = (fullPath) => {
  const parsed = EJSON.parse(fs.readFileSync(fullPath, 'utf-8'), { relaxed: false });
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('Corrupted backup archive structure: missing data payload');
  }
  return parsed;
};

/**
 * Non-destructive check: the archive parses and every collection holds the number of
 * documents recorded when it was written.
 * @param {string} filename
 * @returns {Object}
 */
export const verifyBackupArchiveIntegrity = (filename) => {
  const fullPath = getBackupFilePath(filename);
  const parsed = readArchive(fullPath);

  const collections = Object.keys(parsed.data);
  let totalRecords = 0;
  const mismatched = [];
  for (const col of collections) {
    const docs = parsed.data[col];
    if (!Array.isArray(docs)) throw new Error(`Collection "${col}" is not a document list`);
    totalRecords += docs.length;
    // Canonical EJSON parses ints as Int32 wrappers, so compare numerically
    if (parsed.counts && Number(parsed.counts[col]) !== docs.length) mismatched.push(col);
  }
  if (mismatched.length) {
    throw new Error(`Document counts do not match the manifest for: ${mismatched.join(', ')}`);
  }

  const restorable = parsed.version === FORMAT_VERSION;
  return {
    filename: path.basename(fullPath),
    isValid: true,
    version: parsed.version || '1.0.0',
    restorable,
    database: parsed.database || 'unknown',
    modelsCount: parsed.modelsCount || collections.length,
    collectionsCount: collections.length,
    totalRecords,
    countsVerified: Boolean(parsed.counts),
    createdAt: parsed.createdAt || fs.statSync(fullPath).mtime.toISOString()
  };
};

/**
 * Restore an archive into the database behind `conn` (used by scripts/restoreBackup.js).
 * Refuses a database that already holds data unless `force` (then each restored collection is replaced).
 * @param {string} fullPath
 * @param {import('mongoose').Connection} conn
 * @param {{ force?: boolean }} [options]
 */
export const restoreArchive = async (fullPath, conn, { force = false } = {}) => {
  const parsed = readArchive(fullPath);
  if (parsed.version !== FORMAT_VERSION) {
    throw new Error(
      `Archive format ${parsed.version || '1.0.0'} stores ids as plain text and cannot be restored safely. Use a backup created after the v${FORMAT_VERSION} upgrade.`
    );
  }

  const db = conn.db;
  const existing = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  const nonEmpty = [];
  for (const name of existing) {
    if (!name.startsWith('system.') && (await db.collection(name).estimatedDocumentCount()) > 0) nonEmpty.push(name);
  }
  if (nonEmpty.length && !force) {
    throw new Error(`Target database "${db.databaseName}" already has data (${nonEmpty.length} collections). Pass --force to replace it.`);
  }

  const restored = {};
  for (const [name, docs] of Object.entries(parsed.data)) {
    const col = db.collection(name);
    if (existing.includes(name)) await col.deleteMany({});
    for (let i = 0; i < docs.length; i += 1000) {
      await col.insertMany(docs.slice(i, i + 1000), { ordered: false });
    }
    restored[name] = docs.length;
  }
  return { database: db.databaseName, collections: Object.keys(restored).length, restored };
};

/** Purge archives older than RETENTION_DAYS (only our own files, never other content in the folder) */
const cleanOldBackups = () => {
  try {
    ensureBackupDir();
    const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
    for (const file of fs.readdirSync(BACKUP_DIR).filter(isBackupFile)) {
      const fullPath = path.join(BACKUP_DIR, file);
      if (fs.statSync(fullPath).mtimeMs < cutoff) fs.unlinkSync(fullPath);
    }
  } catch (error) {
    console.error('Backup retention cleanup warning:', error.message);
  }
};

/** Nightly automatic backup (registered from server.js) */
export const initBackupJob = () => {
  cron.schedule(
    '0 0 * * *',
    async () => {
      try {
        const result = await executeBackup();
        console.log(`💾 [CRON] Database backup created: ${result.filename} (${result.totalRecords} records)`);
      } catch (error) {
        console.error('💾 [CRON] Database backup failed:', error.message);
      }
    },
    { timezone: 'Asia/Karachi' }
  );
  console.log('💾 [CRON] Daily database backup job registered (00:00 PKT daily).');
};
