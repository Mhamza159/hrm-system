/**
 * @file onboarding.routes.js
 * @description Routes for the employee lifecycle (M18): onboarding and templates, resignations,
 * exit clearance and exit interviews. Order per route: authenticate -> checkPermission -> validate -> controller.
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as c from './onboarding.controller.js';
import {
  createChecklistTemplateSchema,
  updateChecklistTemplateSchema,
  getTemplateByIdSchema,
  getChecklistByIdSchema,
  completeTaskSchema,
  submitResignationSchema,
  decideResignationSchema,
  exitClearanceSignoffSchema,
  submitExitInterviewSchema,
  getExitInterviewSchema,
  addChecklistTaskSchema,
  cancelChecklistSchema,
  taskIdSchema
} from './onboarding.validation.js';

// Checklist actions shared by onboarding and offboarding run against the router's own checklist type
const forType = (type) => (req, res, next) => {
  req.checklistType = type;
  next();
};

/* ------------------------------------------------ /api/v1/onboarding */
const onboardingRouter = Router();
onboardingRouter.use(authenticate);

onboardingRouter.get('/overview', checkPermission('onboard.view'), c.getLifecycleOverview);

onboardingRouter.get('/templates', checkPermission('onboard.view'), c.getChecklistTemplates);
onboardingRouter.post('/templates', checkPermission('onboard.manage'), validate(createChecklistTemplateSchema), c.createChecklistTemplate);
onboardingRouter.get('/templates/:id', checkPermission('onboard.view'), validate(getTemplateByIdSchema), c.getChecklistTemplateById);
onboardingRouter.put('/templates/:id', checkPermission('onboard.manage'), validate(updateChecklistTemplateSchema), c.updateChecklistTemplate);
onboardingRouter.post('/templates/:id/duplicate', checkPermission('onboard.manage'), validate(getTemplateByIdSchema), c.duplicateChecklistTemplate);
onboardingRouter.delete('/templates/:id', checkPermission('onboard.manage'), validate(getTemplateByIdSchema), c.deleteChecklistTemplate);

onboardingRouter.get('/tasks/my', checkPermission('onboard.view', 'own'), c.getMyTasks);
onboardingRouter.patch('/tasks/:taskId/complete', checkPermission('onboard.view'), validate(completeTaskSchema), c.completeTask);
onboardingRouter.patch('/tasks/:taskId/reopen', checkPermission('onboard.view'), validate(taskIdSchema), c.reopenTask);

onboardingRouter.get('/', checkPermission('onboard.view'), c.getOnboardings);
onboardingRouter.get('/:id', checkPermission('onboard.view'), validate(getChecklistByIdSchema), c.getOnboardingById);
onboardingRouter.post('/:id/welcome-email', checkPermission('onboard.manage'), validate(getChecklistByIdSchema), c.sendWelcomeEmail);
onboardingRouter.post('/:id/tasks', checkPermission('onboard.manage'), validate(addChecklistTaskSchema), forType('onboarding'), c.addChecklistTask);
onboardingRouter.patch('/:id/cancel', checkPermission('onboard.manage'), validate(cancelChecklistSchema), forType('onboarding'), c.cancelChecklist);
onboardingRouter.post('/:id/remind', checkPermission('onboard.manage'), validate(getChecklistByIdSchema), forType('onboarding'), c.remindChecklist);

/* ---------------------------------------------- /api/v1/resignations */
export const resignationRouter = Router();
resignationRouter.use(authenticate);

resignationRouter.get('/my', checkPermission('resignation.submit', 'own'), c.getMyResignation);
resignationRouter.post('/', checkPermission('resignation.submit', 'own'), validate(submitResignationSchema), c.submitResignation);
resignationRouter.patch('/:id/withdraw', checkPermission('resignation.submit', 'own'), validate(getChecklistByIdSchema), c.withdrawResignation);
resignationRouter.get('/', checkPermission('offboard.view'), c.getResignations);
resignationRouter.patch('/:id/decide', checkPermission('offboard.manage'), validate(decideResignationSchema), c.decideResignation);

/* ----------------------------------------------- /api/v1/offboarding */
export const offboardingRouter = Router();
offboardingRouter.use(authenticate);

offboardingRouter.get('/', checkPermission('offboard.view'), c.getOffboardings);
offboardingRouter.post('/trigger-deactivation', checkPermission('offboard.manage', 'all'), c.triggerDeactivation);
offboardingRouter.get('/:id', checkPermission('offboard.view'), validate(getChecklistByIdSchema), c.getOffboardingById);
offboardingRouter.post('/:id/clear', checkPermission('offboard.manage'), validate(exitClearanceSignoffSchema), c.signoffDepartmentClearance);
offboardingRouter.get('/:id/settlement-summary', checkPermission('offboard.manage'), validate(getChecklistByIdSchema), c.getSettlementSummary);
offboardingRouter.post('/:id/tasks', checkPermission('offboard.manage'), validate(addChecklistTaskSchema), forType('offboarding'), c.addChecklistTask);
offboardingRouter.patch('/:id/cancel', checkPermission('offboard.manage', 'all'), validate(cancelChecklistSchema), forType('offboarding'), c.cancelChecklist);
offboardingRouter.post('/:id/remind', checkPermission('offboard.manage'), validate(getChecklistByIdSchema), forType('offboarding'), c.remindChecklist);

/* -------------------------------------------- /api/v1/exit-interviews */
export const exitInterviewRouter = Router();
exitInterviewRouter.use(authenticate);

exitInterviewRouter.post('/', checkPermission('offboard.view', 'own'), validate(submitExitInterviewSchema), c.submitExitInterview);
exitInterviewRouter.get('/:resignationId', checkPermission('offboard.manage'), validate(getExitInterviewSchema), c.getExitInterview);

export default onboardingRouter;
