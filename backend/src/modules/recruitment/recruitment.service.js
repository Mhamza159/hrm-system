/**
 * @file recruitment.service.js
 * @description Core Domain Business Logic for Module M15 Recruitment & AI Screening.
 * 
 * SPECIFICATION & ARCHITECTURE:
 * - Module: M15 Recruitment & AI Screening (BUILD-GUIDE Section 24 · Rows 15.1 to 15.13)
 * - Layer: Domain Service (No direct HTTP/Express coupling)
 * - Financial Invariant: All compensation stored as minor units (paisa).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { Requisition } from '../../models/requisition.model.js';
import { Job } from '../../models/job.model.js';
import { Candidate } from '../../models/candidate.model.js';
import { CandidateCv } from '../../models/candidateCv.model.js';
import { Interview } from '../../models/interview.model.js';
import { Employee } from '../../models/employee.model.js';
import { User } from '../../models/user.model.js';
import { Department } from '../../models/department.model.js';
import { Designation } from '../../models/designation.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { paginate } from '../../utils/paginate.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { notify } from '../../services/notify.service.js';
import { sendCandidateEmail } from './recruitment.emails.js';
import { parseResumeText, screenCandidateFit, getAvailableProviders } from '../../services/ai.service.js';
import { extractTextFromBuffer } from '../../services/documentParser.service.js';
import { isCloudinaryConfigured, uploadBufferToCloudinary } from '../../config/cloudinary.js';
import * as employeeService from '../employees/employee.service.js';
import { PayrollService } from '../payroll/payroll.service.js';

/**
 * Generates an SEO & URL friendly unique slug for Job postings
 */
export const generateUniqueJobSlug = async (title = 'job-opening') => {
  const baseSlug = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  let slug = baseSlug;
  let counter = 1;

  while (await Job.findOne({ slug })) {
    slug = `${baseSlug}-${counter++}`;
  }

  return slug;
};

/**
 * Resolves the actor's associated departmentId from their user or employee profile.
 */
export const resolveActorDepartmentId = async (actor) => {
  if (!actor) return null;
  if (actor.departmentId) return actor.departmentId;
  if (actor.employeeId) {
    const emp = await Employee.findById(actor.employeeId).select('departmentId').lean();
    return emp?.departmentId || null;
  }
  if (actor._id) {
    const emp = await Employee.findOne({ userId: actor._id, isDeleted: false }).select('departmentId').lean();
    return emp?.departmentId || null;
  }
  return null;
};

const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Fields HR may set on a job; anything else in the request body is ignored
const JOB_FIELDS = ['requisitionId', 'title', 'departmentId', 'designationId', 'employmentType', 'location', 'description',
  'requirements', 'responsibilities', 'minExperienceYears', 'minSalaryPaisa', 'maxSalaryPaisa', 'isSalaryDisclosed', 'status', 'closingDate'];
const pickJobFields = (payload = {}) =>
  Object.fromEntries(Object.entries(payload).filter(([k, v]) => JOB_FIELDS.includes(k) && v !== undefined));

/** Stages in which a candidate can no longer be changed by hand */
const LOCKED_STAGES = ['Hiring_In_Progress'];
const CLOSED_STAGES = ['Hired', 'Rejected', 'Hiring_In_Progress'];

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/** Published, not archived, and the closing date (if any) has not passed */
const openJobFilter = () => ({
  status: 'Published',
  isDeleted: false,
  $or: [{ closingDate: null }, { closingDate: { $exists: false } }, { closingDate: { $gte: startOfToday() } }]
});

/** What applicants and employees may see of a job: no internal links, salary only when disclosed */
const publicJobView = (job) => {
  const j = job?.toObject ? job.toObject() : { ...job };
  delete j.createdBy;
  delete j.requisitionId;
  if (!j.isSalaryDisclosed) {
    delete j.minSalaryPaisa;
    delete j.maxSalaryPaisa;
  }
  return j;
};

/**
 * Throws 403 unless the candidate falls inside the actor's grant:
 * department = the job's department is the actor's; own = the actor referred them.
 */
export const assertCandidateInScope = async (candidate, actor, permissionScope = 'all') => {
  if (!actor || !permissionScope || permissionScope === 'all') return;
  if (permissionScope === 'own') {
    const empId = actor.employeeId || (await Employee.findOne({ userId: actor._id }).select('_id').lean())?._id;
    if (!empId || String(candidate.referredBy?._id || candidate.referredBy) !== String(empId)) {
      throw new ApiError(403, 'Access denied. You can only act on candidates you referred.');
    }
    return;
  }
  const actorDept = await resolveActorDepartmentId(actor);
  let candDept = candidate.jobId?.departmentId?._id || candidate.jobId?.departmentId;
  if (!candDept) {
    const job = await Job.findById(candidate.jobId?._id || candidate.jobId).select('departmentId').lean();
    candDept = job?.departmentId;
  }
  if (!actorDept || !candDept || String(actorDept) !== String(candDept)) {
    throw new ApiError(403, 'Access denied. You can only act on candidates within your assigned department.');
  }
};

const loadCandidate = async (id, actor, permissionScope, { populateJob = false } = {}) => {
  let q = Candidate.findOne({ _id: id, isDeleted: false });
  if (populateJob) q = q.populate('jobId');
  const candidate = await q;
  if (!candidate) throw new ApiError(404, 'Candidate not found.');
  await assertCandidateInScope(candidate, actor, permissionScope);
  return candidate;
};

// =========================================================================
// 15.1: JOB REQUISITIONS
// =========================================================================

export const createRequisition = async (payload, actor, permissionScope = 'all') => {
  let requestedBy = actor.employeeId;
  if (!requestedBy) {
    const actorEmp = await Employee.findOne({ userId: actor._id, isDeleted: false });
    if (actorEmp) requestedBy = actorEmp._id;
  }

  if (!requestedBy) {
    throw new ApiError(400, 'Requisition requester must be an active employee profile.');
  }

  // A department grant asks for headcount in the requester's own department only
  if (permissionScope !== 'all') {
    const actorDept = await resolveActorDepartmentId(actor);
    if (!actorDept || String(actorDept) !== String(payload.departmentId)) {
      throw new ApiError(403, 'You can request headcount for your own department only.');
    }
  }
  const designation = await Designation.findById(payload.designationId).select('departmentId').lean();
  if (!designation) throw new ApiError(400, 'Choose a designation that exists.');
  if (designation.departmentId && String(designation.departmentId) !== String(payload.departmentId)) {
    throw new ApiError(400, 'That designation belongs to a different department.');
  }

  const requisition = await Requisition.create({
    departmentId: payload.departmentId,
    designationId: payload.designationId,
    requestedBy,
    openingsCount: payload.openingsCount || 1,
    employmentType: payload.employmentType || 'Full-time',
    minExperienceYears: payload.minExperienceYears || 0,
    minSalaryPaisa: payload.minSalaryPaisa,
    maxSalaryPaisa: payload.maxSalaryPaisa,
    justification: payload.justification,
    requiredSkills: payload.requiredSkills || [],
    status: 'Pending_Approval'
  });

  // Notify Super Admin & HR users
  try {
    const adminUsers = await User.find({ isActive: true })
      .populate({ path: 'roles', match: { name: { $in: ['Super Admin', 'HR Manager'] } } })
      .lean();

    const recipientIds = adminUsers.filter((u) => u.roles?.length > 0).map((u) => u._id);
    if (recipientIds.length > 0) {
      await notify(recipientIds, {
        type: 'system',
        module: 'recruitment', // preference category (was falling under Security)
        title: 'New Job Requisition Submitted',
        body: `Headcount requisition submitted for ${payload.openingsCount} position(s).`,
        link: '/recruitment/jobs'
      });
    }
  } catch (notifyErr) {
    console.error('Failed to dispatch requisition notifications:', notifyErr.message);
  }

  await recordAuditLog({
    actor,
    action: 'recruitment.requisition.create',
    entity: 'Requisition',
    entityId: requisition._id,
    after: requisition.toObject()
  });

  return requisition;
};

