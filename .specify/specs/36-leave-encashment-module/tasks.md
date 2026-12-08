# Tasks: Leave & Calendar Module – Leave Encashment

## Complete Module Audit, UI/UX Redesign, Full-Stack Implementation & Integration

**Input**: Design documents from `.specify/specs/36-leave-encashment-module/`  
**Prerequisites**: [plan.md](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/36-leave-encashment-module/plan.md), [spec.md](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/36-leave-encashment-module/spec.md)  
**Tests**: Automated integration & lifecycle test suite in `backend/tests/leave.encashment-lifecycle.test.js`

---

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: User story mapping (US1 = Request & Simulator, US2 = HR Review & Decision, US3 = Enterprise Registry & Pagination, US4 = Cancellation Lifecycle, US5 = Dossier Modal, US6 = Payroll Integration)

---

## Phase 1: Setup & Data Model Enhancements (Shared Foundation)

**Purpose**: Database schema enhancement and request validation contracts

- [x] T001 Update `backend/src/models/leaveEncashment.model.js` schema:
  - Add `referenceNo` (unique string, indexed, format `ENC-YYYY-XXXX`).
  - Add `paymentStatus` enum (`['unpaid', 'in_payroll', 'paid']`, default `'unpaid'`, indexed).
  - Add `calculationSnapshot`: `{ basicSalaryPaisa, calculationBasis, annualCapDays, availableBalanceBefore }`.
  - Add cancellation fields: `cancelledBy`, `cancelledAt`, `cancellationReason`.
- [x] T002 [P] Update `backend/src/modules/leaves/leave.validation.js`:
  - Add `queryEncashmentsSchema` with `year`, `status`, `paymentStatus`, `search`, `departmentId`, `page`, and `limit`.
  - Add `cancelEncashmentSchema` with `reason` string (optional max 500 chars).
  - Add `encashmentIdParamSchema` validating MongoDB ObjectId.

---

## Phase 2: User Story 1 - Employee Request & Live Payout Simulator (Priority: P1) 🎯 MVP

**Goal**: Provide an employee-facing request flow with live rate calculation (`Basic Salary ÷ 30`), quota validation, sequential reference number generation, and quota hold.

**Independent Test**:
Log in as employee, open request modal, verify live rate and payout simulation in PKR, submit request for 5 days, verify reference number `ENC-2026-0001` is assigned, `balances.$.encashedDays` is held, and status is `pending`.

### Implementation for User Story 1

- [x] T003 [US1] Enhance `requestLeaveEncashment` in `backend/src/modules/leaves/leave.service.js`:
  - Generate next sequential `referenceNo` (e.g. count existing for year + 1 formatted as `ENC-YYYY-XXXX`).
  - Capture and store `calculationSnapshot` with basic salary and available balance.
  - Set `paymentStatus: 'unpaid'`.
- [x] T004 [US1] Create `frontend/src/features/leaves/components/EncashmentRequestModal.jsx`:
  - Responsive layout with pinned header and action footer (`max-h-[90vh] flex flex-col`).
  - Category selector displaying available unutilized days.
  - Real-time payout preview card showing daily rate derivation (`Basic Salary ÷ 30`) and total in PKR.
  - Form validation enforcing `0.5 <= requestedDays <= min(availableDays, remainingCap)`.

**Checkpoint**: User Story 1 functional and independently testable.

---

## Phase 3: User Story 2 - HR & Super Admin Review, Decision & Quota Reconciliation (Priority: P1)

**Goal**: Enable HR Managers and Super Admins to review pending requests, approve claims for payroll processing, or reject with a mandatory justification reason, restoring held quota immediately.

**Independent Test**:
Log in as HR/Super Admin, inspect pending request, click "Approve" (verify status `approved` and timestamp stored), or click "Reject" with reason (verify status `rejected`, `encashedDays` is restored in `LeaveBalance`, and employee receives notification).

### Implementation for User Story 2

- [x] T005 [US2] Update `decideLeaveEncashment` in `backend/src/modules/leaves/leave.service.js`:
  - Enforce mandatory `rejectionReason` (min 5 chars) on rejection.
  - Maintain Super Admin direct approval privilege without self-approval blocks.
  - Atomically restore `encashedDays` in `LeaveBalance` upon rejection.
  - Record audit log and dispatch notification with rejection reason.
- [x] T006 [US2] Update decision UI controls in `frontend/src/features/leaves/pages/EncashmentPage.jsx`:
  - Add quick Approve and Reject action buttons for HR/Super Admin.
  - Enhance rejection dialog with reason textarea, character counter, and loading state.

**Checkpoint**: User Story 2 functional and independently testable.

---

## Phase 4: User Story 3 - Enterprise Registry, Server-Side Pagination, Filtering & View-per-Page (Priority: P1)

**Goal**: Deliver a high-performance paginated registry with Elvara Emerald status pills, search across Name/Code/Reference, year filter, and "View per page" controls (10, 25, 50, 100).

**Independent Test**:
Switch status tabs, change page size dropdown from 10 to 25, search by employee code or reference number, navigate pages using numbered pills and Prev/Next chevrons, verifying fast server-side execution.

### Implementation for User Story 3

