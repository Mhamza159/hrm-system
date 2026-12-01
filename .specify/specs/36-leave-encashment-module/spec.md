# Feature Specification: Leave & Calendar Module – Leave Encashment
## Complete Module Audit, UI/UX Redesign, Full-Stack Implementation & Integration

**Feature Branch**: `36-leave-encashment-module`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Leave & Calendar Module – Leave Encashment: Complete Module Audit, UI/UX Redesign, Full-Stack Implementation & Integration. Existing HRMS application. Enable eligible employees to request encashment of unused leave balance, enable HR/management to review, calculate amounts correctly, integrate with Leave Management, Leave Policy, Payroll, Employee, Approval Workflow, Notification, Reports, and RBAC/PBAC."

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Employee Encashment Request & Live Quota/Rate Payout Simulator (Priority: P1)

As an eligible employee with unused annual leave days, I want to access a dedicated Leave Encashment interface, select an eligible leave category, preview my current unutilized balance and remaining annual cap, view my calculated daily rate and estimated payout in PKR, and submit an encashment request with remarks, so that I can monetize my eligible leave balance with full financial clarity and transparency.

**Why this priority**:
Monetizing unused leave is a core statutory/corporate benefit in enterprise HRMS. Without a reliable, self-service request form with authoritative backend validation and instant rate simulation, employees cannot discover or submit encashment claims, creating manual HR paperwork and calculation errors.

**Independent Test**:
Can be fully tested by logging in as an employee with an active salary structure and annual leave quota, opening `/leaves/encashment`, clicking "Request Encashment", observing the modal load the eligible paid leave types, auto-calculating `Daily Rate = Basic Salary ÷ 30`, validating requested days against `min(availableDays, remainingCap)`, submitting the request, and verifying that the request appears in "Pending Review" status, the reference number (`ENC-YYYY-XXXX`) is assigned, `encashedDays` is held in `LeaveBalance`, and HR receives a notification.

**Acceptance Scenarios**:
1. **Given** an employee has 10 unutilized annual leave days, an annual cap of 15 days, and an active salary structure with Basic Salary of PKR 60,000, **When** they open the Request Encashment modal, **Then** the system displays:
   - Available unutilized days: `10 days`
   - Remaining annual cap: `15 days`
   - Daily rate: `PKR 2,000` (computed as `6,000,000 paisa ÷ 30 = 200,000 paisa = PKR 2,000`)
   - Maximum requestable: `10 days`
2. **Given** the modal is open, **When** the employee enters `5` days, **Then** the live payout simulator displays `You will receive: PKR 10,000` in high-contrast Elvara Emerald styling with explicit calculation basis note (`Basic Salary ÷ 30`).
3. **Given** an employee attempts to request more than the available balance or annual cap (e.g. entering `12` when max requestable is `10`), **When** validating or submitting, **Then** client and server reject the submission with an informative error toast without modifying database balances.
4. **Given** valid inputs and remarks, **When** the employee clicks "Confirm Encashment", **Then** the request is saved in `pending` status, a unique reference number (e.g. `ENC-2026-0001`) is generated, `encashedDays` in `LeaveBalance` atomically increments by 5, an audit log is recorded, and an in-app notification is dispatched to HR approvers.
5. **Given** an employee has no active salary structure on file, **When** they view the request modal, **Then** the system blocks submission and displays a clear advisory alert instructing them to contact HR for salary structure configuration.

---

### User Story 2 - HR & Super Admin Encashment Review, Decision & Quota Reconciliation (Priority: P1)

As an HR Manager or Super Admin, I want to review submitted leave encashment requests in a dedicated approval queue, inspect the applicant's leave entitlement, used days, available quota, daily rate, and payout amount, and either Approve the request (forwarding it to the payroll queue) or Reject it with a mandatory reason (restoring the encashed days to the employee's balance), so that financial payouts are strictly authorized and audited.

**Why this priority**:
Financial monetization involves company expenditure. Approvals must be strictly guarded by RBAC/PBAC (`leave.encash:all` or `Super Admin`), preventing unauthorized personnel or self-approval while allowing Super Admin executive direct action. Rejections must reliably reverse quota holds.