export const getRequisitions = async (query = {}, actor, permissionScope = 'all') => {
  const filter = { isDeleted: false };

  if (typeof query.status === 'string' && query.status) {
    filter.status = query.status;
  }

  if (permissionScope === 'own') {
    filter.requestedBy = actor.employeeId || actor._id;
  } else if (permissionScope === 'department' || permissionScope === 'team') {
    const actorDept = await resolveActorDepartmentId(actor);
    if (actorDept) {
      filter.departmentId = actorDept;
    } else {
      filter.departmentId = new mongoose.Types.ObjectId();
    }
  }

  // A department filter narrows a company-wide view; it never widens a department or own grant
  if (permissionScope === 'all' && typeof query.departmentId === 'string' && mongoose.Types.ObjectId.isValid(query.departmentId)) {
    filter.departmentId = query.departmentId;
  }

  return await paginate(Requisition, filter, {
    page: Math.max(1, parseInt(query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20)),
    sort: { createdAt: -1 },
    populate: [
      { path: 'departmentId', select: 'name code' },
      { path: 'designationId', select: 'title code grade' },
      {
        path: 'requestedBy',
        select: 'name employeeCode email designationId userId',
        populate: [
          { path: 'designationId', select: 'title code' },
          { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
        ]
      },
      { path: 'decidedBy', select: 'email name' },
      { path: 'jobId', select: 'title slug status' }
    ]
  });
};

// =========================================================================
// 15.2: REQUISITION DECISION (SUPER ADMIN) -> AUTO DRAFT JOB
// =========================================================================

export const decideRequisition = async (id, { decision, remarks }, actor) => {
  const requisition = await Requisition.findOne({ _id: id, isDeleted: false })
    .populate('departmentId')
    .populate('designationId')
    .populate({
      path: 'requestedBy',
      select: 'name employeeCode email designationId userId',
      populate: [
        { path: 'designationId', select: 'title code' },
        { path: 'userId', select: 'roles email', populate: { path: 'roles', select: 'name' } }
      ]
    });

  if (!requisition) {
    throw new ApiError(404, 'Requisition not found.');
  }

  if (requisition.status !== 'Pending_Approval') {
    throw new ApiError(400, `Requisition has already been decided (${requisition.status}).`);
  }

  const isApproved = decision === 'approved';
  requisition.status = isApproved ? 'Approved' : 'Rejected';
  requisition.decidedBy = actor._id;
  requisition.decidedAt = new Date();
  requisition.decisionRemarks = remarks || '';

  let createdJob = null;

  // On approval, automatically create a draft Job opening
  if (isApproved) {
    const title = requisition.designationId?.title || 'Open Position';
    const slug = await generateUniqueJobSlug(title);

    createdJob = await Job.create({
      requisitionId: requisition._id,
      title,
      slug,
      departmentId: requisition.departmentId._id,
      designationId: requisition.designationId._id,
      employmentType: requisition.employmentType,
      minExperienceYears: requisition.minExperienceYears,
      minSalaryPaisa: requisition.minSalaryPaisa,
      maxSalaryPaisa: requisition.maxSalaryPaisa,
      description: `We are looking for a skilled ${title} to join our ${requisition.departmentId?.name || ''} team.\n\nJustification:\n${requisition.justification}`,
      requirements: requisition.requiredSkills || [],
      responsibilities: [], // HR writes these before publishing; no generic placeholder text
      status: 'Draft',
      createdBy: actor._id
    });

    requisition.jobId = createdJob._id;
  }

  await requisition.save();

  // Notify requesting manager
  if (requisition.requestedBy?.userId) {
    try {
      await notify([requisition.requestedBy.userId], {
        type: 'system',
        module: 'recruitment', // preference category (was falling under Security)
        title: `Requisition ${isApproved ? 'Approved' : 'Rejected'}`,
        body: `Your requisition for ${requisition.designationId?.title || 'headcount'} was ${requisition.status.toLowerCase()}.${remarks ? ` Remarks: ${remarks}` : ''}`,
        link: '/recruitment/jobs'
      });
    } catch (err) {
      console.error('Requisition decision notification failed:', err.message);
    }
  }

  await recordAuditLog({
    actor,
    action: 'recruitment.requisition.decide',
    entity: 'Requisition',
    entityId: requisition._id,
    after: requisition.toObject()
  });

  return { requisition, job: createdJob };
};

// =========================================================================
// 15.3: JOB POSTINGS (ADMIN CRUD & PUBLIC)
// =========================================================================

export const createJob = async (payload, actor) => {
  const slug = await generateUniqueJobSlug(payload.title);

  const job = await Job.create({
    ...pickJobFields(payload),
    slug,
    createdBy: actor._id
  });

  await recordAuditLog({
    actor,
    action: 'recruitment.job.manage',
    entity: 'Job',
    entityId: job._id,
    after: job.toObject()
  });

  return job;
};

export const getJobs = async (query = {}, actor, permissionScope = 'all') => {
  const isArchivedQuery = query.archived === 'true' || query.archived === true || query.isDeleted === 'true' || query.isDeleted === true;
  const filter = { isDeleted: isArchivedQuery };

  if (typeof query.status === 'string' && query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (permissionScope === 'department') {
    const actorDept = await resolveActorDepartmentId(actor);
    if (actorDept) {
      filter.departmentId = actorDept;
    } else {
      filter.departmentId = new mongoose.Types.ObjectId();
    }
  }

  if (permissionScope === 'all' && typeof query.departmentId === 'string' && mongoose.Types.ObjectId.isValid(query.departmentId)) {
    filter.departmentId = query.departmentId;
  }

  if (typeof query.employmentType === 'string' && query.employmentType) {
    filter.employmentType = query.employmentType;
  }

  // Base scope filter for counts respecting department scope
  const baseScopeFilter = {};
  if (permissionScope === 'department') {
    const actorDept = await resolveActorDepartmentId(actor);
    if (actorDept) {
      baseScopeFilter.departmentId = actorDept;
    } else {
      baseScopeFilter.departmentId = new mongoose.Types.ObjectId();
    }
  }

  const [paginated, totalAll, activeCount, archivedCount, publishedCount, draftCount, closedCount] = await Promise.all([
    paginate(Job, filter, {
      page: Math.max(1, parseInt(query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20)),
      sort: { createdAt: -1 },
      search: typeof query.search === 'string' ? query.search : '',
      searchFields: ['title', 'description', 'location'],
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code grade' },
        { path: 'requisitionId', select: 'openingsCount status' }
      ]
    }),
    Job.countDocuments(baseScopeFilter),
    Job.countDocuments({ ...baseScopeFilter, isDeleted: false }),
    Job.countDocuments({ ...baseScopeFilter, isDeleted: true }),
    Job.countDocuments({ ...baseScopeFilter, isDeleted: false, status: 'Published' }),
    Job.countDocuments({ ...baseScopeFilter, isDeleted: false, status: 'Draft' }),
    Job.countDocuments({ ...baseScopeFilter, isDeleted: false, status: 'Closed' })
  ]);

  // Applicant counts per listed job, for the cards
  const jobIds = paginated.docs.map((j) => j._id);
  const counts = jobIds.length
    ? await Candidate.aggregate([
        { $match: { jobId: { $in: jobIds }, isDeleted: false } },
        {
          $group: {
            _id: '$jobId',
            total: { $sum: 1 },
            fresh: { $sum: { $cond: [{ $eq: ['$stage', 'Applied'] }, 1, 0] } },
            active: { $sum: { $cond: [{ $in: ['$stage', ['Shortlisted', 'Interview', 'Technical_Test', 'Offer']] }, 1, 0] } },
            hired: { $sum: { $cond: [{ $eq: ['$stage', 'Hired'] }, 1, 0] } },
            avgScore: { $avg: '$aiScore' }
          }
        }
      ])
    : [];
  const byJob = new Map(counts.map((c) => [String(c._id), c]));
  paginated.docs = paginated.docs.map((j) => {
    const c = byJob.get(String(j._id));
    const obj = j.toObject ? j.toObject() : j;
    return {
      ...obj,
      pipeline: {
        total: c?.total || 0,
        fresh: c?.fresh || 0,
        active: c?.active || 0,
        hired: c?.hired || 0,
        avgScore: c?.avgScore == null ? null : Math.round(c.avgScore)
      }
    };
  });

  return {
    ...paginated,
    stats: {
      total: totalAll,
      active: activeCount,
      archived: archivedCount,
      published: publishedCount,
      draft: draftCount,
      closed: closedCount
    }
  };
};

export const getJobById = async (id) => {
  const job = await Job.findOne({ _id: id })
    .populate('departmentId', 'name code')
    .populate('designationId', 'title code grade')
    .populate('requisitionId');

  if (!job) {
    throw new ApiError(404, 'Job opening not found.');
  }

  return job;
};

export const updateJob = async (id, payload, actor) => {
  const job = await Job.findOne({ _id: id, isDeleted: false });
  if (!job) {
    throw new ApiError(404, 'Job opening not found.');
  }

  // Guard: Closed jobs cannot be republished
  if (job.status === 'Closed' && payload.status === 'Published') {
    throw new ApiError(400, 'Closed jobs cannot be republished. A new requisition or job opening must be initiated.');
  }

  const updates = pickJobFields(payload);
  const nextMin = updates.minSalaryPaisa ?? job.minSalaryPaisa;
  const nextMax = updates.maxSalaryPaisa ?? job.maxSalaryPaisa;
  if (nextMax && nextMin && nextMax < nextMin) {
    throw new ApiError(400, 'Maximum salary cannot be less than minimum salary.');
  }
  Object.assign(job, updates);
  await job.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.job.manage',
    entity: 'Job',
    entityId: job._id,
    after: job.toObject()
  });

  return job;
};

