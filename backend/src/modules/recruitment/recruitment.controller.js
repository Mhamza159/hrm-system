/**
 * @file recruitment.controller.js
 * @description HTTP Controllers for Module M15 Recruitment & AI Screening.
 * 
 * SPECIFICATION & ARCHITECTURE:
 * - Module: M15 Recruitment & AI Screening (BUILD-GUIDE Section 24 · Rows 15.1 to 15.13)
 * - Layer: Express Controller (Delegates 100% of business logic to service)
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import * as recruitmentService from './recruitment.service.js';
import { streamOfferLetterPdf } from '../../services/offerPdf.service.js';
import { streamCandidateCv } from '../../services/cvPdf.service.js';
import { SettingService } from '../settings/setting.service.js';

// 15.1: Create Requisition
export const createRequisition = asyncHandler(async (req, res) => {
  const requisition = await recruitmentService.createRequisition(req.body, req.user, req.permissionScope);
  res.status(201).json({
    success: true,
    data: requisition,
    message: 'Job requisition submitted successfully.'
  });
});

// 15.1: List Requisitions
export const getRequisitions = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getRequisitions(req.query, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: { items: result.docs },
    meta: result.meta
  });
});

// 15.2: Decide Requisition (Super Admin)
export const decideRequisition = asyncHandler(async (req, res) => {
  const result = await recruitmentService.decideRequisition(req.params.id, req.body, req.user);
  res.status(200).json({
    success: true,
    data: result,
    message: `Requisition ${req.body.decision} successfully.`
  });
});

// 15.3: Jobs CRUD
export const createJob = asyncHandler(async (req, res) => {
  const job = await recruitmentService.createJob(req.body, req.user);
  res.status(201).json({
    success: true,
    data: job,
    message: 'Job opening created successfully.'
  });
});

export const getJobs = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getJobs(req.query, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: { items: result.docs, stats: result.stats },
    meta: result.meta
  });
});

export const getJobById = asyncHandler(async (req, res) => {
  const job = await recruitmentService.getJobById(req.params.id);
  res.status(200).json({
    success: true,
    data: job
  });
});

export const updateJob = asyncHandler(async (req, res) => {
  const job = await recruitmentService.updateJob(req.params.id, req.body, req.user);
  res.status(200).json({
    success: true,
    data: job,
    message: 'Job opening updated successfully.'
  });
});

export const deleteJob = asyncHandler(async (req, res) => {
  const result = await recruitmentService.deleteJob(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: result,
    message: result.message || 'Job opening deleted successfully.'
  });
});

/**
 * Restore an archived job opening back to the Active list
 */
export const restoreJob = asyncHandler(async (req, res) => {
  const job = await recruitmentService.restoreJob(req.params.id, req.user);
  res.status(200).json({
    success: true,
    statusCode: 200,
    data: job,
    message: 'Job opening restored to Active list successfully.'
  });
});

/**
 * Permanently delete an archived job opening from database
 */
export const permanentDeleteJob = asyncHandler(async (req, res) => {
  const result = await recruitmentService.permanentDeleteJob(req.params.id, req.user);
  res.status(200).json({
    success: true,
    statusCode: 200,
    data: null,
    message: result.message
  });
});

// 15.3: Public Careers
export const getPublicJobs = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getPublicJobs(req.query);
  res.status(200).json({
    success: true,
    data: { items: result.docs },
    meta: result.meta
  });
});

export const getPublicJobBySlug = asyncHandler(async (req, res) => {
  const job = await recruitmentService.getPublicJobBySlug(req.params.slug);
  res.status(200).json({
    success: true,
    data: job
  });
});

// 15.4: Public Application with CV
export const applyForJob = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.applyForJob(req.params.id, req.body, req.file);
  res.status(201).json({
    success: true,
    data: candidate,
    message: 'Application submitted successfully.'
  });
});

// 15.7: Candidates & Pipeline
export const getCandidates = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getCandidates(req.query, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: { items: result.docs },
    meta: result.meta
  });
});

export const getCandidateById = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getCandidateById(req.params.id, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: result
  });
});

export const updateCandidateStage = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.updateCandidateStage(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: { ...candidate.toObject(), emailStatus: candidate.$locals.emailStatus || null },
    message: `Candidate stage updated to ${req.body.stage}.`
  });
});

export const deleteCandidate = asyncHandler(async (req, res) => {
  const result = await recruitmentService.deleteCandidate(req.params.id, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: result,
    message: 'Candidate application deleted successfully.'
  });
});

// 15.6: Run AI Screening
export const screenCandidate = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.screenCandidate(req.params.id, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: candidate,
    message: candidate.parsedProfile?.aiProvider === 'Heuristic'
      ? 'The AI provider did not answer, so this score is a keyword match.'
      : `Screened by ${candidate.parsedProfile?.aiProvider}.`
  });
});

