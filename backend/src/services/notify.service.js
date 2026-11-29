/**
 * @file notify.service.js
 * @description Centralized Multi-Channel Alert & Notification Dispatcher (Module M8 / Slice 8.1).
 * 
 * CORE ARCHITECTURAL INVARIANT (THE SINGLE NOTIFY PIPELINE):
 * No other module, controller, or background job in this application creates notification documents
 * or dispatches raw alert emails directly. All system events (leave approved, shift adjusted,
 * payroll generated, profile edited, announcement published, policy acknowledged, grievance reported)
 * MUST call `notify(userIds, payload)`.
 * 
 * PIPELINE WORKFLOW:
 * 1. Normalize and deduplicate recipient User ObjectIds.
 * 2. Resolve module attribution, priority level, and category.
 * 3. Persist notification records in bulk via `Notification.insertMany()`.
 * 4. Emit real-time WebSocket packet (`notification:new`) to recipient's isolated Socket room `user:${id}`.
 * 5. Query user `notificationPrefs` and conditionally queue asynchronous Email or WhatsApp jobs.
 * 6. Return execution summary `{ success, count, notifications }` without blocking caller flow.
 */

import mongoose from 'mongoose';
import { Notification } from '../models/notification.model.js';
import { User } from '../models/user.model.js';
import { emitToUser } from './socket.service.js';
import { queueService } from './queue.service.js';
import { whatsappService } from './whatsapp.service.js';
import { composeWhatsAppMessage } from './template.service.js';
import { resolveNotificationCategory } from '../utils/notificationCategories.js';
import { SettingService } from '../modules/settings/setting.service.js';

// Module mapping for alias normalization across 16 domains
const MODULE_MAP = {
  attendance: 'attendance',
  leave: 'leaves',
  leaves: 'leaves',
  payroll: 'payroll',
  loan: 'loans',
  loans: 'loans',
  expense: 'expenses',
  expenses: 'expenses',
  asset: 'assets',
  assets: 'assets',
  recruitment: 'recruitment',
  candidate: 'recruitment',
  job: 'recruitment',
  ats: 'recruitment',
  project: 'projects',
  projects: 'projects',
  timesheet: 'projects',
  timesheets: 'projects',
  performance: 'performance',
  appraisal: 'performance',
  appraisals: 'performance',
  onboarding: 'lifecycle',
  offboarding: 'lifecycle',
  resignation: 'lifecycle',
  lifecycle: 'lifecycle',
  policy: 'policies',
  policies: 'policies',
  announcement: 'announcements',
  announcements: 'announcements',
  reward: 'rewards',
  rewards: 'rewards',
  kudos: 'rewards',
  celebration: 'rewards',
  feedback: 'feedback',
  grievance: 'feedback',
  chat: 'chat',
  chatbot: 'chat',
  attrition: 'attrition',
  report: 'reports',
  reports: 'reports',
  setting: 'settings',
  settings: 'settings',
  employee: 'employees',
  employees: 'employees',
  system: 'system',
  security: 'system'
};


// Phase 41: Real-time RTK Query tag mapping for automated client cache synchronization
const MODULE_TAGS_MAP = {
  attendance: ['Attendance', 'Team', 'WFH', 'Correction', 'AttendanceLock'],
  leaves: ['Leave', 'LeaveType', 'Attendance'],
  payroll: ['Payroll'],
  loans: ['Loan', 'Loans'],
  expenses: ['Expenses'],
  assets: ['Assets', 'Asset', 'AssetRequests'],
  recruitment: ['Candidates', 'Candidate', 'Jobs', 'Job'],
  projects: ['Projects', 'Timesheets'],
  performance: ['Reviews', 'ReviewCycles'],
  lifecycle: ['Checklists', 'Resignations', 'ExitInterviews'],
  policies: ['Policies', 'PolicyDoc'],
  announcements: ['Announcement'],
  rewards: ['Awards', 'Kudos', 'Celebrations'],
  feedback: ['Feedback'],
  settings: ['Settings'],
  employees: ['Employee', 'Users', 'Departments', 'Designations', 'OrgChart']
};

/**
 * Dispatch multi-channel notification to one or more users
 * 
 * @param {string|import('mongoose').Types.ObjectId|Array<string|import('mongoose').Types.ObjectId>} userIds - Single user ID or array of user IDs
 * @param {Object} payload - Notification data
 * @param {string} [payload.type='system'] - Category domain
 * @param {string} [payload.module] - Explicit source module (e.g. 'leaves', 'payroll', 'attendance', 'policies')
 * @param {string} [payload.priority='normal'] - Priority level ('low', 'normal', 'high', 'urgent')
 * @param {string} payload.title - Concise notification headline
 * @param {string} payload.body - Detailed message body
 * @param {string} [payload.link=null] - Internal route link to navigate on click
 * @param {Object} [payload.metadata={}] - Arbitrary contextual metadata
 * @param {Array<string>} [payload.channels=['inApp']] - Target channels to evaluate (e.g. ['inApp', 'email', 'whatsapp'])
 * @returns {Promise<{ success: boolean, count: number, notifications: Array<Object> }>}
 */
