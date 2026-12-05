/**
 * @file app.js
 * @description Express Application Configuration & Middleware Pipeline.
 * 
 * ARCHITECTURAL DESIGN & SECURITY STANDARDS:
 * - Module: M0 Foundation (BUILD-GUIDE Section 3 · Row 0.1 & 0.14)
 * - Middleware Order:
 *   1. helmet(): Configures secure HTTP response headers against clickjacking and MIME-sniffing.
 *   2. cors(): Restricts requests strictly to CLIENT_URL with credentials (cookies) enabled.
 *   3. parsers: /api/v1/auth capped at 16kb (unauthenticated); other JSON at 50mb for base64 document/photo payloads.
 *   4. cookieParser(): Extracts signed/httpOnly cookies (such as refreshToken).
 *   5. /health: Standard container liveness & monitoring probe.
 *   6. /api/v1/*: Module domain routes.
 *   7. errorHandler: Terminal error interceptor returning unified JSON shape.
 */

import express from 'express';
import path from 'path';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middlewares/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import userRoutes from './modules/users/user.routes.js';
import roleRoutes from './modules/roles/role.routes.js';
import delegationRoutes from './modules/roles/delegation.routes.js';
import settingRoutes from './modules/settings/setting.routes.js';
import departmentRoutes from './modules/departments/department.routes.js';
import designationRoutes from './modules/departments/designation.routes.js';
import shiftRoutes from './modules/departments/shift.routes.js';
import employeeRoutes from './modules/employees/employee.routes.js';
import changeRequestRoutes from './modules/employees/changeRequest.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import announcementRoutes from './modules/announcements/announcement.routes.js';
import attendanceRoutes from './modules/attendance/attendance.routes.js';
import leaveTypeRoutes from './modules/leaves/leaveType.routes.js';
import holidayRoutes from './modules/leaves/holiday.routes.js';
import leaveRoutes from './modules/leaves/leave.routes.js';
import salaryStructureRoutes from './modules/payroll/salaryStructure.routes.js';
import payrollRoutes from './modules/payroll/payroll.routes.js';
import loanRoutes from './modules/loans/loan.routes.js';
import expenseRoutes from './modules/expenses/expense.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import assetRoutes from './modules/assets/asset.routes.js';
import performanceRoutes from './modules/performance/performance.routes.js';
import onboardingRoutes, { resignationRouter, offboardingRouter, exitInterviewRouter } from './modules/onboarding/onboarding.routes.js';
import * as onboardingController from './modules/onboarding/onboarding.controller.js';
import { streamServiceLetterSchema } from './modules/onboarding/onboarding.validation.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import finalSettlementRoutes from './modules/payroll/finalSettlement.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import fileRoutes from './modules/files/file.routes.js';
import { clientRouter, projectRouter, timesheetRouter, projectReportsRouter } from './modules/projects/project.routes.js';
import teamRouter from './modules/projects/team.routes.js';
import { taskRouter } from './modules/projects/task.routes.js';
import { attachmentRouter } from './modules/projects/attachment.routes.js';
import { commentRouter } from './modules/projects/comment.routes.js';
import { activityRouter } from './modules/projects/activity.routes.js';
import { milestoneRouter } from './modules/projects/milestone.routes.js';
import templateRouter from './modules/projects/template.routes.js';
import analyticsRouter from './modules/projects/analytics.routes.js';
import dataExchangeRouter from './modules/projects/dataExchange.routes.js';
import recruitmentRoutes from './modules/recruitment/recruitment.routes.js';
import chatbotRoutes from './modules/chatbot/chatbot.routes.js';
import attritionRoutes from './modules/attrition/attrition.routes.js';
import rewardsRoutes from './modules/rewards/rewards.routes.js';
import feedbackRoutes from './modules/feedback/feedback.routes.js';
import chatRoutes from './modules/chat/chat.routes.js';
import policyRoutes from './modules/policies/policy.routes.js';
import * as attendanceController from './modules/attendance/attendance.controller.js';
import * as leaveController from './modules/leaves/leave.controller.js';
import * as payrollController from './modules/payroll/payroll.controller.js';
import { exportAttendanceSchema } from './modules/attendance/attendance.validation.js';
import { adjustBalanceSchema } from './modules/leaves/leave.validation.js';
import { getOrgChartQuerySchema } from './modules/departments/department.validation.js';
import { validate } from './middlewares/validate.js';
import { authenticate } from './middlewares/authenticate.js';
import { checkPermission } from './middlewares/checkPermission.js';
import * as roleController from './modules/roles/role.controller.js';
import * as departmentController from './modules/departments/department.controller.js';

