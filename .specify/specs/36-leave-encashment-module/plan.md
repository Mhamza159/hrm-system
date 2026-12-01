# Implementation Plan: Leave & Calendar Module – Leave Encashment
## Complete Module Audit, UI/UX Redesign, Full-Stack Implementation & Integration

**Branch**: `36-leave-encashment-module` | **Date**: 2026-12-01 | **Spec**: [`.specify/specs/36-leave-encashment-module/spec.md`](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/36-leave-encashment-module/spec.md)

**Input**: Feature specification from `.specify/specs/36-leave-encashment-module/spec.md`  
**Role & Guidelines**: Senior Architect, Full-Stack Engineer, UI/UX Craft & Ponytail Ladder (Native first, standard library, zero new dependencies, root-cause bug fixing, no AI slop, English only).

---

## 1. Executive Summary & Architecture Blueprint

### 1.1 Problem Statement & Intent
A comprehensive full-stack audit of the Leave Encashment module across `backend/src/models/leaveEncashment.model.js`, `leave.service.js`, `leave.controller.js`, `payrollProcessor.js`, and `frontend/src/features/leaves/pages/EncashmentPage.jsx` revealed key operational, architectural, and UI/UX gaps:

1. **Missing Reference & Tracking System**: Encashment records currently lack a human-readable sequential identifier (e.g. `ENC-2026-0001`). Payslips, bank export sheets, and audit reports cannot easily cross-reference claims.
2. **Payment Status Disconnect**: Encashment status uses an overloaded `status` field (`pending`, `approved`, `processed`, `rejected`). There is no dedicated `paymentStatus` (`unpaid`, `in_payroll`, `paid`) to clearly represent whether an approved amount has been bundled into payroll or actually disbursed to the employee's bank account.
3. **No Server-Side Pagination, Filtering, or Search**: `getLeaveEncashments` in `leave.service.js` returns an unbounded array (`LeaveEncashment.find(filter)`). It lacks server-side `page`, `limit`, search by employee name/code/ref, department filter, status filter, and pagination metadata (`meta: { page, limit, total, totalPages }`).
4. **Missing Employee Cancellation/Withdrawal Workflow**: If an employee reconsiders encashing their vacation days before HR approval, there is no self-service cancellation endpoint or modal. The quota remains locked indefinitely in `balances.$.encashedDays` unless an admin rejects it.
5. **Lack of Inspection Dossier Modal**: Users and reviewers cannot inspect the calculation derivation snapshot (basic salary, daily rate derivation, quota balance breakdown, approver identity, approval timestamps, and payroll link).
6. **UI/UX Craft & Theme Alignment**: `EncashmentPage.jsx` uses non-standard card designs and lacks status pill tabs, server-side pagination controls (10/25/50/100 per page), dynamic numbered page pills, responsive modal bounds, and cohesive Elvara Emerald branding (`#00C471`).
7. **Cross-Module Rollback & Disbursal Sync**: When an M9 payroll run is marked `paid`, associated encashments should explicitly transition to `paymentStatus: 'paid'`.

---

## 2. Technical Context & Scope

