/**
 * @file idCard.service.js
 * @description Employee ID card lifecycle: issue (lazy v1), state, HR renewal, employee renewal
 * requests, the HR renewals list, public QR verification and daily expiry reminders.
 */

import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { IdCard } from '../../models/idCard.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Role } from '../../models/role.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { SettingService } from '../settings/setting.service.js';

const DAY = 24 * 60 * 60 * 1000;
export const EXPIRING_DAYS = 30;
const LIVE_STATUSES = ['Active', 'Probation', 'Notice', 'Suspended'];
const idStr = (v) => String(v?._id || v || '');

const addYears = (date, years) => {
  const d = new Date(date);
  d.setFullYear(d.getFullYear() + years);
  return d;
};

const newToken = () => crypto.randomBytes(24).toString('hex');

/** Validity from company settings, read at issue time only (existing cards keep their dates). */
export const currentValidityYears = async () => {
  const company = (await SettingService.getSetting('company')) || {};
  return Number(company.idCardConfig?.cardValidityYears) || 2;
};

/** 'valid' | 'expiring' | 'expired' | 'revoked' */
export const cardState = (card, employee, now = new Date()) => {
  if (!card || card.status !== 'active') return 'revoked';
  if (employee && (employee.isDeleted || !LIVE_STATUSES.includes(employee.status || 'Active'))) return 'revoked';
  const left = new Date(card.expiresAt).getTime() - now.getTime();
  if (left < 0) return 'expired';
  if (left <= EXPIRING_DAYS * DAY) return 'expiring';
  return 'valid';
};

/** The employee's live card, creating v1 (dated from joining) the first time. */
export const ensureActiveCard = async (employee) => {
  const existing = await IdCard.findOne({ employeeId: employee._id, status: 'active' });
  if (existing) return existing;

  const years = await currentValidityYears();
  const issuedAt = employee.joiningDate || employee.createdAt || new Date();
  try {
    return await IdCard.create({
      employeeId: employee._id,
      version: 1,
      cardNumber: `${employee.employeeCode || idStr(employee._id).slice(-6)}-v1`,
      issuedAt,
      expiresAt: addYears(issuedAt, years),
      validityYears: years,
      reason: 'initial',
      verifyToken: newToken()
    });
  } catch (err) {
    // Two first views at once: the partial unique index lets one win, the other reads it
    if (err?.code === 11000) return IdCard.findOne({ employeeId: employee._id, status: 'active' });
    throw err;
  }
};

/** Users who handle renewals: Super Admin and anyone with company-wide employee.edit. */
export const renewalHandlers = async () => {
  const roles = await Role.find({
    $or: [
      { name: 'Super Admin' },
      { permissions: { $elemMatch: { action: { $in: ['employee.edit', 'manage'] }, scope: 'all' } } }
    ]
  })
    .select('_id')
    .lean();
  const users = await User.find({ roles: { $in: roles.map((r) => r._id) }, isActive: true, isDeleted: { $ne: true } })
    .select('_id')
    .lean();
  return users.map((u) => u._id);
};

const loadEmployee = async (employeeId) => {
  if (!mongoose.isValidObjectId(employeeId)) throw new ApiError(400, 'Invalid employee id');
  const employee = await Employee.findById(employeeId).select('name employeeCode joiningDate createdAt status isDeleted userId');
  if (!employee || employee.isDeleted) throw new ApiError(404, 'Employee record not found or has been archived');
  return employee;
};

/** HR renewal: supersede the live card and issue the next version from today. */
export const renewCard = async (employeeId, actor, { reason = 'renewal' } = {}) => {
  const employee = await loadEmployee(employeeId);
  if (!LIVE_STATUSES.includes(employee.status || 'Active')) {
    throw new ApiError(409, `Cannot renew the card of a ${employee.status} employee`);
  }
  const current = await ensureActiveCard(employee);
  const years = await currentValidityYears();
  const issuedAt = new Date();
  const version = current.version + 1;

  await IdCard.updateOne({ _id: current._id, status: 'active' }, { $set: { status: 'superseded' } });
  let card;
  try {
    card = await IdCard.create({
      employeeId: employee._id,
      version,
      cardNumber: `${employee.employeeCode || idStr(employee._id).slice(-6)}-v${version}`,
      issuedAt,
      expiresAt: addYears(issuedAt, years),
      validityYears: years,
      reason,
      issuedBy: actor?._id || null,
      verifyToken: newToken()
    });
  } catch (err) {
    // Don't leave the employee without a live card if the insert fails
    await IdCard.updateOne({ _id: current._id }, { $set: { status: 'active' } }).catch(() => {});
    if (err?.code === 11000) throw new ApiError(409, 'This card was just renewed by someone else. Refresh and try again.');
    throw err;
  }

  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_ID_CARD_RENEWED',
    entity: 'Employee',
    entityId: employee._id,
    details: {
      employeeCode: employee.employeeCode,
      fromVersion: current.version,
      toVersion: version,
      expiresAt: card.expiresAt
    }
  });

  if (employee.userId) {
    await notify(employee.userId, {
      type: 'system',
      module: 'employees',
      title: 'Your ID card was renewed',
      body: `Card ${card.cardNumber} is valid until ${card.expiresAt.toDateString()}.`,
      link: '/me'
    });
  }
  return card;
};