**Independent Test**:
Can be fully tested by submitting an encashment request as Employee A, logging in as HR Manager or Super Admin, seeing the request in the queue, clicking "Approve" (verifying status changes to `approved` and `approvedBy` is stored), or clicking "Reject", entering a justification reason, and verifying that status transitions to `rejected`, the rejection reason is saved, `encashedDays` in `LeaveBalance` is restored immediately, and the employee is notified.

**Acceptance Scenarios**:
1. **Given** an HR Manager reviews a pending encashment request, **When** they click "Approve", **Then** the request transitions to `approved`, stores `approvedBy` and `approvedAt`, triggers an employee notification, and makes the record eligible for the next monthly payroll run.
2. **Given** an HR Manager clicks "Reject", **When** the confirmation modal appears, **Then** a mandatory rejection reason textarea is presented; if empty, submission is blocked.
3. **Given** a valid rejection reason is provided and submitted, **When** the backend processes the decision, **Then** the encashment status becomes `rejected`, the hold on `balances.$.encashedDays` is decremented by the requested days, the employee's available leave balance is immediately restored, an audit log is created, and the employee receives an alert containing the rejection reason.
4. **Given** a user is logged in as an HR Manager who also submitted an encashment request for themselves, **When** viewing their own request, **Then** the approval/rejection action buttons are disabled with "Your request" indicator (no self-approval).
5. **Given** a Super Admin reviews any encashment request (including their own executive payout), **When** they take action, **Then** the action succeeds unconditionally under the Super Admin executive privilege without circular approval deadlocks.

---

### User Story 3 - Enterprise Management Registry, Server-Side Pagination, Filtering & View-per-Page (Priority: P1)

As an HR Administrator, Payroll Officer, or Employee, I want a high-performance, responsive table with server-side pagination, search by employee name/code/reference, status filters, and "View per page" options (10, 25, 50, 100), styled according to the Elvara Emerald enterprise design system, so that I can navigate large historical registries cleanly and quickly.

**Why this priority**:
Organizations with dozens or hundreds of staff generate voluminous annual encashment records. Unpaginated client rendering degrades performance and violates the project-wide UI standard established in `LeaveApprovalsPage.jsx`.

**Independent Test**:
Can be tested by navigating to `/leaves/encashment` with multiple records, toggling status tabs (All, Pending, Approved, Payroll Processed, Rejected), searching by employee name or reference number, changing the page size dropdown (10, 25, 50, 100), navigating between pages using numbered pills and Prev/Next chevrons, and verifying seamless server-side execution.

**Acceptance Scenarios**:
1. **Given** the encashment table is rendered, **When** switching between status tabs (`all`, `pending`, `approved`, `processed`, `rejected`), **Then** the active tab displays the prominent Elvara Emerald badge (`bg-[#00C471] text-white shadow-emerald-500/25`), and the table resets to page 1 with updated records.
2. **Given** a user types into the live search input, **When** matching employee name, code, or reference ID, **Then** the table queries the backend and displays matching results with an active result count and clear search icon.
3. **Given** the table footer is visible, **When** the user changes the "View per page" dropdown from `10` to `25`, **Then** the page resets to 1 and requests 25 items from the backend API.
4. **Given** multiple pages of encashment records exist, **When** clicking page number pills or Prev/Next buttons, **Then** the table navigates smoothly, disables buttons at boundary states or during fetching, and shows accurate range text (`Showing 1 to 10 of 42 requests`).

---

### User Story 4 - Employee Request Cancellation / Withdrawal Lifecycle (Priority: P2)

As an employee who submitted a leave encashment request that is still pending review, I want to be able to withdraw/cancel my request if my plans change, so that my held leave days are immediately restored to my available balance without waiting for HR intervention.

**Why this priority**:
Employees often reconsider encashing vacation days before fiscal closing. Allowing self-service cancellation of pending claims prevents unnecessary administrative overhead and financial misallocations.