- [x] T007 [US3] Implement server-side pagination, search, and filtering in `getLeaveEncashments` (`backend/src/modules/leaves/leave.service.js` and `leave.controller.js`):
  - Support `search` (regex on employee name, employeeCode, and referenceNo).
  - Support `status`, `paymentStatus`, `year`, `departmentId`.
  - Implement skip/limit with `meta: { page, limit, total, totalPages }`.
- [x] T008 [US3] Overhaul `frontend/src/features/leaves/pages/EncashmentPage.jsx`:
  - Implement Elvara Emerald status pills (`All`, `Pending Review`, `Approved`, `Payroll Processed`, `Rejected`, `Cancelled`) with active emerald glow (`bg-[#00C471] text-white shadow-emerald-500/25`).
  - Add live search input with clear button and year selector.
  - Add server-side pagination footer with View-per-page dropdown (10, 25, 50, 100), numbered page pills with intelligent ellipsis, and Prev/Next chevrons.
  - Update `frontend/src/features/leaves/leavesApi.js` RTK Query endpoint to pass pagination and filter query params.

**Checkpoint**: User Story 3 functional with enterprise-grade pagination and responsive styling.

---

## Phase 5: User Story 4 - Request Cancellation / Withdrawal Lifecycle (Priority: P2)

**Goal**: Allow employees to withdraw their own pending encashment claims before approval, restoring held leave balance immediately.

**Independent Test**:
Submit encashment request as employee, click "Withdraw", confirm in modal, verify status changes to `cancelled`, `encashedDays` is restored to available balance, and HR is notified.

### Implementation for User Story 4

- [x] T009 [US4] Implement `cancelLeaveEncashment` in `backend/src/modules/leaves/leave.service.js`:
  - Validate request exists and is in `pending` status.
  - Validate caller is the applicant or Super Admin.
  - Update status to `cancelled`, store `cancelledAt`, `cancelledBy`, and `cancellationReason`.
  - Atomically decrement `encashedDays` from `LeaveBalance`.
  - Expose `PATCH /api/v1/leaves/encash/:id/cancel` in `leave.routes.js` and `leave.controller.js`.
- [x] T010 [US4] Create `frontend/src/features/leaves/components/EncashmentCancelModal.jsx` and add "Withdraw" action to `EncashmentPage.jsx` for pending claims.

**Checkpoint**: User Story 4 functional with self-service withdrawal and balance restoration.

---

## Phase 6: User Story 5 - Detailed Inspection Dossier Modal (Priority: P2)

**Goal**: Provide an inspection dossier modal showing applicant identity, quota balance breakdown, financial derivation snapshot, workflow trail, and payroll reference.

**Independent Test**:
Click "Inspect Dossier" on any encashment row, verify modal renders with Employee Profile, Quota Breakdown, Financial Derivation, Lifecycle History, and Payroll link without viewport clipping.

### Implementation for User Story 5

- [x] T011 [US5] Implement `getLeaveEncashmentById` in `backend/src/modules/leaves/leave.service.js`:
  - Populate employee, leaveType, approvedBy, cancelledBy, and payrollRun.
  - Include applicant's current leave balance matrix.
  - Expose `GET /api/v1/leaves/encash/:id` in `leave.routes.js` and `leave.controller.js`.
- [x] T012 [US5] Create `frontend/src/features/leaves/components/EncashmentDossierModal.jsx`:
  - Section 1: Employee profile & position.
  - Section 2: Quota balance breakdown (Allocated, Carried, Used, Pending, Encashed, Remaining).
  - Section 3: Financial derivation snapshot (Basic Salary, Division by 30, Daily Rate, Total Payout).
  - Section 4: Workflow trail and Payroll status badge.

**Checkpoint**: User Story 5 functional with comprehensive audit visibility.

---

## Phase 7: User Story 6 - M9 Payroll Integration & Disbursed Lifecycle (Priority: P3)

**Goal**: Connect approved encashments to monthly payroll processing, updating payment status to `in_payroll` during run creation and `paid` on disbursement, with full rollback support.

**Independent Test**:
Create monthly payroll run, verify approved encashment appears in payslip earnings, encashment `paymentStatus` is `in_payroll`, mark payroll paid and verify `paymentStatus` is `paid`, delete draft payroll and verify status reverts to `approved` and `unpaid`.

### Implementation for User Story 6

- [x] T013 [US6] Enhance `backend/src/modules/payroll/payrollProcessor.js` and `payroll.service.js`:
  - Set `paymentStatus: 'in_payroll'` when encashment is linked to `payrollRunId`.
  - Update `paymentStatus: 'paid'` when payroll run status transitions to `paid`.
  - Update payroll rollback logic to reset `paymentStatus: 'unpaid'` and `status: 'approved'`.

**Checkpoint**: User Story 6 functional with bidirectional payroll lifecycle synchronization.

---

## Phase 8: Verification & E2E Testing

**Purpose**: Comprehensive automated testing, linting, and build verification

- [x] T014 Write automated integration test suite in `backend/tests/leave.encashment-lifecycle.test.js`:
  - Request submission with `referenceNo` and quota hold.
  - Live preview calculation verification.
  - HR approval and rejection quota restoration.
  - Employee cancellation and balance reversal.
  - Server-side pagination, search, and PBAC isolation.
  - Payroll pickup, status transition, and rollback.
- [x] T015 Run linter and production build verification:
  - `npx oxlint` across modified backend and frontend files (0 errors).
  - `npm --prefix frontend run build` (clean Vite bundle compilation).