export const notify = async (userIds, payload) => {
  try {
    if (!userIds || (Array.isArray(userIds) && userIds.length === 0)) {
      return { success: false, count: 0, notifications: [] };
    }

    // Support polymorphic invocation: notify({ userId, title, message/body, type, module, priority, link })
    let targetRecipients = userIds;
    let targetPayload = payload || {};

    if (
      userIds &&
      typeof userIds === 'object' &&
      !Array.isArray(userIds) &&
      !(userIds instanceof mongoose.Types.ObjectId) &&
      (userIds.title || userIds.body || userIds.message || userIds.userId || userIds.recipients)
    ) {
      targetPayload = { ...userIds, ...(payload || {}) };
      targetRecipients = userIds.userId || userIds.recipients || userIds.userIds || userIds.recipient;
    }

    if (!targetRecipients || (Array.isArray(targetRecipients) && targetRecipients.length === 0)) {
      return { success: false, count: 0, notifications: [] };
    }

    // Recursive and resilient ID extractor
    const extractId = (val) => {
      if (!val) return null;
      if (typeof val === 'string') return val;
      if (val instanceof mongoose.Types.ObjectId) return val.toString();
      if (val._id) return extractId(val._id);
      if (val.id) return extractId(val.id);
      if (val.userId) return extractId(val.userId);
      if (typeof val.toString === 'function' && typeof val !== 'object') return val.toString();
      return null;
    };

    // 1. Normalize and deduplicate recipient IDs
    const rawList = Array.isArray(targetRecipients) ? targetRecipients : [targetRecipients];
    const uniqueIds = Array.from(
      new Set(
        rawList
          .map(extractId)
          .filter(Boolean)
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    );

    if (uniqueIds.length === 0) {
      return { success: false, count: 0, notifications: [] };
    }

    const {
      type = 'system',
      module: rawModule,
      priority: rawPriority = 'normal',
      title,
      body = targetPayload.message,
      link = null,
      metadata = {},
      channels = ['inApp', 'email', 'whatsapp'],
      emailTemplate = null // optional { key, vars } → Settings → Template Studio
    } = targetPayload;

    const normalizedType = MODULE_MAP[type?.toLowerCase()] || type?.toLowerCase() || 'system';
    const normalizedModule = MODULE_MAP[(rawModule || normalizedType)?.toLowerCase()] || 'system';
    const normalizedPriority = ['low', 'normal', 'high', 'urgent'].includes(rawPriority?.toLowerCase())
      ? rawPriority.toLowerCase()
      : 'normal';

    if (!title || !body) {
      throw new Error('Notification requires both title and body content');
    }

    // Preference category shared by the admin matrix and each user's own preferences
    const category = resolveNotificationCategory(rawModule, type, normalizedModule, normalizedType);

    // 2. Resolve Admin Channel Configuration (System-wide method selection)
    let adminChannels = { inApp: true, email: true, whatsapp: false };
    try {
      if (typeof SettingService?.getSetting === 'function') {
        const adminNotifSetting = await SettingService.getSetting('notifications');
        if (adminNotifSetting) {
          const globalChannels = adminNotifSetting.channels || { inApp: true, email: true, whatsapp: false };

          let targetConfig = null;
          if (category === 'announcement' && adminNotifSetting.announcements) {
            targetConfig = adminNotifSetting.announcements;
          } else if (category && adminNotifSetting.categories?.[category]) {
            targetConfig = adminNotifSetting.categories[category];
          }

          adminChannels = {
            inApp: globalChannels.inApp !== false && (targetConfig ? targetConfig.inApp !== false : true),
            email: globalChannels.email !== false && (targetConfig ? targetConfig.email !== false : true),
            whatsapp: globalChannels.whatsapp === true && (targetConfig ? targetConfig.whatsapp === true : true)
          };
        }
      }
    } catch {
      // Graceful fallback to default channels if settings lookup is unavailable
    }

    const effectiveInApp = channels.includes('inApp') && adminChannels.inApp === true;
    const effectiveEmail = channels.includes('email') && adminChannels.email === true;
    const effectiveWhatsapp = channels.includes('whatsapp') && adminChannels.whatsapp === true;

    // Recipients' own channel preferences (Notifications → Preferences page)
    let users = [];
    if (effectiveInApp || effectiveEmail || effectiveWhatsapp) {
      try {
        const userQuery = User.find(
          { _id: { $in: uniqueIds } },
          'name email phone notificationPrefs employeeId'
        );
        if (typeof userQuery.populate === 'function') {
          userQuery.populate('employeeId', 'name phone');
        }
        users = (await userQuery.lean()) || [];
      } catch (prefErr) {
        console.warn(`[notify.service] User preferences lookup warning: ${prefErr.message}`);
      }
    }
    const prefsOf = (u) => (category && u?.notificationPrefs?.[category]) || {};
    const userById = new Map(users.map((u) => [u._id.toString(), u]));

    // 3. In-App Notification Storage & Real-Time WebSocket Emission
    let savedNotifications = [];
    // Unknown users keep receiving (no prefs to honour); a user who switched in-app off is skipped
    const inAppIds = uniqueIds.filter((uid) => prefsOf(userById.get(uid)).inApp !== false);
    if (effectiveInApp && inAppIds.length > 0) {
      const documentsToInsert = inAppIds.map((uid) => ({
        userId: new mongoose.Types.ObjectId(uid),
        type: normalizedType,
        module: normalizedModule,
        priority: normalizedPriority,
        title: title.trim(),
        body: body.trim(),
        link: link ? link.trim() : null,
        isRead: false,
        isArchived: false,
        metadata: metadata || {}
      }));

      savedNotifications = await Notification.insertMany(documentsToInsert);

      for (const notif of savedNotifications) {
        try {
          emitToUser(notif.userId, 'notification:new', {
            _id: notif._id,
            userId: notif.userId,
            type: notif.type,
            module: notif.module,
            priority: notif.priority,
            title: notif.title,
            body: notif.body,
            link: notif.link,
            isRead: notif.isRead,
            isArchived: notif.isArchived,
            createdAt: notif.createdAt,
            metadata: notif.metadata
          });

          // Phase 41: Dispatch real-time cache invalidation for the target user's active UI view
          const moduleTags = MODULE_TAGS_MAP[notif.module] || [];
          emitToUser(notif.userId, 'cache:invalidate', {
            tags: ['Notification', 'NotificationCounts', ...moduleTags],
            timestamp: Date.now()
          });
        } catch (socketErr) {
          console.warn(`[notify.service] Socket emission failed for user ${notif.userId}: ${socketErr.message}`);
        }
      }
    }

    // 4. Asynchronous Email & WhatsApp Delivery
    if (effectiveEmail || effectiveWhatsapp) {
      for (const u of users) {
        const prefs = prefsOf(u);

        const employeeName = u.employeeId?.name || u.name || 'Team Member';
        const employeePhone = u.employeeId?.phone || u.phone;

        // Email Channel Dispatch
        if (effectiveEmail && prefs.email !== false && u.email) {
          queueService.addNotificationEmailJob({
            to: u.email,
            employeeName,
            actionTitle: title,
            details: body,
            link,
            emailTemplate
          }).catch((qErr) => {
            console.warn(`[notify.service] Email job queueing error for ${u.email}: ${qErr.message}`);
          });
        }

        // WhatsApp Channel Dispatch
        // WhatsApp is opt-in per category (the preferences page defaults it OFF), unlike in-app/email
        if (effectiveWhatsapp && prefs.whatsapp === true && employeePhone) {
          // Settings → Template Studio ("whatsappAlert") wording
          composeWhatsAppMessage({ name: employeeName, title, details: body })
            .then((message) => whatsappService.sendWhatsAppMessage({ to: employeePhone, message }))
            .catch((wErr) => {
              console.warn(`[notify.service] WhatsApp dispatch error for ${employeePhone}: ${wErr.message}`);
            });
        }
      }
    }

    return {
      success: true,
      count: savedNotifications.length,
      notifications: savedNotifications
    };
  } catch (error) {
    console.error(`[notify.service] Notification dispatch failed: ${error.message}`);
    throw error;
  }
};

/**
 * Retrieve unread notification counts aggregated by module and navigation routes
 * @param {string|import('mongoose').Types.ObjectId} userId 
 * @returns {Promise<{ totalUnread: number, byModule: Record<string, number>, byRoute: Record<string, number> }>}
 */
export const getModuleUnreadCounts = async (userId) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return { totalUnread: 0, byModule: {}, byRoute: {} };
  }

  const uId = new mongoose.Types.ObjectId(userId);

  const [moduleStats, routeStats, totalUnread] = await Promise.all([
    Notification.aggregate([
      { $match: { userId: uId, isArchived: { $ne: true }, isRead: false } },
      { $group: { _id: '$module', count: { $sum: 1 } } }
    ]),
    Notification.aggregate([
      { $match: { userId: uId, isArchived: { $ne: true }, isRead: false, link: { $ne: null } } },
      { $group: { _id: '$link', count: { $sum: 1 } } }
    ]),
    Notification.countDocuments({ userId: uId, isArchived: { $ne: true }, isRead: false })
  ]);

  const byModule = {};
  for (const m of moduleStats) {
    if (m._id) byModule[m._id] = m.count;
  }

  const byRoute = {};
  for (const r of routeStats) {
    if (r._id) byRoute[r._id] = r.count;
  }

  return {
    totalUnread,
    byModule,
    byRoute
  };
};