- **Runtime & Stack**: Node.js 22, Express 4, MongoDB (Mongoose 8), React 18, Vite, Redux Toolkit Query, Tailwind CSS, Lucide React.
- **Affected Backend Modules**:
  - `backend/src/models/leaveEncashment.model.js`:
    - Add `referenceNo` (e.g. `ENC-2026-0001`, indexed, unique).
    - Add `paymentStatus` enum: `['unpaid', 'in_payroll', 'paid']` (default `'unpaid'`, indexed).
    - Add `calculationSnapshot`: `{ basicSalaryPaisa, formula, maxEncashableDays, availableBeforeRequest }`.
    - Add cancellation fields: `cancelledAt`, `cancelledBy`, `cancellationReason`.
  - `backend/src/modules/leaves/leave.service.js`:
    - `requestLeaveEncashment`: Generate next sequential `referenceNo`, store `calculationSnapshot`, set `paymentStatus: 'unpaid'`.
    - `getLeaveEncashments`: Add server-side search (`search`), filters (`status`, `paymentStatus`, `departmentId`, `leaveTypeId`, `year`), pagination (`page`, `limit`), sorting, and return `{ items, meta }`.
    - `getLeaveEncashmentById`: Return full dossier with employee details, quota ledger breakdown, financial snapshot, and payroll reference.
    - `cancelLeaveEncashment`: Allow applicant (or Super Admin) to withdraw pending requests, restoring `balances.$.encashedDays` atomically, setting status to `cancelled`, and logging audit trail.
    - `decideLeaveEncashment`: Support Super Admin direct action exception, validate mandatory rejection reason, restore balance upon rejection.
  - `backend/src/modules/leaves/leave.controller.js`: Expose `cancelLeaveEncashment`, `getLeaveEncashmentById`, and paginated `getLeaveEncashments`.
  - `backend/src/modules/leaves/leave.routes.js`: Wire routes with RBAC/PBAC (`leave.encash` own/all).
  - `backend/src/modules/leaves/leave.validation.js`: Add validation for cancel, inspect, and query pagination.
  - `backend/src/modules/payroll/payroll.service.js` & `payrollProcessor.js`:
    - Update `paymentStatus: 'in_payroll'` when bundled into payroll run.
    - Update `paymentStatus: 'paid'` when payroll run is marked paid/disbursed.
    - Revert `paymentStatus: 'unpaid'` and status: `approved` when draft payroll is deleted.
- **Affected Frontend Modules**:
  - `frontend/src/features/leaves/leavesApi.js`: Update `getLeaveEncashments` query args (page, limit, search, status, paymentStatus, year, departmentId), add `cancelLeaveEncashment` mutation, add `getLeaveEncashmentById` query.
  - `frontend/src/features/leaves/pages/EncashmentPage.jsx`: Complete overhaul with Elvara Emerald status tabs, search bar, year picker, server-side pagination footer with View per page (10, 25, 50, 100), Prev/Next chevrons, numbered page buttons, and action menu.
  - `frontend/src/features/leaves/components/EncashmentRequestModal.jsx`: Redesigned modal with real-time payout simulator, live quota validation, remarks, and responsive scroll container.
  - `frontend/src/features/leaves/components/EncashmentDossierModal.jsx`: Comprehensive inspection modal showing Employee Profile, Quota Breakdown, Financial Derivation, Workflow Trail, and Payroll status.
  - `frontend/src/features/leaves/components/EncashmentCancelModal.jsx`: Employee self-service withdrawal confirmation modal with reason input.
- **Testing & Verification**:
  - `backend/tests/leave.encashment-lifecycle.test.js`: Comprehensive integration test covering request submission with reference number, payout calculation, approval, rejection quota restoration, employee cancellation, payroll integration, and PBAC query isolation.

---

## 3. Data Models & Database Contracts

### 3.1 `LeaveEncashment` Schema Enhancements
```javascript
// backend/src/models/leaveEncashment.model.js
{
  referenceNo: {
    type: String,
    unique: true,
    required: true,
    trim: true,
    index: true // Format: ENC-YYYY-XXXX (e.g. ENC-2026-0001)
  },
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Employee',
    required: true,
    index: true
  },
  year: {
    type: Number,
    required: true,
    index: true
  },
  leaveTypeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'LeaveType',
    required: true
  },
  days: {
    type: Number,
    required: true,
    min: 0.5
  },
  dailyRatePaisa: {
    type: Number,
    required: true,
    min: 0
  },
  totalAmountPaisa: {
    type: Number,
    required: true,
    min: 0
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'processed', 'rejected', 'cancelled'],
    default: 'pending',
    index: true
  },
  paymentStatus: {
    type: String,
    enum: ['unpaid', 'in_payroll', 'paid'],
    default: 'unpaid',
    index: true
  },
  calculationSnapshot: {
    basicSalaryPaisa: Number,
    calculationBasis: { type: String, default: 'Basic Salary ÷ 30' },
    annualCapDays: Number,
    availableBalanceBefore: Number
  },
  payrollRunId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PayrollRun',
    default: null
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approvedAt: {
    type: Date,
    default: null
  },
  rejectionReason: {
    type: String,
    default: null
  },
  cancelledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  cancelledAt: {
    type: Date,
    default: null
  },
  cancellationReason: {
    type: String,
    default: null
  },
  remarks: {
    type: String,
    default: ''
  }
}
```

