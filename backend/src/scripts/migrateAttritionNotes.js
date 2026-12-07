/**
 * @file migrateAttritionNotes.js
 * @description One-off: copy legacy AttritionScore.notes[] into RetentionAction documents (source 'legacy_note'),
 * then clear the migrated notes from the score so the legacy notes API doesn't show them twice.
 * Safe to run again: each note is upserted on (employeeId, source, note, createdAt).
 *
 * Usage (from backend/): node src/scripts/migrateAttritionNotes.js [--dry-run]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { AttritionScore } from '../models/attritionScore.model.js';
import { RetentionAction, RETENTION_ACTION_TYPES } from '../models/retentionAction.model.js';

export const migrateAttritionNotes = async ({ dryRun = false } = {}) => {
  const scores = await AttritionScore.find({ 'notes.0': { $exists: true } }).select('employeeId departmentId riskScore notes').lean();
  const now = Date.now();
  let migrated = 0;
  for (const s of scores) {
    for (const n of s.notes) {
      const createdAt = n.createdAt || n._id?.getTimestamp?.() || s._id.getTimestamp();
      const open = n.followUpDate && new Date(n.followUpDate).getTime() > now;
      if (!dryRun) {
        await RetentionAction.collection.updateOne(
          { employeeId: s.employeeId, source: 'legacy_note', note: n.note, createdAt },
          {
            $setOnInsert: {
              departmentId: s.departmentId || null,
              scoreId: s._id,
              type: RETENTION_ACTION_TYPES.includes(n.actionTaken) ? n.actionTaken : 'Other',
              ownerId: n.authorId || null,
              dueDate: n.followUpDate || null,
              status: open ? 'open' : 'done',
              outcome: open ? '' : 'Recorded before retention actions existed',
              completedAt: open ? null : createdAt,
              riskAtCreation: null,
              createdBy: n.authorId || null,
              lastReminderAt: null,
              updatedAt: new Date()
            }
          },
          { upsert: true }
        );
        await AttritionScore.updateOne({ _id: s._id }, { $set: { notes: [] } });
      }
      migrated++;
    }
  }
  return { scores: scores.length, notes: migrated, dryRun };
};

if (process.argv[1]?.endsWith('migrateAttritionNotes.js')) {
  const dryRun = process.argv.includes('--dry-run');
  try {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
    console.log(await migrateAttritionNotes({ dryRun }));
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  }
}
