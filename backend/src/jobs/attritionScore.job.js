/**
 * @file attritionScore.job.js
 * @description Attrition (M17) cron jobs: weekly risk scoring (Sunday 00:00 PKT) and daily
 * reminders for retention actions that are due or overdue (09:00 PKT).
 */

import cron from 'node-cron';
import { recalculate, sendActionReminders } from '../modules/attrition/attrition.service.js';

export const runAttritionCalculationJob = async () => {
  try {
    const r = await recalculate();
    console.log(
      `✅ [CRON] Attrition scoring: ${r.evaluatedCount} employees (${r.highRiskCount} High, ${r.mediumRiskCount} Medium, ${r.lowRiskCount} Low, ${r.leavingCount} Leaving), ${r.newAlerts} new alerts.`
    );
    return r;
  } catch (error) {
    console.error('❌ [CRON Error] Attrition scoring failed:', error.message);
    return { evaluatedCount: 0, error: error.message };
  }
};

export const runActionReminderJob = async () => {
  try {
    return await sendActionReminders();
  } catch (error) {
    console.error('❌ [CRON Error] Retention action reminders failed:', error.message);
    return { reminded: 0, error: error.message };
  }
};

export const initAttritionJob = () => {
  cron.schedule('0 0 * * 0', runAttritionCalculationJob, { timezone: 'Asia/Karachi' });
  cron.schedule('0 9 * * *', runActionReminderJob, { timezone: 'Asia/Karachi' });
  console.log('📅 [CRON] Attrition jobs registered (scoring Sundays 00:00, action reminders daily 09:00 PKT).');
};