---

## 4. API Route Contracts & Permissions

| Method | Endpoint | Permission / Scope | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/leaves/encash` | `leave.encash` (`own`) | Submit new encashment claim with quota hold |
| `GET` | `/api/v1/leaves/encash/preview` | `leave.encash` (`own`) | Live calculation preview of rate, caps, and payout |
| `GET` | `/api/v1/leaves/encash` | `leave.encash` (`own`/`all`) | Paginated registry with search, status filters & counts |
| `GET` | `/api/v1/leaves/encash/:id` | `leave.encash` (`own`/`all`) | Detailed inspection dossier for a single encashment |
| `PATCH` | `/api/v1/leaves/encash/:id` | `leave.encash` (`all`) | Approve or Reject encashment request |
| `PATCH` | `/api/v1/leaves/encash/:id/cancel` | `leave.encash` (`own`/`all`) | Withdraw/cancel pending claim & restore quota |

---

## 5. Architecture Diagrams

### 5.1 End-to-End Encashment Lifecycle Sequence Diagram
```mermaid
sequenceDiagram
    autonumber
    actor Employee as Employee
    actor HR as HR / Super Admin
    participant Frontend as EncashmentPage & Modals
    participant Router as Express API Router
    participant LeaveSvc as leave.service.js
    participant Payroll as payrollProcessor.js
    participant DB as MongoDB Atlas

    Employee->>Frontend: Selects Leave Category & Days (e.g. 5 days)
    Frontend->>Router: GET /api/v1/leaves/encash/preview?year=2026
    Router->>LeaveSvc: getEncashmentContext(empId, 2026)
    LeaveSvc-->>Frontend: { dailyRatePaisa: 200000, remainingCap: 15, maxDays: 15 }
    Frontend->>Employee: Live Preview: PKR 10,000 (Basic Salary / 30)

    Employee->>Frontend: Clicks "Confirm Encashment"
    Frontend->>Router: POST /api/v1/leaves/encash { leaveTypeId, days: 5, year: 2026 }
    Router->>LeaveSvc: requestLeaveEncashment(empId, payload, actor)
    LeaveSvc->>DB: Atomically $inc balances.$.encashedDays +5
    LeaveSvc->>DB: Create LeaveEncashment (ref: ENC-2026-0001, status: pending, paymentStatus: unpaid)
    LeaveSvc-->>Frontend: 201 Created (ENC-2026-0001)

    HR->>Frontend: Opens Encashment Approval Queue
    Frontend->>Router: GET /api/v1/leaves/encash?status=pending&page=1&limit=10
    Router->>LeaveSvc: getLeaveEncashments(query, hrUser)
    LeaveSvc-->>Frontend: { items: [...], meta: { page: 1, limit: 10, total: 1, totalPages: 1 } }

    HR->>Frontend: Clicks "Approve"
    Frontend->>Router: PATCH /api/v1/leaves/encash/:id { action: 'approve' }
    Router->>LeaveSvc: decideLeaveEncashment(id, 'approve', user)
    LeaveSvc->>DB: Update status = 'approved', approvedBy = hrUser._id
    LeaveSvc-->>Frontend: 200 OK

    Note over Payroll: During Next Monthly Payroll Run (M9)
    Payroll->>DB: Query LeaveEncashment { status: 'approved', payrollRunId: null }
    Payroll->>DB: Attach payrollRunId, update status = 'processed', paymentStatus = 'in_payroll'
    Payroll->>DB: Add Earning "Leave Encashment (5 days)" to Payslip

    Note over HR: On Payroll Disbursement
    HR->>Payroll: Disburse / Mark Payroll Paid
    Payroll->>DB: Update LeaveEncashment paymentStatus = 'paid'