**Independent Test**:
Can be tested by submitting an encashment request, navigating to My Encashments, clicking "Withdraw Request", confirming in the cancellation modal, and verifying that status transitions to `cancelled`, `encashedDays` is deducted from `LeaveBalance`, the transaction is logged, and HR is notified of the withdrawal.

**Acceptance Scenarios**:
1. **Given** an employee has a request in `pending` status, **When** they view their encashment record, **Then** a "Withdraw" action button is accessible.
2. **Given** the employee clicks "Withdraw", **When** confirming in the withdrawal modal, **Then** the backend updates the request status to `cancelled`, stores `cancelledAt` and `cancelledBy`, reverses the `encashedDays` hold in `LeaveBalance`, and toasts confirmation.
3. **Given** a request is already `approved`, `processed`, or `rejected`, **When** the employee views it, **Then** the "Withdraw" action is completely hidden and direct API calls to cancel return HTTP 400.

---

### User Story 5 - Detailed Request Inspection Dossier Modal (Priority: P2)

As an authorized HR/Admin reviewer or employee, when clicking on an encashment request, I want to open a comprehensive Inspection Dossier Modal showing full employee details, leave balance breakdown, salary daily rate derivation snapshot, workflow trail, and payroll reference, so that all decision context is available in one centered, responsive modal.

**Why this priority**:
Enterprise auditors and managers require evidence-based justification before clearing payouts. A detailed modal eliminates guesswork by showing the exact basic salary snapshot and unutilized leave entitlement at the time of request.

**Independent Test**:
Can be tested by clicking "Inspect Dossier" on any encashment row, verifying the modal opens with Employee Profile, Quota Breakdown (Allocated, Carried, Used, Pending, Encashed, Remaining), Financial Calculation Breakdown (Basic Salary, Division by 30, Daily Rate, Total Payout), Workflow Trail (Submitted, Approved/Rejected with actor and timestamp), and Payroll Linking details.

**Acceptance Scenarios**:
1. **Given** a user clicks "Inspect Dossier", **When** the modal renders, **Then** it presents clean tabbed/card sections formatted with Enterprise Slate and Elvara Emerald badges without overflowing or clipping the viewport.
2. **Given** an employee views the modal for their own request, **When** their role does not have salary viewing permissions (`salary.view`), **Then** confidential salary breakdown details are protected, displaying only the approved days and estimated total payout without exposing raw basic salary components.
3. **Given** an approved or processed encashment is inspected, **When** linked to an M9 Payroll Run, **Then** the modal displays the Payroll Run Month/Year, Payroll Reference, and Payment Status (`In Payroll` / `Paid`).

---

### User Story 6 - M9 Payroll Integration & Disbursed Payment Lifecycle (Priority: P3)

As a Payroll Officer running monthly payroll (M9), I want all `approved` leave encashments to be automatically detected and included as taxable/one-time earnings in the employee's payslip, updating their encashment status to `processed` and payment status to `in_payroll`, and transitioning to `paid` upon payroll disbursement, so that employees are paid accurately without duplicate or manual entries.

**Why this priority**:
Leave encashment is meaningless without payroll settlement. Seamless integration ensures that approved leave encashments flow directly into payslips, respect payroll locking, and revert safely if a draft payroll run is deleted or re-executed.

**Independent Test**:
Can be tested by approving an encashment of PKR 15,000, creating an M9 Monthly Payroll Run, verifying the Pre-Payroll Audit and generated payslip include `Leave Encashment (X days) = PKR 15,000`, checking that the encashment status updates to `processed` with `payrollRunId`, and verifying that deleting the draft payroll run reverts the encashment to `approved` and clears `payrollRunId`.

**Acceptance Scenarios**:
1. **Given** an approved leave encashment exists with `payrollRunId: null`, **When** the monthly payroll processor executes, **Then** it creates an earning item `Leave Encashment (X days)` under category `encashment`, attaches `payrollRunId`, and sets encashment status to `processed`.
2. **Given** the payroll run is disbursed / marked paid, **When** payment completes, **Then** the encashment's `paymentStatus` updates to `paid`.
3. **Given** a draft payroll run containing an encashment is deleted by Super Admin, **When** the rollback completes, **Then** the encashment record reverts to `status: 'approved'` and `payrollRunId: null`, allowing it to be processed in a subsequent run without loss of data.

