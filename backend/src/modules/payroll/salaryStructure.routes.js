/**
 * @file salaryStructure.routes.js
 * @description Express Router for Salary Structure Management.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M9 Payroll (BUILD-GUIDE Section 12 · Rows 9.1 & 9.2)
 * - Middleware Order: authenticate -> checkPermission -> validate -> controller
 */

import { Router } from 'express';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import * as payrollController from './payroll.controller.js';
import {
  createSalaryStructureSchema,
  reviseSalaryStructureSchema,
  getSalaryStructuresQuerySchema,
  employeeIdParamSchema
} from './payroll.validation.js';

const router = Router();

// 9.1: List salary structures
router.get(
  '/',
  authenticate,
  checkPermission('payroll.manage', 'all'),
  validate(getSalaryStructuresQuerySchema),
  payrollController.getSalaryStructures
);

// 9.1: Coverage summary (payroll cost + employees without a salary)
router.get(
  '/summary',
  authenticate,
  checkPermission('payroll.manage', 'all'),
  payrollController.getSalarySummary
);

// 9.1: Assign initial salary structure
router.post(
  '/',
  authenticate,
  checkPermission('payroll.manage', 'all'),
  validate(createSalaryStructureSchema),
  payrollController.createSalaryStructure
);

// 9.2: Get employee structure and revision history
router.get(
  '/employee/:id',
  authenticate,
  // Either permission opens the route; the service then limits non-company-wide users to their own record
  checkPermission(['payroll.view', 'payroll.manage']),
  validate(employeeIdParamSchema),
  payrollController.getEmployeeSalaryStructure
);

// 9.2: Revise / Increment salary structure
router.put(
  '/employee/:id',
  authenticate,
  checkPermission('payroll.manage', 'all'),
  validate(reviseSalaryStructureSchema),
  payrollController.reviseSalaryStructure
);

export default router;
