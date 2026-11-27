/**
 * @file task.routes.js
 * @description Express Routes for Tasks, Subtask Checklists, and Completion Reviews.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 * - Middleware Hierarchy: authenticate -> checkPermission -> validate -> controller
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as taskController from './task.controller.js';
import * as activityController from './activity.controller.js';
import { queryActivitySchema } from './activity.validation.js';
import {
  createTaskSchema,
  updateTaskSchema,
  toggleSubtaskSchema,
  manageSubtasksSchema,
  submitReviewSchema,
  approveTaskSchema,
  reviewDecisionSchema,
  paramIdSchema
} from './task.validation.js';

export const taskRouter = Router();

taskRouter.use(authenticate);

taskRouter.get(
  '/',
  checkPermission('task.view'),
  taskController.getTasks
);

taskRouter.post(
  '/',
  checkPermission('task.manage'),
  validate(createTaskSchema),
  taskController.createTask
);

// Recurring task trigger
taskRouter.post(
  '/process-recurring',
  checkPermission('task.manage'),
  taskController.processRecurringTasks
);

taskRouter.get(
  '/:id',
  checkPermission('task.view'),
  validate(paramIdSchema),
  taskController.getTaskById
);

taskRouter.put(
  '/:id',
  checkPermission(['task.manage', 'task.view']),
  validate(updateTaskSchema),
  taskController.updateTask
);

taskRouter.delete(
  '/:id',
  checkPermission('task.manage'),
  validate(paramIdSchema),
  taskController.deleteTask
);

// Subtask interactive toggling by assignees
taskRouter.patch(
  '/:id/subtasks/:subtaskId/toggle',
  checkPermission('task.view'),
  validate(toggleSubtaskSchema),
  taskController.toggleSubtask
);

// Bulk checklist management
taskRouter.put(
  '/:id/subtasks',
  checkPermission('task.manage'),
  validate(manageSubtasksSchema),
  taskController.manageSubtasks
);

// Assignee submit for review
taskRouter.put(
  '/:id/submit-review',
  checkPermission('task.view'),
  validate(submitReviewSchema),
  taskController.submitTaskForReview
);

// Manager review decision (approve/reject)
taskRouter.put(
  '/:id/approve',
  checkPermission('task.manage'),
  validate(approveTaskSchema),
  taskController.approveTask
);

// Decoupled task review decision (approve / changes_requested / reject)
taskRouter.put(
  '/:id/review-decision',
  checkPermission(['task.manage', 'task.view']),
  validate(reviewDecisionSchema),
  taskController.decideTaskReview
);

// Task activity timeline
taskRouter.get(
  '/:id/activities',
  checkPermission('task.view'),
  validate(queryActivitySchema),
  activityController.getTaskActivities
);