---

### User Story 7 - Analytics KPIs & Comprehensive CSV/Excel Export (Priority: P3)

As an HR Executive or Department Head, I want real-time KPI metrics (Total Approved Payout, Pending Requests, Total Encashed Days, Processed Payroll Value) and a filtered CSV/Excel export capability, so that I can perform fiscal year-end leave monetization reporting and budget forecasting.

**Why this priority**:
Finance and executive management require year-end leave liability analytics and downloadable audit spreadsheets for statutory and financial compliance.

**Independent Test**:
Can be tested by opening the encashment dashboard, verifying the KPI card figures match database records, applying filters (e.g. status: Approved, Year: 2026), clicking "Export", and verifying that the downloaded CSV/Excel file accurately reflects the filtered rows with proper currency headers and sums.

**Acceptance Scenarios**:
1. **Given** the encashment dashboard loads, **When** rendering KPI summary cards, **Then** it calculates:
   - Total Approved Payout (in PKR) for the selected year.
   - Total Pending Requests awaiting decision.
   - Total Encashed Days cleared.
   - Employee's remaining personal encashment cap.
2. **Given** an authorized user with `leave.encash:all` or `report.view` clicks "Export", **When** downloading the report, **Then** a formatted file containing Reference No, Employee Name, Code, Department, Leave Category, Days, Daily Rate, Total Payout, Status, Approval Date, and Payment Status is generated.

---

## Edge Cases

