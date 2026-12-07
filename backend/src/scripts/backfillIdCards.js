/**
 * @file backfillIdCards.js
 * @description One-off: create the stored v1 ID card for every current employee that has none yet,
 * so the HR renewals list is complete straight away (cards are otherwise created on first view).
 * v1 keeps today's dates (joining date + validity), so already-expired cards show as Expired.
 * Safe to run again: employees with a live card are skipped.
 *
 * Usage (from backend/): node src/scripts/backfillIdCards.js [--dry-run]
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { IdCard } from '../models/idCard.model.js';
import { ensureActiveCard, cardState } from '../modules/employees/idCard.service.js';

export const backfillIdCards = async ({ dryRun = false } = {}) => {
  const employees = await Employee.find({
    isDeleted: { $ne: true },
    status: { $in: ['Active', 'Probation', 'Notice', 'Suspended'] }
  }).select('name employeeCode joiningDate createdAt status isDeleted');
  const withCard = new Set((await IdCard.distinct('employeeId', { status: 'active' })).map(String));
  const counts = { valid: 0, expiring: 0, expired: 0, revoked: 0 };
  let created = 0;
  for (const e of employees) {
    if (withCard.has(String(e._id))) continue;
    created++;
    if (dryRun) continue;
    const card = await ensureActiveCard(e);
    counts[cardState(card, e)]++;
  }
  return { employees: employees.length, alreadyHadCard: withCard.size, created, states: dryRun ? null : counts, dryRun };
};

if (process.argv[1]?.endsWith('backfillIdCards.js')) {
  const dryRun = process.argv.includes('--dry-run');
  try {
    await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
    console.log(await backfillIdCards({ dryRun }));
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Backfill failed:', err.message);
    process.exit(1);
  }
}
