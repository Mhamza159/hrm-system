/**
 * @file notificationCategories.js
 * @description Single source of truth for notification preference categories, shared by
 * Settings → Notifications & Alerts (admin matrix), the per-user preferences page and notify().
 * Keys are singular to match what both settings pages already persist.
 */

export const NOTIFICATION_CATEGORIES = [
  'leave',
  'attendance',
  'payroll',
  'loan',
  'expense',
  'asset',
  'onboarding',
  'performance',
  'project',
  'recruitment',
  'rewards',
  'feedback',
  'chat',
  'security',
  'profile',
  'announcement'
];

// Module/type names used by notify() callers → their preference category
const ALIASES = {
  leaves: 'leave',
  holiday: 'leave',
  loans: 'loan',
  expenses: 'expense',
  assets: 'asset',
  lifecycle: 'onboarding',
  offboarding: 'onboarding',
  resignation: 'onboarding',
  appraisal: 'performance',
  appraisals: 'performance',
  attrition: 'performance',
  projects: 'project',
  timesheet: 'project',
  timesheets: 'project',
  candidate: 'recruitment',
  job: 'recruitment',
  ats: 'recruitment',
  chatbot: 'chat',
  grievance: 'feedback',
  reward: 'rewards',
  kudos: 'rewards',
  birthday: 'rewards',
  anniversary: 'rewards',
  system: 'security',
  auth: 'security',
  employees: 'profile',
  employee: 'profile',
  announcements: 'announcement',
  policies: 'announcement',
  policy: 'announcement'
};

/**
 * First key (explicit module, then type, then normalized names) that maps to a category.
 * @returns {string|null}
 */
export const resolveNotificationCategory = (...keys) => {
  for (const raw of keys) {
    const k = raw?.toString().trim().toLowerCase();
    if (!k) continue;
    if (NOTIFICATION_CATEGORIES.includes(k)) return k;
    if (ALIASES[k]) return ALIASES[k];
  }
  return null;
};
