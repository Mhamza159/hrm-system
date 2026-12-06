/**
 * @file grantChatbotToManagers.js
 * @description One-off: gives the Department Manager role the chatbot.use permission (own scope),
 * matching roles.seed.js. Safe to run again: it does nothing when the permission is already there.
 *
 * Usage (from backend/): node src/scripts/grantChatbotToManagers.js
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { Role } from '../models/role.model.js';

const PERMISSION = { action: 'chatbot.use', subject: 'Chatbot', scope: 'own' };

const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI || process.env.MONGO_URI);
  const res = await Role.updateOne(
    { name: 'Department Manager', 'permissions.action': { $ne: PERMISSION.action } },
    { $push: { permissions: PERMISSION } }
  );
  console.log(res.modifiedCount ? 'Department Manager can now use the HR assistant.' : 'Nothing to do: permission already present (or role missing).');
  await mongoose.disconnect();
};

main().catch(async (err) => {
  console.error('Failed:', err.message);
  await mongoose.disconnect();
  process.exit(1);
});
