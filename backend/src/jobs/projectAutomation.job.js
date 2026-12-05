/**
 * @file projectAutomation.job.js
 * @description Hourly Cron Job for M22 Recurring Task Generation & Upcoming Deadline Alerts.
 */

import cron from 'node-cron';
import { generateRecurringTasks } from '../modules/projects/recurringTask.service.js';
import { notifyUpcomingDeadlines, markMissedMilestones } from '../modules/projects/projectNotification.service.js';

export const runProjectAutomationJob = async () => {
  try {
    const recurring = await generateRecurringTasks();
    const deadlines = await notifyUpcomingDeadlines();
    const milestones = await markMissedMilestones();
    return { recurring, deadlines, milestones };
  } catch (error) {
    console.error('❌ [CRON Error] Project Automation Job failed:', error.message);
    return { error: error.message };
  }
};

export const initProjectAutomationJob = () => {
  cron.schedule(
    '0 * * * *',
    async () => {
      await runProjectAutomationJob();
    },
    { timezone: 'Asia/Karachi' }
  );
  console.log('📅 [CRON] Project Automation Job (recurring tasks & deadline alerts) registered (hourly).');
};
