/**
 * @file backfillUserNames.js
 * @description One-off: copy each employee's name onto their login account where the account has no name.
 * Screens that populate User.name (comment authors, activity, approvers, reviewers) render blank otherwise.
 * Only empty names are filled; nothing else is touched. Safe to run again.
 *
 * Usage (from backend/): node src/scripts/backfillUserNames.js
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Employee } from '../models/employee.model.js';
import { User } from '../models/user.model.js';

const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const emps = await Employee.find({ userId: { $ne: null }, name: { $nin: [null, ''] } }).select('name userId').lean();
  let updated = 0;
  for (const e of emps) {
    const r = await User.collection.updateOne(
      { _id: e.userId, $or: [{ name: '' }, { name: null }, { name: { $exists: false } }] },
      { $set: { name: e.name } }
    );
    updated += r.modifiedCount;
  }
  console.log({ checked: emps.length, updated });
  await mongoose.disconnect();
};

main().catch(async (err) => {
  console.error('Backfill failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