export const deleteJob = async (id, actor) => {
  const job = await Job.findOne({ _id: id, isDeleted: false });
  if (!job) {
    throw new ApiError(404, 'Job opening not found.');
  }

  if (job.status === 'Published') {
    throw new ApiError(400, 'Active published jobs cannot be deleted. Please close the job before deleting.');
  }

  job.isDeleted = true;
  await job.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.job.delete',
    entity: 'Job',
    entityId: job._id,
    after: { isDeleted: true }
  });

  return { message: 'Job opening moved to archive successfully.' };
};

/**
 * Restore an archived job opening back to the Active list
 */
export const restoreJob = async (id, actor) => {
  const job = await Job.findOne({ _id: id, isDeleted: true });
  if (!job) {
    throw new ApiError(404, 'Archived job opening not found.');
  }

  job.isDeleted = false;
  job.status = 'Draft';
  await job.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.job.restore',
    entity: 'Job',
    entityId: job._id,
    after: job.toObject()
  });

  const populated = await Job.findById(job._id)
    .populate('departmentId', 'name code')
    .populate('designationId', 'title code grade')
    .populate('requisitionId');

  return populated;
};

/**
 * Permanently delete a job opening from the database
 */
export const permanentDeleteJob = async (id, actor) => {
  const job = await Job.findOne({ _id: id });
  if (!job) {
    throw new ApiError(404, 'Job opening not found.');
  }

  if (!job.isDeleted) {
    throw new ApiError(400, 'Only archived jobs can be permanently deleted. Please archive the job first.');
  }

  // Critical Safety Rule: Prevent deletion if active candidates exist in pipeline
  const activeCandidatesCount = await Candidate.countDocuments({
    jobId: id,
    stage: { $nin: ['Hired', 'Rejected'] }
  });

  if (activeCandidatesCount > 0) {
    throw new ApiError(400, `Cannot permanently delete job opening with ${activeCandidatesCount} active candidate(s) in pipeline. Please reject or advance them first.`);
  }

  await Job.findByIdAndDelete(id);

  await recordAuditLog({
    actor,
    action: 'recruitment.job.permanent_delete',
    entity: 'Job',
    entityId: id,
    before: job.toObject()
  });

  return { message: 'Job opening permanently deleted.' };
};

/** Open jobs for the careers page and the internal board. Query values are used only when they are plain strings. */
const listOpenJobs = async (query = {}) => {
  const filter = openJobFilter();
  if (typeof query.departmentId === 'string' && mongoose.Types.ObjectId.isValid(query.departmentId)) filter.departmentId = query.departmentId;
  if (typeof query.employmentType === 'string' && query.employmentType) filter.employmentType = query.employmentType;

  const result = await paginate(Job, filter, {
    page: Math.max(1, parseInt(query.page, 10) || 1),
    limit: Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20)),
    sort: { createdAt: -1 },
    search: typeof query.search === 'string' ? query.search : '',
    searchFields: ['title', 'description', 'location'],
    populate: [
      { path: 'departmentId', select: 'name code' },
      { path: 'designationId', select: 'title code' }
    ]
  });
  return { ...result, docs: result.docs.map(publicJobView) };
};

export const getPublicJobs = (query = {}) => listOpenJobs(query);

export const getPublicJobBySlug = async (slug) => {
  const job = await Job.findOne({ ...openJobFilter(), slug: String(slug).toLowerCase() })
    .populate('departmentId', 'name code')
    .populate('designationId', 'title code');

  if (!job) {
    throw new ApiError(404, 'Published job opening not found.');
  }

  return publicJobView(job);
};

// =========================================================================
// 15.4: CANDIDATE APPLICATION & CV INGESTION
// =========================================================================

const UNREADABLE_CV_REASON =
  'No text could be read from this CV (it may be a scanned image or an empty file), so it was not scored. Open the CV and review it yourself.';

/**
 * Parses the CV and scores it against the job. Returns the candidate fields to save.
 * An unreadable CV is never scored: a score made up from a name and an email would mislead.
 */
const runAiScreening = async ({ cvText, cvTextReadable, job, force = false }) => {
  if (!cvTextReadable) {
    return {
      aiScore: null,
      aiScreeningReason: UNREADABLE_CV_REASON,
      parsedProfile: {},
      parsingStatus: 'failed',
      cvTextReadable: false,
      screenedAt: new Date()
    };
  }
  const parsed = await parseResumeText(cvText, { force });
  const screening = await screenCandidateFit({
    parsedProfile: parsed,
    cvText,
    jobTitle: job.title,
    jobDescription: job.description,
    jobRequirements: job.requirements,
    minExperienceYears: job.minExperienceYears,
    force
  });
  const { fromCache, aiFailure, aiProvider, ...profile } = parsed;
  return {
    aiScore: screening.aiScore,
    aiScreeningReason: screening.screeningSummary,
    parsedProfile: {
      ...profile,
      matchingStrengths: screening.matchingStrengths,
      missingSkills: screening.missingSkills,
      // The screening decides the label: a keyword score stays "Heuristic" even if parsing used the LLM
      aiProvider: screening.aiProvider || aiProvider || 'Heuristic',
      aiFailure: screening.aiProvider === 'Heuristic' ? (screening.aiFailure || aiFailure || '') : ''
    },
    parsingStatus: 'completed',
    cvTextReadable: true,
    screenedAt: new Date()
  };
};