- **Zero or Insufficient Unutilized Quota**: If an employee has 14 allocated days but 10 are used and 4 are pending approval, unutilized balance is `0`. Encashment modal disables submission with a clear warning explaining pending leave deductions.
- **Probationary / Ineligible Employment Status**: If corporate policy or leave type requires completed probation (or if `probationLeaveAllowed: false`), employees on probation are restricted from encashment.
- **Negative or Fractional Days**: System enforces a minimum of `0.5` days, maximum of `min(availableDays, remainingCap)`, and step size of `0.5` days. Negative numbers or zero are rejected on frontend and backend schemas.
- **Salary Adjustments Between Request & Approval**: The daily rate snapshot is captured at submission and re-verified at approval time. If basic salary changes, the approval modal explicitly displays the original vs recalculated payout, ensuring financial transparency.
- **Concurrent Submissions**: Handled with atomic MongoDB `$inc` operations and uniqueness constraints on `{ employeeId, year, leaveTypeId, status: 'pending' }` to prevent race conditions from generating duplicate pending requests.
- **Non-Paid Leave Categories**: Non-paid leave categories (e.g. Unpaid Leave, Loss of Pay) or leave types configured with `encashmentAllowed: false` are strictly excluded from the category selector.
- **Self-Approval Prevention**: The backend explicitly validates `String(applicant.employeeId) !== String(decider.employeeId)` unless the decider is Super Admin, preventing HR personnel from self-authorizing encashment payouts.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST provide an employee-facing Leave Encashment interface at `/leaves/encashment` accessible to users with `leave.encash` permission.
- **FR-002**: System MUST dynamically load only active, paid leave categories (`isPaid: true`) that permit year-end encashment under corporate policy.
- **FR-003**: System MUST calculate the authoritative daily salary rate on the backend using the active salary structure formula: `Basic Salary (in paisa) ÷ 30`.
- **FR-004**: System MUST store all monetary amounts as integer paisa (PKR = paisa ÷ 100) to eliminate floating-point arithmetic errors.
- **FR-005**: System MUST compute available encashable days as `Math.max(0, (allocatedDays + carriedForwardDays) - usedDays - pendingDays - encashedDays)`.
- **FR-006**: System MUST enforce corporate yearly encashment limits configured in `SettingService` (`leavePolicy.maxEncashableDays`, default `15` days per fiscal year).
- **FR-007**: System MUST generate a sequential, human-readable reference number (e.g. `ENC-2026-0001`) for every submitted encashment request.
- **FR-008**: System MUST atomically update `balances.$.encashedDays` in `LeaveBalance` upon request submission to reserve the requested quota immediately.
- **FR-009**: System MUST provide a live payout simulation preview on the client reflecting requested days multiplied by the daily rate.
- **FR-010**: System MUST enforce a 4-state request status lifecycle: `pending` -> `approved` -> `processed` -> `rejected`, with optional `cancelled` withdrawal.
- **FR-011**: System MUST enforce a 3-state payment status lifecycle: `unpaid` -> `in_payroll` -> `paid`.
- **FR-012**: System MUST require a mandatory rejection justification reason (minimum 5 characters, maximum 1000 characters) when an encashment request is rejected.
- **FR-013**: System MUST automatically restore held leave days (`$inc: { 'balances.$.encashedDays': -days }`) upon rejection or cancellation.
- **FR-014**: System MUST prevent non-Super Admin users from approving or rejecting their own encashment requests.
- **FR-015**: System MUST permit Super Admin users to directly approve, reject, or request encashments without secondary approvals or circular hierarchy restrictions.
- **FR-016**: System MUST integrate approved encashments with the M9 Payroll module, adding an earning item categorized as `encashment` to the employee's payslip.
- **FR-017**: System MUST attach the `payrollRunId` to the encashment record when included in a payroll run and update status to `processed`.
- **FR-018**: System MUST automatically revert encashments to `status: 'approved'` and clear `payrollRunId` if a draft payroll run is deleted or rolled back.
- **FR-019**: System MUST provide server-side pagination with selectable limits (`10`, `25`, `50`, `100`), returning `items` and `meta: { page, limit, total, totalPages }`.
- **FR-020**: System MUST support multi-criteria filtering: fiscal year, leave type, department, request status, and payment status.
- **FR-021**: System MUST provide live search across Employee Name, Employee Code, and Encashment Reference Number.
- **FR-022**: System MUST render active tabs with high-contrast Elvara Emerald branding (`bg-[#00C471] text-white shadow-emerald-500/25`) in light and dark mode.
- **FR-023**: System MUST provide an Inspection Dossier Modal displaying complete applicant identity, quota ledger, calculation snapshot, and workflow history.
- **FR-024**: System MUST record immutable audit log entries (`LEAVE_ENCASH_REQUEST`, `LEAVE_ENCASH_APPROVE`, `LEAVE_ENCASH_REJECT`, `LEAVE_ENCASH_CANCEL`) for every state change.
- **FR-025**: System MUST dispatch in-app and email notifications to relevant parties upon request submission, approval, rejection, and payroll disbursement.
- **FR-026**: System MUST support single-click CSV/Excel export of filtered encashment records with proper currency formatting and column headers.
- **FR-027**: System MUST protect sensitive salary breakdown figures from employees who lack permission to view basic salary components.
- **FR-028**: System MUST allow employees to withdraw/cancel their pending encashment requests prior to approval or payroll execution.
- **FR-029**: System MUST prevent duplicate encashment payout entries for the same request across concurrent payroll cycles.
- **FR-030**: System MUST pass all automated unit, integration, and E2E regression tests with zero lint and build errors.

---

## Non-Functional Requirements & Design Tokens

- **Design System**: Elvara Emerald (`#00C471`, hover `#049856`) primary branding, Enterprise Slate surfaces (`bg-slate-50` / `dark:bg-slate-900`), and rounded-2xl cards.
- **Responsive Standard**: 100% responsive across mobile (375px+), tablet, and desktop (1440px+). Modals must feature pinned headers/footers with internal scrolling.
- **Zero Float Drift**: 100% integer paisa arithmetic on backend (`1 PKR = 100 paisa`).
- **Security & RBAC**:
  - Employee scope: `leave.encash` (`own`)
  - HR Manager / Reviewer scope: `leave.encash` (`all`)
  - Super Admin: full administrative privilege