export const MAX_BULK_RENEW = 200;

export const renewMany = async (employeeIds, actor) => {
  const ids = [...new Set((employeeIds || []).map(String))].slice(0, MAX_BULK_RENEW);
  const renewed = [];
  const skipped = [];
  // Sequential on purpose: each renewal is a supersede + insert pair
  for (const id of ids) {
    try {
      const card = await renewCard(id, actor);
      renewed.push({ employeeId: id, cardNumber: card.cardNumber, expiresAt: card.expiresAt });
    } catch (err) {
      skipped.push({ employeeId: id, reason: err.message });
    }
  }
  return { renewed, skipped };
};

/** Employee asks HR for a new card. Idempotent while a request is pending. */
export const requestRenewal = async (employeeId, actor) => {
  const employee = await loadEmployee(employeeId);
  const card = await ensureActiveCard(employee);
  if (card.renewalRequestedAt) return { card, alreadyRequested: true };

  card.renewalRequestedAt = new Date();
  card.renewalRequestedBy = actor?._id || null;
  await card.save();

  const handlers = await renewalHandlers();
  if (handlers.length) {
    await notify(handlers, {
      type: 'system',
      module: 'employees',
      title: 'ID card renewal requested',
      body: `${employee.name} (${employee.employeeCode}) asked for a new ID card.`,
      link: '/employees/id-cards'
    });
  }
  await recordAuditLog({
    actor,
    action: 'EMPLOYEE_ID_CARD_RENEWAL_REQUESTED',
    entity: 'Employee',
    entityId: employee._id,
    details: { employeeCode: employee.employeeCode, cardNumber: card.cardNumber }
  });
  return { card, alreadyRequested: false };
};

export const cardHistory = async (employeeId) =>
  IdCard.find({ employeeId })
    .sort({ version: -1 })
    .select('-verifyToken')
    .populate({ path: 'issuedBy', select: 'email employeeId', populate: { path: 'employeeId', select: 'name' } })
    .lean();

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** HR renewals list: tab = expired | expiring | requested. */
export const listRenewals = async ({ tab = 'expired', page = 1, limit = 20, search = '' } = {}) => {
  const now = new Date();
  const soon = new Date(now.getTime() + EXPIRING_DAYS * DAY);
  const pageN = Math.max(1, parseInt(page, 10) || 1);
  const limitN = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const tabMatch = {
    expired: { expiresAt: { $lt: now } },
    expiring: { expiresAt: { $gte: now, $lte: soon } },
    requested: { renewalRequestedAt: { $ne: null } }
  };
  if (!tabMatch[tab]) throw new ApiError(400, 'tab must be expired, expiring or requested');

  const empMatch = { 'emp.isDeleted': { $ne: true }, 'emp.status': { $in: LIVE_STATUSES } };
  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim().slice(0, 60)), 'i');
    empMatch.$or = [{ 'emp.name': rx }, { 'emp.employeeCode': rx }];
  }

  const base = [
    { $match: { status: 'active' } },
    { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'emp' } },
    { $unwind: '$emp' },
    { $match: empMatch }
  ];

  const [result] = await IdCard.aggregate([
    ...base,
    {
      $facet: {
        rows: [
          { $match: tabMatch[tab] },
          { $sort: tab === 'requested' ? { renewalRequestedAt: 1 } : { expiresAt: 1 } },
          { $skip: (pageN - 1) * limitN },
          { $limit: limitN },
          { $lookup: { from: 'departments', localField: 'emp.departmentId', foreignField: '_id', as: 'dept' } },
          { $lookup: { from: 'designations', localField: 'emp.designationId', foreignField: '_id', as: 'desig' } },
          {
            $project: {
              _id: 1,
              version: 1,
              cardNumber: 1,
              issuedAt: 1,
              expiresAt: 1,
              renewalRequestedAt: 1,
              employee: {
                _id: '$emp._id',
                name: '$emp.name',
                employeeCode: '$emp.employeeCode',
                avatar: '$emp.avatar',
                department: { $ifNull: [{ $arrayElemAt: ['$dept.name', 0] }, null] },
                designation: { $ifNull: [{ $arrayElemAt: ['$desig.title', 0] }, null] }
              }
            }
          }
        ],
        total: [{ $match: tabMatch[tab] }, { $count: 'n' }],
        expired: [{ $match: tabMatch.expired }, { $count: 'n' }],
        expiring: [{ $match: tabMatch.expiring }, { $count: 'n' }],
        requested: [{ $match: tabMatch.requested }, { $count: 'n' }]
      }
    }
  ]);

  const n = (k) => result?.[k]?.[0]?.n || 0;
  const rows = (result?.rows || []).map((r) => ({ ...r, state: cardState({ status: 'active', expiresAt: r.expiresAt }, null, now) }));
  const total = n('total');
  return {
    cards: rows,
    pagination: {
      page: pageN,
      limit: limitN,
      total,
      pages: Math.max(1, Math.ceil(total / limitN)),
      counts: { expired: n('expired'), expiring: n('expiring'), requested: n('requested') }
    }
  };
};

