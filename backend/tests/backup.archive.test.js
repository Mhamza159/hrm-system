import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { Role } from '../src/models/role.model.js';
import { User } from '../src/models/user.model.js';
import { seedRolesAndAdmin } from '../src/seed/roles.seed.js';
import {
  executeBackup,
  verifyBackupArchiveIntegrity,
  getBackupFilePath,
  restoreArchive,
  getBackupStatus
} from '../src/jobs/backup.job.js';

describe('Settings → Disaster Recovery: backup archive round-trip', () => {
  let saToken;
  let restoreDb;

  beforeAll(async () => {
    await mongoose.connect(env.MONGO_URI.replace('hrm_development', 'hrm_test_backup_archive'));
    await seedRolesAndAdmin();
    const sa = await User.findOne({ roles: (await Role.findOne({ name: 'Super Admin' }))._id });
    saToken = jwt.sign({ userId: sa._id.toString(), email: sa.email, roles: ['Super Admin'] }, env.JWT_ACCESS_SECRET, { expiresIn: '1h' });
    // A collection without any Mongoose model must still be backed up
    await mongoose.connection.db.collection('raw_no_model').insertOne({ ref: new mongoose.Types.ObjectId(), at: new Date('2026-01-01') });
  });
  afterAll(async () => {
    await restoreDb?.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  });

  it('backs up every collection and restores it with ObjectId/Date types intact', async () => {
    const result = await executeBackup();
    expect(result.status).toBe('success');

    const report = verifyBackupArchiveIntegrity(result.filename);
    expect(report).toMatchObject({ isValid: true, restorable: true, countsVerified: true, database: 'hrm_test_backup_archive' });
    expect(report.totalRecords).toBe(result.totalRecords);

    restoreDb = mongoose.connection.useDb('hrm_test_backup_restore');
    const out = await restoreArchive(getBackupFilePath(result.filename), restoreDb);
    expect(out.restored.raw_no_model).toBe(1);
    expect(out.restored.users).toBe(await User.countDocuments());

    const raw = await restoreDb.db.collection('raw_no_model').findOne({});
    expect(raw.ref).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(raw.at).toBeInstanceOf(Date);
    const user = await restoreDb.db.collection('users').findOne({});
    expect(user._id).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(user.roles[0]).toBeInstanceOf(mongoose.Types.ObjectId);

    // Never silently overwrite a database that already has data
    await expect(restoreArchive(getBackupFilePath(result.filename), restoreDb)).rejects.toThrow(/already has data/);
    expect(getBackupStatus().health).toBe('healthy');
  });

  it('flags a tampered archive and rejects unsafe filenames', async () => {
    const { filename } = await executeBackup();
    const full = getBackupFilePath(filename);
    const archive = JSON.parse(fs.readFileSync(full, 'utf-8'));
    archive.data.users.pop();
    fs.writeFileSync(full, JSON.stringify(archive));
    expect(() => verifyBackupArchiveIntegrity(filename)).toThrow(/counts do not match/);
    expect(() => getBackupFilePath('../../.env')).toThrow(/Invalid backup archive filename/);
  });

  it('Super Admin can download an archive with a Bearer token', async () => {
    const { filename } = await executeBackup();
    const res = await request(app)
      .get(`/api/v1/settings/backups/${encodeURIComponent(filename)}/download`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain(filename);
    expect((await request(app).get(`/api/v1/settings/backups/${encodeURIComponent(filename)}/download`)).status).toBe(401);
  });
});