// 15.8: Interviews & Scorecards
export const scheduleInterview = asyncHandler(async (req, res) => {
  const interview = await recruitmentService.scheduleInterview(req.params.id, req.body, req.user, req.permissionScope);
  res.status(201).json({
    success: true,
    data: interview,
    message: 'Interview round scheduled successfully.'
  });
});

export const submitScorecard = asyncHandler(async (req, res) => {
  const interview = await recruitmentService.submitScorecard(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: interview,
    message: 'Interview scorecard submitted successfully.'
  });
});

// 15.9: Technical Test
export const assignTechnicalTest = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.assignTechnicalTest(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: candidate,
    message: 'Technical test instructions dispatched successfully.'
  });
});

// 15.10: Offer Letters
export const issueOfferLetter = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.issueOfferLetter(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: candidate,
    message: 'Offer letter issued successfully.'
  });
});

export const downloadOfferLetterPdf = asyncHandler(async (req, res) => {
  const { candidate } = await recruitmentService.getCandidateById(req.params.id, req.user, req.permissionScope);
  const isPreview = String(req.query.preview) === 'true';
  let offerDetails = candidate?.offerDetails;

  if (isPreview) {
    // Generate draft preview without requiring 'Issued' status
    const draftBaseSalaryPaisa = req.query.salaryPkr
      ? Math.round(Number(req.query.salaryPkr) * 100)
      : (offerDetails?.baseSalaryPaisa || 0);
    const draftJoiningDate = req.query.joiningDate
      ? new Date(req.query.joiningDate)
      : (offerDetails?.joiningDate || new Date());
    const draftProbation = req.query.probation
      ? Number(req.query.probation)
      : (offerDetails?.probationMonths || 3);

    offerDetails = {
      baseSalaryPaisa: isNaN(draftBaseSalaryPaisa) ? 0 : draftBaseSalaryPaisa,
      joiningDate: draftJoiningDate,
      probationMonths: isNaN(draftProbation) ? 3 : draftProbation,
      allowances: offerDetails?.allowances || [],
      status: 'Draft'
    };
  } else if (!offerDetails || offerDetails.status !== 'Issued') {
    throw new ApiError(404, 'No offer letter has been issued for this candidate yet.');
  }

  let companyName = 'HRM Enterprise Suite';
  try {
    const company = await SettingService.getSetting('company');
    if (company?.name) companyName = company.name;
  } catch {
    // fallback
  }

  streamOfferLetterPdf(res, {
    candidate,
    job: candidate.jobId || {},
    offerDetails,
    companyName
  });
});

// 15.11: One-Click Hire
export const hireCandidate = asyncHandler(async (req, res) => {
  const result = await recruitmentService.hireCandidate(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({
    success: true,
    data: result,
    message: result.salaryWarning || `Candidate hired successfully as ${result.employee?.employeeCode}.`
  });
});

// 15.12: Internal Jobs & Referrals
export const getInternalJobs = asyncHandler(async (req, res) => {
  const result = await recruitmentService.getInternalJobs(req.query);
  res.status(200).json({
    success: true,
    data: { items: result.docs },
    meta: result.meta
  });
});

export const submitReferral = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.submitReferral(req.body, req.file, req.user);
  res.status(201).json({
    success: true,
    data: candidate,
    message: 'Candidate referral submitted successfully.'
  });
});

export const getMyReferrals = asyncHandler(async (req, res) => {
  const items = await recruitmentService.getMyReferrals(req.user);
  res.status(200).json({
    success: true,
    data: { items }
  });
});

export const getCandidateCv = asyncHandler(async (req, res) => {
  const { candidate } = await recruitmentService.getCandidateById(req.params.id, req.user, req.permissionScope);
  await streamCandidateCv(res, candidate);
});


// Interview cancellation
export const cancelInterview = asyncHandler(async (req, res) => {
  const interview = await recruitmentService.cancelInterview(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({ success: true, data: interview, message: 'Interview cancelled.' });
});

// Technical test outcome
export const recordTechnicalTestResult = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.recordTechnicalTestResult(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({ success: true, data: candidate, message: 'Technical test result recorded.' });
});

// Candidate's answer to an offer
export const recordOfferResponse = asyncHandler(async (req, res) => {
  const candidate = await recruitmentService.recordOfferResponse(req.params.id, req.body, req.user, req.permissionScope);
  res.status(200).json({ success: true, data: candidate, message: `Offer ${req.body.decision.toLowerCase()}.` });
});

// Pipeline analytics
export const getRecruitmentAnalytics = asyncHandler(async (req, res) => {
  const data = await recruitmentService.getRecruitmentAnalytics(req.query, req.user, req.permissionScope);
  res.status(200).json({ success: true, data });
});

// Which AI engine is live
export const getAiStatus = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: recruitmentService.getAiStatus() });
});
