/**
 * @file employee.routes.js
 * @description Express Router for Employee Lifecycle & Records (Module M3).
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M3 Employee Management (BUILD-GUIDE Section 8 · Rows 3.1 to 3.17)
 * - Layer: Router (Protected by authenticate, checkPermission, and Zod validation)
 */

import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { authenticate } from '../../middlewares/authenticate.js';
import { checkPermission } from '../../middlewares/checkPermission.js';
import { validate } from '../../middlewares/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import * as employeeController from './employee.controller.js';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  updateStatusSchema,
  updateSkillsSchema,
  changeRequestSchema,
  decideChangeRequestSchema,
  jobHistorySchema,
  idCardParamSchema,
  renewIdCardsSchema,
  idCardRenewalsQuerySchema,
  verifyIdCardSchema
} from './employee.validation.js';

const router = express.Router();

const uploadDoc = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp'
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new ApiError(
          400,
          'Invalid file format. Allowed formats: PDF, JPEG, PNG, WEBP (Max 5MB).'
        )
      );
    }
  }
});

// Multer Memory Storage for Excel Spreadsheet Bulk Ingestion
const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.originalname.endsWith('.xlsx') ||
      file.originalname.endsWith('.xls')
    ) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Invalid file format. Please upload an Excel file (.xlsx)'));
    }
  }
});

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 }, // 3MB limit
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedMimes.includes(file.mimetype) && allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Invalid file format. Only JPEG, PNG, and WEBP image files are allowed (Max 3MB).'));
    }
  }
});

// Self-Service Routes (Must come before /:id parameter matching)
router.get('/me', authenticate, employeeController.getMyProfile);
router.get('/me/id-card', authenticate, employeeController.getMyIdCard);
router.post('/me/id-card/renewal-request', authenticate, employeeController.requestMyIdCardRenewal);

// ID card renewals (static paths, so they sit before /:id)
// Public on purpose: the card's QR opens this; the random token is the only key and the reply holds only printed fields
router.get('/id-cards/verify/:token', validate(verifyIdCardSchema), employeeController.verifyIdCard);
router.get(
  '/id-cards/renewals',
  authenticate,
  checkPermission('employee.edit'),
  validate(idCardRenewalsQuerySchema),
  employeeController.listIdCardRenewals
);
router.post(
  '/id-cards/renew',
  authenticate,
  checkPermission('employee.edit'),
  validate(renewIdCardsSchema),
  employeeController.renewIdCards
);
router.patch(
  '/me/avatar',
  authenticate,
  avatarUpload.single('avatar'),
  employeeController.uploadMyAvatar
);
router.patch(
  '/me/skills',
  authenticate,
  validate(updateSkillsSchema),
  employeeController.updateSkills
);
router.post(
  '/me/change-request',
  authenticate,
  validate(changeRequestSchema),
  employeeController.submitChangeRequest
);

// Next Available Employee Code (Must come before /:id parameter matching)
router.get(
  '/next-code',
  authenticate,
  checkPermission('employee.create'),
  employeeController.getNextEmployeeCode
);

// Bulk Import & Directory Export (Must come before /:id parameter matching)
router.get(
  '/export',
  authenticate,
  checkPermission('report.export'),
  employeeController.exportEmployees
);
router.post(
  '/import',
  authenticate,
  checkPermission('employee.create'),
  uploadMemory.single('file'),
  employeeController.importEmployees
);

// Manual Probation Expiry Check Trigger
router.post(
  '/jobs/check-probation',
  authenticate,
  checkPermission('employee.view'),
  employeeController.triggerProbationCheck
);

// Standard Employee CRUD & Directory
router
  .route('/')
  .post(
    authenticate,
    checkPermission('employee.create'),
    validate(createEmployeeSchema),
    employeeController.createEmployee
  )
  .get(
    authenticate,
    checkPermission('employee.view'),
    employeeController.getEmployees
  );

// Single Employee Operations
router.get(
  '/:id/id-card',
  authenticate,
  checkPermission('employee.view'),
  employeeController.getEmployeeIdCard
);
router.get(
  '/:id/id-card/history',
  authenticate,
  checkPermission('employee.view'),
  validate(idCardParamSchema),
  employeeController.getIdCardHistory
);
router.post(
  '/:id/id-card/renew',
  authenticate,
  checkPermission('employee.edit'),
  validate(idCardParamSchema),
  employeeController.renewIdCard
);

router
  .route('/:id')
  .get(
    authenticate,
    checkPermission('employee.view'),
    employeeController.getEmployeeById
  )
  .patch(
    authenticate,
    checkPermission('employee.edit'),
    validate(updateEmployeeSchema),
    employeeController.updateEmployee
  )
  .delete(
    authenticate,
    checkPermission('employee.delete'),
    employeeController.deleteEmployee
  );

// Employee Archive Actions: Revert & Permanent Delete
router.post(
  '/:id/restore',
  authenticate,
  checkPermission('employee.delete'),
  employeeController.restoreEmployee
);

router.delete(
  '/:id/permanent',
  authenticate,
  checkPermission('employee.delete'),
  employeeController.permanentDeleteEmployee
);

// Employee Status Transition
router.patch(
  '/:id/status',
  authenticate,
  checkPermission('employee.edit'),
  validate(updateStatusSchema),
  employeeController.updateEmployeeStatus
);

// Document Vault
router.post(
  '/:id/documents',
  authenticate,
  checkPermission('employee.edit'),
  uploadDoc.single('file'),
  employeeController.uploadDocument
);

router.delete(
  '/:id/documents/:docId',
  authenticate,
  checkPermission('employee.edit'),
  employeeController.deleteDocument
);

// Skills & Avatar Management
router.patch(
  '/:id/avatar',
  authenticate,
  checkPermission('employee.edit'),
  avatarUpload.single('avatar'),
  employeeController.uploadEmployeeAvatar
);
router.patch(
  '/:id/skills',
  authenticate,
  checkPermission('employee.edit'),
  validate(updateSkillsSchema),
  employeeController.updateSkills
);

// Career & Promotional Job History
router
  .route('/:id/history')
  .post(
    authenticate,
    checkPermission('employee.edit'),
    validate(jobHistorySchema),
    employeeController.recordJobHistory
  )
  .get(
    authenticate,
    checkPermission('employee.view'),
    employeeController.getJobHistory
  );

// Salary Revision History (Guarded by employee.salary.view)
router.get(
  '/:id/salary-history',
  authenticate,
  checkPermission('employee.salary.view'),
  employeeController.getSalaryHistory
);

export default router;