/** Public QR check: only what is printed on the card, plus whether it is still good. */
export const verifyByToken = async (token) => {
  const card = await IdCard.findOne({ verifyToken: token }).lean();
  if (!card) return { state: 'unknown' };
  const employee = await Employee.findById(card.employeeId)
    .select('name status isDeleted departmentId designationId')
    .populate('departmentId', 'name')
    .populate('designationId', 'title')
    .lean();
  const company = (await SettingService.getSetting('company')) || {};
  return {
    state: cardState(card, employee),
    superseded: card.status === 'superseded',
    name: employee?.name || null,
    designation: employee?.designationId?.title || null,
    department: employee?.departmentId?.name || null,
    companyName: company.name || 'Company',
    cardNumber: card.cardNumber,
    expiresAt: card.expiresAt
  };
};

/**
 * Daily reminders: 30 days before (employee), 7 days before and on expiry (employee + HR).
 * Each stage is sent once per card; a renewed card starts again with no stage.
 */
export const runExpiryReminders = async (now = new Date()) => {
  const stages = [
    // Only freshly expired cards: long-expired ones already sit in the HR renewals list, no need to flood inboxes
    { stage: 0, from: new Date(now.getTime() - 7 * DAY), to: now, hr: true },
    { stage: 7, from: now, to: new Date(now.getTime() + 7 * DAY), hr: true },
    { stage: 30, from: new Date(now.getTime() + 7 * DAY), to: new Date(now.getTime() + 30 * DAY), hr: false }
  ];
  // Smaller stage = later in the countdown; a card that already got a later stage is never sent an earlier one
  const stageRank = { 30: 1, 7: 2, 0: 3 };
  let sent = 0;
  let handlers = null;

  for (const s of stages) {
    const expiresAt = { $gt: s.from, $lte: s.to };
    const notYet = Object.keys(stageRank)
      .filter((k) => stageRank[k] >= stageRank[s.stage])
      .map(Number);
    const cards = await IdCard.find({ status: 'active', expiresAt, reminderStage: { $nin: notYet } })
      .populate('employeeId', 'name employeeCode userId status isDeleted')
      .limit(1000);

    for (const card of cards) {
      const emp = card.employeeId;
      if (!emp || emp.isDeleted || !LIVE_STATUSES.includes(emp.status || 'Active')) continue;
      const when = s.stage === 0 ? 'has expired' : `expires on ${card.expiresAt.toDateString()}`;
      if (emp.userId) {
        await notify(emp.userId, {
          type: 'system',
          module: 'employees',
          priority: s.stage === 0 ? 'high' : 'normal',
          title: s.stage === 0 ? 'Your ID card has expired' : 'Your ID card expires soon',
          body: `Card ${card.cardNumber} ${when}. Open your profile to request a renewal.`,
          link: '/me'
        });
      }
      if (s.hr) {
        handlers = handlers || (await renewalHandlers());
        if (handlers.length) {
          await notify(handlers, {
            type: 'system',
            module: 'employees',
            title: s.stage === 0 ? 'ID card expired' : 'ID card expiring',
            body: `${emp.name} (${emp.employeeCode}): card ${card.cardNumber} ${when}.`,
            link: '/employees/id-cards'
          });
        }
      }
      await IdCard.updateOne({ _id: card._id }, { $set: { reminderStage: s.stage } });
      sent += 1;
    }
  }
  return { sent };
};
