/**
 * @file onboarding.controller.js
 * @description HTTP handlers for the employee lifecycle (M18). Each handler passes the caller and the
 * permission scope resolved by checkPermission to the service and returns the standard envelope.
 */

import { asyncHandler } from '../../utils/asyncHandler.js';
import * as service from './onboarding.service.js';

const meta = (req) => ({ user: req.user, scope: req.permissionScope, ipAddress: req.ip, userAgent: req.get('user-agent') });
const ok = (res, data, message, statusCode = 200) => res.status(statusCode).json({ success: true, statusCode, data, message });

/* templates */
export const createChecklistTemplate = asyncHandler(async (req, res) =>
  ok(res, await service.createChecklistTemplate({ templateData: req.body, ...meta(req) }), 'Checklist template created.', 201));
export const getChecklistTemplates = asyncHandler(async (req, res) =>
  ok(res, await service.getChecklistTemplates({ filters: req.query }), 'Checklist templates retrieved.'));
export const getChecklistTemplateById = asyncHandler(async (req, res) =>
  ok(res, await service.getChecklistTemplateById(req.params.id), 'Checklist template retrieved.'));
export const updateChecklistTemplate = asyncHandler(async (req, res) =>
  ok(res, await service.updateChecklistTemplate({ id: req.params.id, updateData: req.body, ...meta(req) }), 'Checklist template updated.'));
export const duplicateChecklistTemplate = asyncHandler(async (req, res) =>
  ok(res, await service.duplicateChecklistTemplate({ id: req.params.id, ...meta(req) }), 'Template duplicated as an inactive copy.', 201));
export const deleteChecklistTemplate = asyncHandler(async (req, res) =>
  ok(res, await service.deleteChecklistTemplate({ id: req.params.id, ...meta(req) }), 'Checklist template deleted.'));

/* onboarding, checklists and tasks */
export const getLifecycleOverview = asyncHandler(async (req, res) =>
  ok(res, await service.getLifecycleOverview(meta(req)), 'Lifecycle overview retrieved.'));
export const getOnboardings = asyncHandler(async (req, res) =>
  ok(res, await service.getOnboardings({ query: req.query, ...meta(req) }), 'Onboarding workflows retrieved.'));
export const getOnboardingById = asyncHandler(async (req, res) =>
  ok(res, await service.getOnboardingById(req.params.id, req.user, req.permissionScope), 'Onboarding checklist retrieved.'));
export const getMyTasks = asyncHandler(async (req, res) =>
  ok(res, await service.getMyAssignedTasks({ user: req.user }), 'Assigned tasks retrieved.'));
export const completeTask = asyncHandler(async (req, res) =>
  ok(res, await service.completeChecklistTask({ taskId: req.params.taskId, notes: req.body?.notes || '', ...meta(req) }), 'Task marked as completed.'));
export const reopenTask = asyncHandler(async (req, res) =>
  ok(res, await service.reopenChecklistTask({ taskId: req.params.taskId, ...meta(req) }), 'Task reopened.'));
export const addChecklistTask = asyncHandler(async (req, res) =>
  ok(res, await service.addChecklistTask({ id: req.params.id, type: req.checklistType, taskData: req.body, ...meta(req) }), 'Task added.', 201));
export const cancelChecklist = asyncHandler(async (req, res) =>
  ok(res, await service.cancelChecklist({ id: req.params.id, type: req.checklistType, reason: req.body.reason, ...meta(req) }), 'Checklist cancelled.'));
export const remindChecklist = asyncHandler(async (req, res) => {
  const result = await service.remindChecklist({ id: req.params.id, type: req.checklistType, ...meta(req) });
  ok(res, result, result.reminded ? `Reminded ${result.reminded} task owner${result.reminded > 1 ? 's' : ''}.` : 'No open tasks with an owner to remind.');
});
export const sendWelcomeEmail = asyncHandler(async (req, res) => {
  const result = await service.sendWelcomeEmail({ id: req.params.id, ...meta(req) });
  ok(res, result, result.message);
});

/* resignations */
export const submitResignation = asyncHandler(async (req, res) =>
  ok(res, await service.submitResignation({ resignationData: req.body, ...meta(req) }), 'Resignation submitted.', 201));
export const withdrawResignation = asyncHandler(async (req, res) =>
  ok(res, await service.withdrawResignation({ id: req.params.id, ...meta(req) }), 'Resignation withdrawn.'));
export const getMyResignation = asyncHandler(async (req, res) =>
  ok(res, await service.getMyResignation({ user: req.user }), 'Resignation status retrieved.'));
export const getResignations = asyncHandler(async (req, res) =>
  ok(res, await service.getResignations({ query: req.query, ...meta(req) }), 'Resignations retrieved.'));
export const decideResignation = asyncHandler(async (req, res) => {
  const resignation = await service.decideResignation({ id: req.params.id, decisionData: req.body, ...meta(req) });
  ok(res, resignation, `Resignation ${resignation.status}.`);
});

/* exit clearance */
export const getOffboardings = asyncHandler(async (req, res) =>
  ok(res, await service.getOffboardings({ query: req.query, ...meta(req) }), 'Exit clearances retrieved.'));
export const getOffboardingById = asyncHandler(async (req, res) =>
  ok(res, await service.getOffboardingById({ id: req.params.id, ...meta(req) }), 'Exit clearance retrieved.'));
export const signoffDepartmentClearance = asyncHandler(async (req, res) =>
  ok(res, await service.signoffDepartmentClearance({ id: req.params.id, departmentCategory: req.body.departmentCategory, notes: req.body.notes || '', ...meta(req) }), 'Clearance signed off.'));
export const getSettlementSummary = asyncHandler(async (req, res) =>
  ok(res, await service.getEmployeeSettlementSummary({ id: req.params.id, ...meta(req) }), 'Settlement summary retrieved.'));
export const triggerDeactivation = asyncHandler(async (req, res) => {
  const result = await service.runAccountDeactivationJob();
  ok(res, result, `Deactivation check finished: ${result.deactivatedCount} account${result.deactivatedCount === 1 ? '' : 's'} deactivated.`);
});

/* exit interview and letters */
export const submitExitInterview = asyncHandler(async (req, res) =>
  ok(res, await service.submitExitInterview({ interviewData: req.body, ...meta(req) }), 'Exit interview submitted confidentially.', 201));
export const getExitInterview = asyncHandler(async (req, res) =>
  ok(res, await service.getExitInterviewByResignation({ resignationId: req.params.resignationId, ...meta(req) }), 'Exit interview retrieved.'));
export const streamServiceLetter = asyncHandler(async (req, res) => {
  await service.streamServiceLetterPdf({ employeeId: req.params.id, type: req.params.type, user: req.user, scope: req.permissionScope, res });
});