export const applyForJob = async (jobId, candidateData, file) => {
  const job = await Job.findOne({ ...openJobFilter(), _id: jobId });
  if (!job) {
    throw new ApiError(404, 'Job opening is not currently open for applications.');
  }

  // 30-day anti-duplicate submission check
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const existingApp = await Candidate.findOne({
    jobId,
    email: candidateData.email.toLowerCase(),
    createdAt: { $gte: thirtyDaysAgo },
    isDeleted: false
  });

  if (existingApp) {
    throw new ApiError(400, 'You have already submitted an application for this position within the last 30 days.');
  }

  // Save file to uploads/resumes if present
  let cvUrl = candidateData.cvUrl || '';
  let rawCvText = candidateData.cvText || '';
  let cvTextReadable = rawCvText.trim().length >= 40;

  // Declared out here: the MongoDB CV backup further down also names the file with it
  let safeExt = '.pdf';
  if (file && file.buffer) {
    const rawExt = (file.originalname ? file.originalname.slice(file.originalname.lastIndexOf('.')) : '').toLowerCase();
    const safeExts = ['.pdf', '.doc', '.docx', '.txt'];
    safeExt = safeExts.includes(rawExt) ? rawExt : '.pdf';

    // Magic bytes check for PDF
    if (safeExt === '.pdf') {
      const header = file.buffer.toString('utf8', 0, 5);
      if (!header.startsWith('%PDF')) {
        throw new ApiError(400, 'Invalid file content: Provided file does not contain a valid PDF document header.');
      }
    }

    // 1. Cloudinary upload if configured (persistent cloud media across Render deploys)
    if (isCloudinaryConfigured()) {
      try {
        const publicId = `cv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const cloudRes = await uploadBufferToCloudinary(file.buffer, {
          folder: 'hrm/resumes',
          resource_type: safeExt === '.pdf' ? 'raw' : 'auto',
          public_id: `${publicId}${safeExt}`
        });
        if (cloudRes?.secure_url || cloudRes?.url) {
          cvUrl = cloudRes.secure_url || cloudRes.url;
        }
      } catch (cloudErr) {
        console.warn('[Recruitment] Cloudinary CV upload failed, falling back to disk:', cloudErr.message);
      }
    }

    // 2. Local disk fallback
    if (!cvUrl) {
      const filename = `cv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${safeExt}`;
      const uploadDirs = [
        path.resolve(process.cwd(), 'uploads', 'resumes'),
        path.resolve(process.cwd(), 'backend', 'uploads', 'resumes')
      ];

      for (const dir of uploadDirs) {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(path.join(dir, filename), file.buffer);
      }
      cvUrl = `/uploads/resumes/${filename}`;
    }

    // Extract real document text from buffer using native pdf-parse & mammoth
    try {
      const parsedDoc = await extractTextFromBuffer(
        file.buffer,
        file.mimetype,
        file.originalname,
        {
          name: candidateData.name,
          email: candidateData.email,
          phone: candidateData.phone,
          linkedinUrl: candidateData.linkedinUrl,
          portfolioUrl: candidateData.portfolioUrl,
          jobTitle: job.title
        }
      );
      rawCvText = parsedDoc.text;
      cvTextReadable = parsedDoc.isExtracted;
    } catch {
      rawCvText = '';
      cvTextReadable = false;
    }
  }

  // Cap CV text length to prevent prompt bloat / memory DoS
  if (rawCvText.length > 15000) {
    rawCvText = rawCvText.slice(0, 15000);
  }

  // Kept so the profile view has something to show; never scored (cvTextReadable stays false)
  if (!cvTextReadable && (!rawCvText || rawCvText.length < 20)) {
    rawCvText = `Applicant: ${candidateData.name}\nEmail: ${candidateData.email}\nPhone: ${candidateData.phone}\n${candidateData.linkedinUrl ? `LinkedIn: ${candidateData.linkedinUrl}` : ''}`;
  }

  // 15.5 & 15.6: Run AI parsing & fit screening
  let ai = { aiScore: null, aiScreeningReason: '', parsedProfile: {}, parsingStatus: 'failed', cvTextReadable };
  try {
    ai = await runAiScreening({ cvText: rawCvText, cvTextReadable, job });
  } catch (err) {
    console.error('AI CV parsing/screening error:', err.message);
    ai.aiScreeningReason = 'Screening failed. Use "Run AI screening" to try again.';
  }

  const candidate = await Candidate.create({
    jobId,
    name: candidateData.name,
    email: candidateData.email.toLowerCase(),
    phone: candidateData.phone,
    cvUrl: cvUrl || '/uploads/resumes/default.pdf',
    cvText: rawCvText,
    linkedinUrl: candidateData.linkedinUrl || '',
    portfolioUrl: candidateData.portfolioUrl || '',
    stage: 'Applied',
    ...ai,
    stageHistory: [
      {
        stage: 'Applied',
        notes: 'Initial application received via public portal.',
        timestamp: new Date()
      }
    ]
  });

  // Persistent cloud storage in MongoDB Atlas (guarantees resume survives container wipes)
  if (file && file.buffer) {
    try {
      await CandidateCv.findOneAndUpdate(
        { candidateId: candidate._id },
        {
          candidateId: candidate._id,
          filename: file.originalname || `${candidateData.name}_Resume${safeExt}`,
          contentType: file.mimetype || 'application/pdf',
          size: file.buffer.length,
          fileBuffer: file.buffer
        },
        { upsert: true, new: true }
      );
    } catch (cvDbErr) {
      console.warn('[Recruitment] CandidateCv binary persistence warning:', cvDbErr.message);
    }
  }

  // Acknowledgement to the applicant (recorded on the candidate; never fails the application)
  await sendCandidateEmail(candidate, 'application_received', { job });

  return candidate;
};

// =========================================================================
// 15.7: CANDIDATE PIPELINE BOARD & KANBAN TRANSITIONS
// =========================================================================

export const getCandidates = async (query = {}, actor, permissionScope = 'all') => {
  const filter = { isDeleted: false };

  if (typeof query.jobId === 'string' && mongoose.Types.ObjectId.isValid(query.jobId)) {
    filter.jobId = query.jobId;
  }
  if (typeof query.stage === 'string' && query.stage) {
    filter.stage = query.stage;
  }

  const minScore = Number(query.minScore);
  if (query.minScore !== undefined && Number.isFinite(minScore)) filter.aiScore = { $gte: minScore };
  if (query.source === 'referral') filter.referredBy = { $ne: null };
  if (query.source === 'portal') filter.referredBy = null;

  if (permissionScope === 'department') {
    const actorDept = await resolveActorDepartmentId(actor);
    const deptJobIds = actorDept
      ? (await Job.find({ departmentId: actorDept }).select('_id').lean()).map((j) => j._id)
      : [];
    // Keep a chosen job only if it is one of the department's
    filter.jobId = filter.jobId
      ? (deptJobIds.some((id) => String(id) === String(filter.jobId)) ? filter.jobId : new mongoose.Types.ObjectId())
      : { $in: deptJobIds };
  } else if (permissionScope === 'own') {
    const empId = actor?.employeeId || (await Employee.findOne({ userId: actor?._id }).select('_id').lean())?._id;
    filter.referredBy = empId || new mongoose.Types.ObjectId();
  }

  const sort = query.sortByScore ? { aiScore: -1, createdAt: -1 } : { createdAt: -1 };

  return await paginate(Candidate, filter, {
    page: Math.max(1, parseInt(query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50)),
    sort,
    search: typeof query.search === 'string' ? query.search : '',
    searchFields: ['name', 'email', 'phone'],
    populate: [
      {
        path: 'jobId',
        select: 'title departmentId status',
        populate: { path: 'departmentId', select: 'name code' }
      },
      { path: 'referredBy', select: 'name employeeCode' }
    ]
  });
};

export const getCandidateById = async (id, actor = null, permissionScope = 'all') => {
  const candidate = await Candidate.findOne({ _id: id, isDeleted: false })
    .populate({
      path: 'jobId',
      select: 'title departmentId designationId employmentType location description requirements',
      populate: [
        { path: 'departmentId', select: 'name code' },
        { path: 'designationId', select: 'title code' }
      ]
    })
    .populate('referredBy', 'name employeeCode email')
    .populate('hiredEmployeeId', 'name employeeCode email');

  if (!candidate) {
    throw new ApiError(404, 'Candidate not found.');
  }

  await assertCandidateInScope(candidate, actor, permissionScope);

  // Fetch candidate's interviews
  const interviews = await Interview.find({ candidateId: candidate._id, isDeleted: false })
    .populate('interviewers', 'name employeeCode email')
    .populate('scorecards.interviewerId', 'name employeeCode')
    .sort({ roundNumber: 1 });

  return { candidate, interviews };
};

export const updateCandidateStage = async (id, { stage, notes, notifyCandidate }, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(id, actor, permissionScope);

  const validStages = ['Applied', 'Shortlisted', 'Interview', 'Technical_Test', 'Offer', 'Hired', 'Rejected'];
  if (!validStages.includes(stage)) {
    throw new ApiError(400, `Invalid stage '${stage}'.`);
  }
  if (LOCKED_STAGES.includes(candidate.stage)) {
    throw new ApiError(409, 'This candidate is being converted to an employee. Try again in a moment.');
  }
  // Once an employee record exists the hire stands; it is undone from the employee side, not here
  if (candidate.hiredEmployeeId && stage !== 'Hired') {
    throw new ApiError(400, 'This candidate is already an employee, so their stage can no longer change.');
  }

  const prevStage = candidate.stage;
  candidate.stage = stage;
  candidate.stageHistory.push({
    stage,
    changedBy: actor._id,
    notes: notes || `Moved to ${stage}`,
    timestamp: new Date()
  });

  await candidate.save();

  let emailStatus = null;
  if (stage === 'Hired' && prevStage !== 'Hired') {
    const job = await Job.findById(candidate.jobId).select('title departmentId location employmentType');
    emailStatus = await dispatchHiringEmail(candidate, job);
  } else if (stage === 'Rejected' && prevStage !== 'Rejected' && notifyCandidate) {
    // Only when HR asks for it: some rejections are better given by phone
    const job = await Job.findById(candidate.jobId).select('title').lean();
    emailStatus = await sendCandidateEmail(candidate, 'rejection', { job: job || {} });
  }

  await recordAuditLog({
    actor,
    action: 'recruitment.candidate.stage',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { stage, notes, candidateEmailed: emailStatus?.status === 'sent' }
  });

  candidate.$locals.emailStatus = emailStatus;
  return candidate;
};

export const deleteCandidate = async (candidateId, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope);
  if (LOCKED_STAGES.includes(candidate.stage)) {
    throw new ApiError(409, 'This candidate is being converted to an employee. Try again in a moment.');
  }

  candidate.isDeleted = true;
  await candidate.save();

  // Cascade cancellation to scheduled interviews
  await Interview.updateMany(
    { candidateId: candidate._id, status: 'Scheduled', isDeleted: false },
    { $set: { status: 'Cancelled' } }
  );

  await recordAuditLog({
    actor,
    action: 'recruitment.candidate.delete',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { isDeleted: true }
  });

  return { message: 'Candidate application deleted successfully.' };
};

// 15.6: Re-run AI Screening
/** A CV counts as readable when the flag says so, or (older records without the flag) it has real text */
const isCvReadable = (candidate) =>
  candidate.cvTextReadable === true ||
  (candidate.cvTextReadable == null && String(candidate.cvText || '').trim().length >= 80 && !/^Applicant:/.test(candidate.cvText));

export const screenCandidate = async (candidateId, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope, { populateJob: true });
  const job = candidate.jobId;
  if (!job) throw new ApiError(400, 'This candidate is not linked to a job opening, so there is nothing to score against.');

  const cvTextReadable = isCvReadable(candidate);
  if (!cvTextReadable) {
    throw new ApiError(422, UNREADABLE_CV_REASON);
  }

  // A deliberate re-run: skip the cache so a changed job or a recovered AI provider is used
  const ai = await runAiScreening({ cvText: candidate.cvText, cvTextReadable, job, force: true });
  Object.assign(candidate, ai);

  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.candidate.screen',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { aiScore: candidate.aiScore, aiScreeningReason: candidate.aiScreeningReason, aiProvider: candidate.parsedProfile?.aiProvider }
  });

  return candidate;
};

// =========================================================================
// 15.8: INTERVIEWS & SCORECARDS
// =========================================================================

export const scheduleInterview = async (candidateId, payload, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope);
  if (CLOSED_STAGES.includes(candidate.stage)) {
    throw new ApiError(400, `Interviews cannot be scheduled for a candidate who is ${candidate.stage === 'Rejected' ? 'rejected' : 'already hired'}.`);
  }

  const targetDate = new Date(payload.scheduledDate);
  if (Number.isNaN(targetDate.getTime())) {
    throw new ApiError(400, 'Choose a valid interview date and time.');
  }
  if (targetDate.getTime() < Date.now() - 5 * 60 * 1000) {
    throw new ApiError(400, 'Interview time is in the past. Choose a time from now on.');
  }

  const interviewerIds = [...new Set((payload.interviewers || []).map(String))];
  const activeInterviewers = await Employee.countDocuments({
    _id: { $in: interviewerIds },
    isDeleted: { $ne: true },
    status: { $nin: ['Resigned', 'Terminated', 'Suspended'] }
  });
  if (!interviewerIds.length || activeInterviewers !== interviewerIds.length) {
    throw new ApiError(400, 'Every interviewer must be a current employee.');
  }
  payload = { ...payload, interviewers: interviewerIds };

  // Anti-Collision Check: Prevent double-booking for the same candidate within +/- 45 minutes
  const targetStart = targetDate.getTime();
  const bufferMs = 45 * 60 * 1000;
  const conflictWindowStart = new Date(targetStart - bufferMs);
  const conflictWindowEnd = new Date(targetStart + bufferMs);

  const existingConflict = await Interview.findOne({
    candidateId,
    status: 'Scheduled',
    isDeleted: false,
    scheduledDate: { $gte: conflictWindowStart, $lte: conflictWindowEnd }
  });

  if (existingConflict) {
    const conflictTime = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(existingConflict.scheduledDate));
    throw new ApiError(
      400,
      `Candidate already has an interview scheduled at ${conflictTime} (PKT). Please select a non-overlapping time.`
    );
  }

  const interview = await Interview.create({
    candidateId,
    jobId: candidate.jobId,
    roundNumber: payload.roundNumber || 1,
    roundType: payload.roundType || 'Technical',
    interviewers: payload.interviewers,
    scheduledDate: targetDate,
    durationMinutes: payload.durationMinutes || 45,
    meetingLink: payload.meetingLink || '',
    status: 'Scheduled'
  });

  // Advance stage to Interview if not already further
  if (['Applied', 'Shortlisted'].includes(candidate.stage)) {
    candidate.stage = 'Interview';
    candidate.stageHistory.push({
      stage: 'Interview',
      changedBy: actor._id,
      notes: `Scheduled Round ${interview.roundNumber} (${interview.roundType})`,
      timestamp: new Date()
    });
    await candidate.save();
  }

  // Notify interviewers
  try {
    const interviewerEmployees = await Employee.find({ _id: { $in: payload.interviewers } }).select('userId email name');
    const recipientUserIds = interviewerEmployees.map((e) => e.userId).filter(Boolean);

    if (recipientUserIds.length > 0) {
      await notify(recipientUserIds, {
        type: 'system',
        module: 'recruitment', // preference category (was falling under Security)
        title: `Interview Scheduled: ${candidate.name}`,
        body: `Round ${interview.roundNumber} (${interview.roundType}) scheduled for ${targetDate.toLocaleString('en-PK')}.`,
        link: `/recruitment/pipeline`
      });
    }
  } catch (err) {
    console.error('Interview schedule notifications failed:', err.message);
  }

  // Invitation to the candidate
  const inviteJob = await Job.findById(candidate.jobId).select('title').lean();
  const emailStatus = await sendCandidateEmail(candidate, 'interview_invite', { job: inviteJob || {}, interview });

  return { ...interview.toObject(), emailStatus };
};

export const submitScorecard = async (interviewId, scorecardData, actor, permissionScope = 'all') => {
  const interview = await Interview.findOne({ _id: interviewId, isDeleted: false });
  if (!interview) {
    throw new ApiError(404, 'Interview session not found.');
  }
  if (interview.status === 'Cancelled') {
    throw new ApiError(400, 'This interview was cancelled, so it cannot be scored.');
  }

  let interviewerEmpId = actor.employeeId;
  if (!interviewerEmpId) {
    const actorEmp = await Employee.findOne({ userId: actor._id });
    if (actorEmp) interviewerEmpId = actorEmp._id;
  }

  if (!interviewerEmpId) {
    throw new ApiError(400, 'Scorecard evaluator must be an active employee.');
  }

  // With an own grant only the people on the panel may score
  const onPanel = interview.interviewers.some((id) => String(id) === String(interviewerEmpId));
  if (permissionScope !== 'all' && !onPanel) {
    throw new ApiError(403, 'Only the interviewers on this panel can submit a scorecard.');
  }

  // Immutability Check: Submitted ratings cannot be changed
  const existingScorecard = interview.scorecards?.find(
    (sc) => String(sc.interviewerId) === String(interviewerEmpId)
  );

  if (existingScorecard) {
    throw new ApiError(400, 'Interview evaluation is locked. Submitted ratings cannot be modified.');
  }

  interview.scorecards.push({
    interviewerId: interviewerEmpId,
    technicalRating: scorecardData.technicalRating,
    communicationRating: scorecardData.communicationRating,
    culturalRating: scorecardData.culturalRating,
    recommendation: scorecardData.recommendation,
    notes: scorecardData.notes || '',
    submittedAt: new Date()
  });

  if (interview.scorecards.length >= interview.interviewers.length) {
    interview.status = 'Completed';
  }

  await interview.save();
  return interview;
};

export const cancelInterview = async (interviewId, { reason }, actor, permissionScope = 'all') => {
  const interview = await Interview.findOne({ _id: interviewId, isDeleted: false });
  if (!interview) throw new ApiError(404, 'Interview session not found.');
  const candidate = await loadCandidate(interview.candidateId, actor, permissionScope);
  if (interview.status !== 'Scheduled') {
    throw new ApiError(400, `Only a scheduled interview can be cancelled; this one is ${interview.status.toLowerCase()}.`);
  }
  if (interview.scorecards.length > 0) {
    throw new ApiError(400, 'Scorecards were already submitted for this interview, so it cannot be cancelled.');
  }

  interview.status = 'Cancelled';
  interview.cancelReason = reason || '';
  await interview.save();

  candidate.stageHistory.push({
    stage: candidate.stage,
    changedBy: actor._id,
    notes: `Round ${interview.roundNumber} (${interview.roundType}) interview cancelled${reason ? `: ${reason}` : ''}`,
    timestamp: new Date()
  });
  await candidate.save();

  try {
    const panel = await Employee.find({ _id: { $in: interview.interviewers } }).select('userId').lean();
    const userIds = panel.map((e) => e.userId).filter(Boolean);
    if (userIds.length) {
      await notify(userIds, {
        type: 'system',
        module: 'recruitment',
        title: `Interview cancelled: ${candidate.name}`,
        body: `Round ${interview.roundNumber} (${interview.roundType}) is cancelled.${reason ? ` Reason: ${reason}` : ''}`,
        link: '/recruitment/pipeline'
      });
    }
  } catch (err) {
    console.error('Interview cancellation notification failed:', err.message);
  }

  await recordAuditLog({
    actor,
    action: 'recruitment.interview.cancel',
    entity: 'Interview',
    entityId: interview._id,
    after: { status: 'Cancelled', reason }
  });

  // The candidate must hear about it too, or they turn up for nothing
  const job = await Job.findById(candidate.jobId).select('title').lean();
  const emailStatus = await sendCandidateEmail(candidate, 'interview_cancelled', { job: job || {}, interview });

  return { ...interview.toObject(), emailStatus };
};

// =========================================================================
// 15.9: TECHNICAL TEST ASSIGNMENT
// =========================================================================

export const assignTechnicalTest = async (candidateId, { testUrl, instructions }, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope, { populateJob: true });
  if (CLOSED_STAGES.includes(candidate.stage)) {
    throw new ApiError(400, 'A technical test cannot be sent to a candidate who is rejected or already hired.');
  }

  candidate.technicalTest = {
    testUrl,
    assignedDate: new Date(),
    status: 'Pending_Submission',
    notes: instructions || ''
  };

  candidate.stage = 'Technical_Test';
  candidate.stageHistory.push({
    stage: 'Technical_Test',
    changedBy: actor._id,
    notes: `Sent technical test link: ${testUrl}`,
    timestamp: new Date()
  });

  await candidate.save();

  const emailStatus = await sendCandidateEmail(candidate, 'technical_test', { job: candidate.jobId || {}, test: { testUrl, instructions } });

  return { ...candidate.toObject(), emailStatus };
};

/** Records the outcome of a sent test: Completed with a score, or Waived */
export const recordTechnicalTestResult = async (candidateId, { status, score, notes }, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope);
  if (!candidate.technicalTest?.testUrl || candidate.technicalTest.status === 'Not_Sent') {
    throw new ApiError(400, 'No technical test has been sent to this candidate yet.');
  }
  candidate.technicalTest.status = status;
  candidate.technicalTest.score = status === 'Completed' ? score : null;
  candidate.technicalTest.completedAt = new Date();
  if (notes) candidate.technicalTest.notes = notes;
  candidate.stageHistory.push({
    stage: candidate.stage,
    changedBy: actor._id,
    notes: status === 'Completed' ? `Technical test scored ${score}/100` : 'Technical test waived',
    timestamp: new Date()
  });
  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.candidate.test_result',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { status, score: candidate.technicalTest.score }
  });
  return candidate;
};

// =========================================================================
// 15.10: OFFER MANAGEMENT
// =========================================================================

export const issueOfferLetter = async (candidateId, offerPayload, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope, { populateJob: true });
  if (CLOSED_STAGES.includes(candidate.stage)) {
    throw new ApiError(400, 'An offer cannot be issued to a candidate who is rejected or already hired.');
  }

  candidate.offerDetails = {
    baseSalaryPaisa: offerPayload.baseSalaryPaisa,
    joiningDate: new Date(offerPayload.joiningDate),
    allowances: offerPayload.allowances || [],
    probationMonths: offerPayload.probationMonths ?? 3,
    letterUrl: `/api/v1/recruitment/candidates/${candidate._id}/offer/pdf`,
    issuedAt: new Date(),
    status: 'Issued'
  };

  candidate.stage = 'Offer';
  candidate.stageHistory.push({
    stage: 'Offer',
    changedBy: actor._id,
    notes: `Formal offer issued with Base Salary PKR ${(offerPayload.baseSalaryPaisa / 100).toLocaleString('en-PK')}`,
    timestamp: new Date()
  });

  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.offer.manage',
    entity: 'Candidate',
    entityId: candidate._id,
    after: candidate.offerDetails?.toObject ? candidate.offerDetails.toObject() : candidate.offerDetails
  });

  // Offer email with the letter attached
  const emailStatus = await sendCandidateEmail(candidate, 'offer', {
    job: candidate.jobId || {},
    offer: candidate.offerDetails?.toObject ? candidate.offerDetails.toObject() : candidate.offerDetails
  });

  return { ...candidate.toObject(), emailStatus };
};

/** The candidate's answer to an issued offer. A declined offer closes the application. */
export const recordOfferResponse = async (candidateId, { decision, notes }, actor, permissionScope = 'all') => {
  const candidate = await loadCandidate(candidateId, actor, permissionScope);
  if (candidate.offerDetails?.status !== 'Issued') {
    throw new ApiError(400, candidate.offerDetails?.status === 'Draft' || !candidate.offerDetails?.status
      ? 'No offer has been issued to this candidate yet.'
      : `The offer was already ${candidate.offerDetails.status.toLowerCase()}.`);
  }
  if (candidate.stage !== 'Offer') {
    throw new ApiError(400, 'The candidate is no longer at the offer stage.');
  }

  candidate.offerDetails.status = decision;
  candidate.offerDetails.respondedAt = new Date();
  candidate.offerDetails.responseNotes = notes || '';
  if (decision === 'Declined') {
    candidate.stage = 'Rejected';
    candidate.stageHistory.push({
      stage: 'Rejected', changedBy: actor._id, notes: `Declined the offer${notes ? `: ${notes}` : ''}`, timestamp: new Date()
    });
  } else {
    candidate.stageHistory.push({
      stage: 'Offer', changedBy: actor._id, notes: `Accepted the offer${notes ? `: ${notes}` : ''}`, timestamp: new Date()
    });
  }
  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.offer.response',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { offerStatus: decision }
  });
  return candidate;
};

/**
 * Dispatch automated hiring confirmation email to candidate with idempotency guard
 */
export const dispatchHiringEmail = async (candidate, job) => {
  if (!candidate || !candidate.email) return { status: 'failed', error: 'No email address' };

  // Already delivered once: never send the welcome twice
  if (candidate.hiringEmailSentAt) return { status: 'sent', skipped: true };

  const result = await sendCandidateEmail(candidate, 'hired', {
    job: job || {},
    offer: candidate.offerDetails?.toObject ? candidate.offerDetails.toObject() : candidate.offerDetails
  });
  // Marked only when the provider took it, so a failed send can be retried later
  if (result.status === 'sent') {
    candidate.hiringEmailSentAt = new Date();
    await Candidate.updateOne({ _id: candidate._id }, { $set: { hiringEmailSentAt: candidate.hiringEmailSentAt } });
  }
  return result;
};

// =========================================================================
// 15.11: ONE-CLICK HIRE TO M3 EMPLOYEE & M18 ONBOARDING
// =========================================================================

export const hireCandidate = async (candidateId, payload = {}, actor, permissionScope = 'all') => {
  const before = await loadCandidate(candidateId, actor, permissionScope, { populateJob: true });
  if (before.stage === 'Offer') {
    const salary = payload.initialSalaryPaisa || before.offerDetails?.baseSalaryPaisa || before.jobId?.minSalaryPaisa;
    if (!salary) {
      throw new ApiError(400, 'Set the starting salary first: issue an offer or enter the salary when hiring.');
    }
  }

  // 1. Atomically claim candidate in 'Offer' stage to prevent double-click / concurrent race conditions
  const candidate = await Candidate.findOneAndUpdate(
    { _id: candidateId, stage: 'Offer', isDeleted: false },
    { $set: { stage: 'Hiring_In_Progress' } },
    { new: true }
  ).populate('jobId');

  if (!candidate) {
    const existing = await Candidate.findById(candidateId).lean();
    if (!existing || existing.isDeleted) {
      throw new ApiError(404, 'Candidate not found.');
    }
    if (existing.stage === 'Hired') {
      throw new ApiError(400, 'Candidate is already hired.');
    }
    if (existing.stage === 'Hiring_In_Progress') {
      throw new ApiError(409, 'Candidate hire conversion is already in progress. Please wait.');
    }
    throw new ApiError(400, `Cannot hire candidate in stage '${existing.stage}'. Candidate must be in 'Offer' stage.`);
  }

  const job = candidate.jobId;
  if (!job) {
    await Candidate.updateOne({ _id: candidateId }, { $set: { stage: 'Offer' } });
    throw new ApiError(400, 'Candidate must be linked to a valid job opening.');
  }

  // 2. Prepare Employee payload for Module M3 createEmployee
  const salaryPaisa = payload.initialSalaryPaisa || candidate.offerDetails?.baseSalaryPaisa || job.minSalaryPaisa;
  const joiningDate = payload.joiningDate || candidate.offerDetails?.joiningDate || new Date();

  // Map job employment type to Employee schema enum ('Permanent', 'Contract', 'Intern', 'Probation')
  let empEmploymentType = 'Probation';
  if (job.employmentType === 'Contract') empEmploymentType = 'Contract';
  else if (job.employmentType === 'Internship') empEmploymentType = 'Intern';
  else if (job.employmentType === 'Full-time' || job.employmentType === 'Permanent') empEmploymentType = 'Probation';

  const newEmployeeData = {
    name: candidate.name,
    email: candidate.email,
    phone: candidate.phone,
    // Never a made-up CNIC: left empty for HR to complete on the employee profile
    cnic: payload.cnic || undefined,
    departmentId: job.departmentId,
    designationId: job.designationId,
    employmentType: empEmploymentType,
    joiningDate,
    status: 'Active',
    managerId: payload.managerId || null,
    skills: candidate.parsedProfile?.parsedSkills || []
  };

  let newEmployee;
  try {
    // 3. Invoke M3 createEmployee (handles employeeCode, leaves, and M18 onboarding)
    newEmployee = await employeeService.createEmployee(newEmployeeData, actor);
  } catch (err) {
    // Revert atomic lock on failure
    await Candidate.updateOne({ _id: candidateId }, { $set: { stage: 'Offer' } });
    throw err;
  }

  // 4. Update Candidate record to Hired
  candidate.stage = 'Hired';
  candidate.hiredEmployeeId = newEmployee._id;
  candidate.stageHistory.push({
    stage: 'Hired',
    changedBy: actor._id,
    notes: `Converted to active employee (${newEmployee.employeeCode})`,
    timestamp: new Date()
  });

  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.hire',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { stage: 'Hired', hiredEmployeeId: newEmployee._id }
  });

  // 5. Salary structure from the offer, so the new employee is on payroll from day one.
  // Employee has no salary field; pay lives in SalaryStructure. A failure here must not undo the hire.
  let salaryStructure = null;
  let salaryWarning = '';
  try {
    const allowances = { houseRentAllowance: 0, medicalAllowance: 0, conveyanceAllowance: 0, otherAllowances: 0 };
    for (const a of candidate.offerDetails?.allowances || []) {
      const amount = Math.max(0, Math.round(Number(a.amountPaisa) || 0));
      const name = String(a.name || '').toLowerCase();
      if (/house|rent|hra/.test(name)) allowances.houseRentAllowance += amount;
      else if (/medical|health/.test(name)) allowances.medicalAllowance += amount;
      else if (/convey|transport|travel|fuel/.test(name)) allowances.conveyanceAllowance += amount;
      else allowances.otherAllowances += amount;
    }
    salaryStructure = await PayrollService.createSalaryStructure(
      { employeeId: newEmployee._id, effectiveFrom: joiningDate, basicSalary: salaryPaisa, ...allowances },
      actor
    );
  } catch (err) {
    salaryWarning = `Employee created, but the salary could not be set up (${err.message}). Add it under Payroll > Salary structures.`;
    console.error('[Recruitment] Salary structure on hire failed:', err.message);
  }

  // 6. Welcome email to the new employee
  const emailStatus = await dispatchHiringEmail(candidate, candidate.jobId || job);

  return { candidate, employee: newEmployee, salaryStructure, salaryWarning, emailStatus };
};

// =========================================================================
// 15.12: INTERNAL MOBILITY & EMPLOYEE REFERRALS
// =========================================================================

export const getInternalJobs = (query = {}) => listOpenJobs(query);

export const submitReferral = async (referralData, file, actor) => {
  let referrerEmployeeId = actor.employeeId;
  let referrerEmail = null;
  const actorEmp = await Employee.findOne(referrerEmployeeId ? { _id: referrerEmployeeId } : { userId: actor._id, isDeleted: false })
    .select('_id email').lean();
  if (actorEmp) {
    referrerEmployeeId = actorEmp._id;
    referrerEmail = actorEmp.email;
  }
  if (!referrerEmployeeId) {
    throw new ApiError(400, 'Only employees can refer candidates. Your account has no employee profile.');
  }
  if (referrerEmail && String(referralData.email).trim().toLowerCase() === String(referrerEmail).toLowerCase()) {
    throw new ApiError(400, 'You cannot refer yourself. Speak to HR about moving to this opening.');
  }

  const candidate = await applyForJob(referralData.jobId, referralData, file);
  candidate.referredBy = referrerEmployeeId;
  candidate.referralNotes = referralData.referralNotes || '';
  await candidate.save();

  await recordAuditLog({
    actor,
    action: 'recruitment.referral.submit',
    entity: 'Candidate',
    entityId: candidate._id,
    after: { referredBy: referrerEmployeeId, notes: candidate.referralNotes }
  });

  return candidate;
};

export const getMyReferrals = async (actor) => {
  let referrerEmployeeId = actor?.employeeId;
  if (!referrerEmployeeId && actor?._id) {
    const actorEmp = await Employee.findOne({ userId: actor._id, isDeleted: false });
    if (actorEmp) referrerEmployeeId = actorEmp._id;
  }

  if (!referrerEmployeeId) {
    return [];
  }

  // The referrer follows progress only: no fit score, CV text, assessment or HR notes
  const list = await Candidate.find({
    referredBy: referrerEmployeeId,
    isDeleted: false
  })
    .select('name email phone jobId stage createdAt updatedAt stageHistory.stage stageHistory.timestamp')
    .populate({
      path: 'jobId',
      select: 'title departmentId status',
      populate: { path: 'departmentId', select: 'name code' }
    })
    .sort({ createdAt: -1 })
    .lean();
  return list;
};

// =========================================================================
// ANALYTICS: funnel, sources, AI coverage, time to hire
// =========================================================================

const FUNNEL = ['Applied', 'Shortlisted', 'Interview', 'Technical_Test', 'Offer', 'Hired'];

/**
 * Pipeline figures for the candidates the actor may see.
 * reached[stage] counts candidates who ever got to a stage (from their history), so the
 * funnel shows conversion, not just where people sit today.
 */
export const getRecruitmentAnalytics = async (query = {}, actor, permissionScope = 'all') => {
  const match = { isDeleted: false };
  if (typeof query.jobId === 'string' && mongoose.Types.ObjectId.isValid(query.jobId)) {
    match.jobId = new mongoose.Types.ObjectId(query.jobId);
  }
  const jobMatch = { isDeleted: false };
  if (permissionScope === 'department') {
    const actorDept = await resolveActorDepartmentId(actor);
    const deptJobIds = actorDept ? (await Job.find({ departmentId: actorDept }).select('_id').lean()).map((j) => j._id) : [];
    match.jobId = match.jobId
      ? (deptJobIds.some((id) => String(id) === String(match.jobId)) ? match.jobId : new mongoose.Types.ObjectId())
      : { $in: deptJobIds };
    jobMatch.departmentId = actorDept || new mongoose.Types.ObjectId();
  } else if (permissionScope === 'own') {
    const empId = actor?.employeeId || (await Employee.findOne({ userId: actor?._id }).select('_id').lean())?._id;
    match.referredBy = empId || new mongoose.Types.ObjectId();
  }

  const twelveWeeksAgo = new Date(Date.now() - 12 * 7 * 86400000);
  const [candidates, upcomingInterviews, openJobs] = await Promise.all([
    Candidate.find(match)
      .select('stage stageHistory aiScore referredBy createdAt parsedProfile.aiProvider parsedProfile.aiFailure parsingStatus cvTextReadable jobId offerDetails.status')
      .populate({ path: 'jobId', select: 'title' })
      .lean(),
    Interview.countDocuments({
      isDeleted: false,
      status: 'Scheduled',
      scheduledDate: { $gte: new Date(), $lte: new Date(Date.now() + 7 * 86400000) },
      ...(match.jobId ? { jobId: match.jobId } : {})
    }),
    permissionScope === 'own' ? 0 : Job.countDocuments({ ...jobMatch, ...openJobFilter() })
  ]);

  const byStage = Object.fromEntries([...FUNNEL, 'Rejected'].map((s) => [s, 0]));
  const reached = Object.fromEntries(FUNNEL.map((s) => [s, 0]));
  const scoreBands = { strong: 0, partial: 0, weak: 0, unscored: 0 };
  const engines = {};
  const sources = { portal: 0, referral: 0 };
  const weekly = new Map();
  const perJob = new Map();
  const hireDays = [];

  for (const c of candidates) {
    if (byStage[c.stage] !== undefined) byStage[c.stage]++;
    const seen = new Set([c.stage, ...(c.stageHistory || []).map((h) => h.stage)]);
    // Reaching a later stage implies passing the earlier ones
    const furthest = Math.max(...FUNNEL.map((s, i) => (seen.has(s) ? i : -1)));
    FUNNEL.forEach((s, i) => { if (i <= furthest) reached[s]++; });

    if (c.aiScore == null) scoreBands.unscored++;
    else if (c.aiScore >= 70) scoreBands.strong++;
    else if (c.aiScore >= 40) scoreBands.partial++;
    else scoreBands.weak++;

    const engine = c.cvTextReadable === false || c.parsingStatus === 'failed'
      ? 'Not scored'
      : (c.parsedProfile?.aiProvider === 'Cached' ? 'AI' : c.parsedProfile?.aiProvider || 'Heuristic');
    engines[engine] = (engines[engine] || 0) + 1;

    sources[c.referredBy ? 'referral' : 'portal']++;

    if (c.createdAt >= twelveWeeksAgo) {
      const d = new Date(c.createdAt);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday of that week
      const key = d.toISOString().slice(0, 10);
      weekly.set(key, (weekly.get(key) || 0) + 1);
    }

    const jobKey = String(c.jobId?._id || c.jobId);
    const pj = perJob.get(jobKey) || { jobId: jobKey, title: c.jobId?.title || 'Removed opening', total: 0, hired: 0, scoreSum: 0, scored: 0 };
    pj.total++;
    if (c.stage === 'Hired') pj.hired++;
    if (c.aiScore != null) { pj.scoreSum += c.aiScore; pj.scored++; }
    perJob.set(jobKey, pj);

    if (c.stage === 'Hired') {
      const hiredAt = [...(c.stageHistory || [])].reverse().find((h) => h.stage === 'Hired')?.timestamp;
      if (hiredAt) hireDays.push((new Date(hiredAt) - new Date(c.createdAt)) / 86400000);
    }
  }

  // Every week of the last 12, including empty ones, so the chart has no gaps
  const weeks = [];
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (let i = 11; i >= 0; i--) {
    const d = new Date(monday);
    d.setDate(d.getDate() - i * 7);
    const key = d.toISOString().slice(0, 10);
    weeks.push({ week: key, applications: weekly.get(key) || 0 });
  }

  const scored = candidates.filter((c) => c.aiScore != null);
  return {
    totals: {
      candidates: candidates.length,
      inProcess: byStage.Shortlisted + byStage.Interview + byStage.Technical_Test + byStage.Offer,
      hired: byStage.Hired,
      rejected: byStage.Rejected,
      openJobs,
      upcomingInterviews,
      avgScore: scored.length ? Math.round(scored.reduce((a, c) => a + c.aiScore, 0) / scored.length) : null,
      avgDaysToHire: hireDays.length ? Math.round(hireDays.reduce((a, b) => a + b, 0) / hireDays.length) : null,
      offersPending: candidates.filter((c) => c.stage === 'Offer' && c.offerDetails?.status === 'Issued').length
    },
    byStage,
    funnel: FUNNEL.map((stage) => ({ stage, reached: reached[stage] })),
    scoreBands,
    engines,
    sources,
    weekly: weeks,
    jobs: [...perJob.values()]
      .map(({ scoreSum, scored: n, ...j }) => ({ ...j, avgScore: n ? Math.round(scoreSum / n) : null }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
  };
};

/** Which engine screens new CVs right now. Names only, never keys. */
export const getAiStatus = () => {
  const providers = getAvailableProviders();
  return {
    configured: providers.length > 0,
    providers: providers.map((p) => ({ name: p.name, model: p.model }))
  };
};