```

---

## 6. Frontend Components, Modals & UI/UX Craft

### 6.1 `EncashmentPage.jsx` Architecture
- **Header**: Standard `PageHeader` with title, subtitle, refresh button, and "Request Encashment" CTA.
- **KPI Summary Cards**:
  1. *Total Approved Payout*: Sum of approved/processed requests in PKR.
  2. *Requests Awaiting Review*: Count of pending claims.
  3. *Total Encashed Days*: Cumulative days monetized.
  4. *Personal Cap Status*: Displays remaining quota for logged-in employees.
- **Top Control Bar**:
  - Status Pills: `All`, `Pending Review`, `Approved`, `Payroll Processed`, `Rejected`, `Cancelled`. Active pill styled with `bg-[#00C471] text-white shadow-emerald-500/25`.
  - Search Input: Search by employee name, employee code, or reference number (`ENC-YYYY-XXXX`).
  - Year Filter: Select fiscal/calendar year.
- **Main Registry Table**:
  - Columns: Reference ID, Employee (Name, Avatar, Code, Department), Leave Category, Encashed Days, Daily Rate, Total Payout, Status Badge, Payment Status Badge, Actions.
  - Actions: Inspect Dossier, Approve (for HR), Reject (for HR), Withdraw (for Employee if pending).
- **Pagination Footer**:
  - Range Indicator: `Showing X to Y of Z requests`.
  - View-per-page Dropdown: `10 per page`, `25 per page`, `50 per page`, `100 per page`.
  - Numbered Page Pills with intelligent ellipsis (`…`) and Prev/Next chevrons.

### 6.2 Modals Suite
1. **`EncashmentRequestModal.jsx`**:
   - Pinned header & footer, scrollable form body.
   - Category selector with live unutilized quota display.
   - Days input with min/max enforcement and step 0.5.
   - Payout preview card showing daily rate formula and total estimated PKR.
   - Remarks input with character counter.
2. **`EncashmentDossierModal.jsx`**:
   - Employee identification card with department & designation.
   - Quota ledger matrix (Allocated, Carried Forward, Used, Pending, Encashed, Remaining).
   - Financial calculation breakdown snapshot (Basic Salary, Division by 30, Daily Rate, Total Payout).
   - Lifecycle trail (Submitted date, Approver/Rejector identity, Timestamp, Reason).
   - Payroll integration link & payment status.
3. **`EncashmentCancelModal.jsx`**:
   - Clean confirmation dialog for employee withdrawal of pending claims.
   - Optional withdrawal reason input.

---

## 7. Security, Concurrency & RBAC/PBAC Matrix

1. **Authorization Scopes**:
   - `leave.encash` with scope `own`: Can view own encashments, preview own rate, submit request, and withdraw own pending request.
   - `leave.encash` with scope `all`: Can view all company encashments, inspect any dossier, and approve/reject claims.
   - `Super Admin`: Can execute all operations without approval locks.
2. **Self-Approval Guard**:
   - The backend validates `String(applicant.employeeId) !== String(decider.employeeId)` unless the decider is Super Admin. HR managers cannot approve their own payouts.
3. **Double-Encashment Prevention**:
   - Balance hold is applied immediately upon submission. Concurrent requests cannot exceed unutilized balance.
   - Unique compound index on `{ employeeId: 1, year: 1, leaveTypeId: 1, status: 1 }` prevents duplicate active requests for the same category.
4. **Zero Float Drift**:
   - All backend calculations use integer paisa: `Math.round(basicSalaryPaisa / 30) * days`. Payout displayed on frontend as `PKR (paisa / 100).toLocaleString()`.

---

## 8. Testing & Verification Matrix

- **Unit & Service Tests**:
  - `requestLeaveEncashment`: Validates daily rate calculation, available balance deduction, yearly cap enforcement, and reference number generation.
  - `decideLeaveEncashment`: Tests approval state transition, rejection quota reversal, and self-approval block.
  - `cancelLeaveEncashment`: Tests employee withdrawal and immediate quota hold release.
  - `getLeaveEncashments`: Tests server-side pagination, search by reference number, and PBAC row-level scoping.
- **Integration Tests**:
  - `payrollProcessor.js`: Tests approved encashment detection, inclusion in payslip earnings, linking `payrollRunId`, and status transition to `processed`.
  - Payroll deletion: Tests rollback restoring encashment to `approved` and clearing `payrollRunId`.
- **UI & Build Verification**:
  - Linting pass: `npx oxlint` across all modified files (0 errors).
  - Production build pass: `npm --prefix frontend run build` (Vite compilation clean).