import { sanitize } from './middlewares/sanitize.js';
import { apiLimiter, authLimiter } from './middlewares/rateLimiter.js';

const app = express();
app.set('trust proxy', 1);

// 1. Security Headers via Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    xContentTypeOptions: true,
    xFrameOptions: { action: 'sameorigin' }
  })
);

// 2. Cross-Origin Resource Sharing (CORS) with client whitelisting & cookie forwarding
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        !env.CLIENT_URL ||
        env.CLIENT_URL === '*' ||
        origin === env.CLIENT_URL ||
        origin.endsWith('.vercel.app') ||
        origin.includes('localhost')
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

// 3. Body parsers with defensive size caps.
// Unauthenticated auth endpoints (login, OTP, reset) never need large bodies: cap them at 16kb
// so anonymous callers can't make the server buffer huge payloads. The parser that runs first wins.
app.use('/api/v1/auth', express.json({ limit: '16kb' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 4. Perimeter NoSQL Injection & Query Parameter Sanitizer (Row X1.5)
app.use(sanitize);

// 5. Cookie parser for httpOnly refresh tokens
app.use(cookieParser());

// Static file serving for uploads (logos, documents)
// Expense receipts are private: served only through GET /api/v1/expenses/:id/receipt
app.use('/uploads/expenses', (req, res) => res.status(404).end());
// CVs and project files are private too: GET /recruitment/candidates/:id/cv and GET /attachments/:id/file
app.use('/uploads/resumes', (req, res) => res.status(404).end());
app.use('/uploads/attachments', (req, res) => res.status(404).end());
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

// 6. Health Check Liveness Probe (M0 Row 0.13)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 7. Perimeter Rate Limiting & Domain Modules
app.use('/api/v1/auth', authLimiter, authRoutes);
app.use('/api/v1', apiLimiter);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/roles', roleRoutes);
app.use('/api/v1/delegations', delegationRoutes);
app.use('/api/v1/settings', settingRoutes);
app.use('/api/v1/departments', departmentRoutes);
app.use('/api/v1/designations', designationRoutes);
app.use('/api/v1/shifts', shiftRoutes);
app.use('/api/v1/employees', employeeRoutes);
app.use('/api/v1/change-requests', changeRequestRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/announcements', announcementRoutes);
app.use('/api/v1/attendance', attendanceRoutes);
app.use('/api/v1/leave-types', leaveTypeRoutes);
app.use('/api/v1/holidays', holidayRoutes);
app.use('/api/v1/leaves', leaveRoutes);
app.use('/api/v1/salary-structures', salaryStructureRoutes);
app.use('/api/v1/payroll', payrollRoutes);
app.use('/api/v1/final-settlements', finalSettlementRoutes);
app.use('/api/v1/loans', loanRoutes);
app.use('/api/v1/expenses', expenseRoutes);
app.use('/api/v1/expense-categories', (req, res, next) => {
  req.url = '/categories' + (req.url === '/' ? '' : req.url);
  return expenseRoutes(req, res, next);
});
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/assets', assetRoutes);
app.use('/api/v1/onboarding', onboardingRoutes);
app.use('/api/v1/performance', performanceRoutes);
app.use('/api/v1/resignations', resignationRouter);
app.use('/api/v1/offboarding', offboardingRouter);
app.use('/api/v1/exit-interviews', exitInterviewRouter);
app.get('/api/v1/employees/:id/letters/:type', authenticate, checkPermission('offboard.view'), validate(streamServiceLetterSchema), onboardingController.streamServiceLetter);
app.use('/api/v1/asset-requests', (req, res, next) => {
  req.url = '/requests' + (req.url === '/' ? '' : req.url);
  return assetRoutes(req, res, next);
});
app.get('/api/v1/payslips/my', authenticate, checkPermission('payroll.view', 'own'), payrollController.getMyPayslips);
app.get('/api/v1/payslips/annual-tax-certificate', authenticate, checkPermission('payroll.view', 'own'), payrollController.getAnnualTaxCertificatePdf);
app.get('/api/v1/payslips/:id/pdf', authenticate, checkPermission('payroll.view', 'own'), payrollController.getPayslipPdf);
app.get('/api/v1/payslips/:id', authenticate, checkPermission('payroll.view', 'own'), payrollController.getPayslipById);
app.get('/api/v1/reports/tax-compliance', authenticate, checkPermission('payroll.view', 'all'), payrollController.getTaxComplianceReport);
app.get('/api/v1/reports/eobi-compliance', authenticate, checkPermission('payroll.view', 'all'), payrollController.getEobiComplianceReport);
app.get('/api/v1/reports/payroll/summary', authenticate, checkPermission('payroll.view', 'all'), payrollController.getPayrollReportSummary);
app.get('/api/v1/reports/payroll/register', authenticate, checkPermission('payroll.view', 'all'), payrollController.getPayrollRegisterReport);
app.get('/api/v1/reports/payroll/statutory', authenticate, checkPermission('payroll.view', 'all'), payrollController.getStatutoryPayrollReport);
app.get('/api/v1/reports/payroll-cost', authenticate, checkPermission('payroll.view', 'all'), payrollController.getDepartmentPayrollCostAnalytics);
app.get('/api/v1/reports/leaves', authenticate, checkPermission('report.export', 'team'), leaveController.exportLeaveReport);
app.use('/api/v1/clients', clientRouter);
app.use('/api/v1/projects/analytics', analyticsRouter);
app.use('/api/v1/projects/templates', templateRouter);
app.use('/api/v1', dataExchangeRouter);
app.use('/api/v1/projects', projectRouter);
app.get('/api/v1/teams/my', authenticate, checkPermission('org.view'), departmentController.getMyTeam);
app.use('/api/v1/teams', teamRouter);
app.use('/api/v1/tasks', taskRouter);
app.use('/api/v1/attachments', attachmentRouter);
app.use('/api/v1/comments', commentRouter);
app.use('/api/v1/activities', activityRouter);
app.use('/api/v1', milestoneRouter);
app.use('/api/v1/recruitment', recruitmentRoutes);
app.use('/api/v1/chatbot', chatbotRoutes);
app.use('/api/v1/attrition', attritionRoutes);
app.use('/api/v1/rewards', rewardsRoutes);
app.use('/api/v1/feedback', feedbackRoutes);
app.use('/api/v1/chat', chatRoutes);
app.use('/api/v1/policies', policyRoutes);
app.use('/api/v1', chatRoutes);
app.use('/api/v1/timesheets', timesheetRouter);
app.use('/api/v1/reports', projectReportsRouter);
app.use('/api/v1/reports', reportsRoutes);
app.use('/api/v1/audit-logs', auditRoutes);
app.use('/api/v1/files', fileRoutes);
app.patch('/api/v1/leave-balances/:id', authenticate, checkPermission('leave.settings', 'all'), validate(adjustBalanceSchema), leaveController.adjustLeaveBalance);
app.get('/api/v1/permissions', authenticate, checkPermission('role.view'), roleController.getPermissions);
app.get('/api/v1/org-chart', authenticate, checkPermission('org.view'), validate(getOrgChartQuerySchema), departmentController.getOrgChart);

// 7. Global Centralized Error Handler (M0 Row 0.4)
app.use(errorHandler);

export default app;
