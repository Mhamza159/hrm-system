/**
 * @file idCardExpiry.job.js
 * @description Daily 09:00 PKT: ID card expiry reminders (30 days, 7 days, on expiry), each sent once per card.
 */

import cron from 'node-cron';
import { runExpiryReminders } from '../modules/employees/idCard.service.js';

export const runIdCardExpiryJob = async () => {
  try {
    const result = await runExpiryReminders();
    if (result.sent > 0) console.log(`⏰ [CRON] ID card expiry: ${result.sent} reminder(s) sent.`);
    return result;
  } catch (error) {
    console.error('❌ [CRON Error] ID card expiry job failed:', error.message);
    return { sent: 0, error: error.message };
  }
};

export const initIdCardExpiryJob = () => {
  cron.schedule('0 9 * * *', runIdCardExpiryJob, { timezone: 'Asia/Karachi' });
  console.log('📅 [CRON] ID card expiry job registered (daily 09:00 PKT).');
};
