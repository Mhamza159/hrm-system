# Plan 42-21 Execution Summary: Timesheet Entry (Weekly Grid) & Manager Approvals

## 1. Overview
- **Module:** M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Rows 22.3 and 22.4)
- **Phase:** Phase 42 · Plan 42-21
- **Status:** **100% COMPLETE & VERIFIED**
- **Verification Baseline:**
  - Automated Vitest E2E Suite: 8/8 tests passing (`backend/tests/timesheets.workflow.e2e.test.js`)
  - Oxlint Check: 0 errors across 524 files
  - Production Build: Clean Vite build (`dist` generated in 23.70s with zero errors)
  - Playwright Live Verification: Screenshots captured for Weekly Grid (`my-timesheet-weekly-grid-live.png`) and Approvals Queue (`timesheet-approvals-queue-live.png`)

---

## 2. Key Deliverables & Architecture

### A. Dynamic Task Attribution & Automatic `Task.actualHours` Rollup
1. **Dynamic Task Picker in Grid (`TimesheetWeeklyGrid.jsx`):**
   - Automatically queries active tasks for the selected project using `useGetTasksQuery({ projectId, limit: 100 })`.
   - Allows attributing daily work hours directly to specific tasks (`taskId`) or logging general project hours.
   - Attributed tasks are visually tagged on daily entry cards with task codes (`[TSK-001]`).
2. **Aggregator Engine (`rollupTaskActualHours` in `project.service.js`):**
   - Calculates the exact sum of all approved, non-deleted timesheet entries linked to a `taskId`.
   - Automatically synchronizes `Task.actualHours` upon single timesheet approval (`decideTimesheet`) and batch approval (`batchDecideTimesheets`).

### B. Business Invariant Enforcement
1. **Daily 24.0h Cumulative Cap:**
   - Both backend service and frontend validate that cumulative logged hours for an employee across all projects on any calendar day cannot exceed 24.0 hours.
2. **Project Roster Isolation:**
   - Enforces that non-members (unless Super Admin) cannot log time to a project (HTTP 403).
3. **Segregation of Duties (Strict Self-Approval Ban):**
   - Strict 403 guard in both single-decide and batch-decide preventing managers from approving or rejecting their own timesheet submissions.
4. **Approval Immutability:**
   - Approved timesheets are permanently locked (`status = 'approved'`); any attempt to modify or delete returns HTTP 400.

### C. Manager Batch Decision Engine
- **Endpoints:** `PUT /api/v1/timesheets/batch-decide` and `PATCH /api/v1/timesheets/batch-decide`
- **Controller & Service (`batchDecideTimesheets`):**
  - Accepts an array of timesheet IDs (`ids`), decision (`approved` | `rejected`), and mandatory rejection reason ($\ge 3$ characters if rejected).
  - Validates permissions (`timesheet.approve`) and department / direct-report reporting hierarchy.
  - Atomically updates status, triggers `rollupTaskActualHours` for all affected tasks, sends grouped employee notifications, and writes audit logs.

### D. Elvara Emerald Craft Standards & Redesigned UI
1. **Weekly Grid (`MyTimesheetPage.jsx` & `TimesheetWeeklyGrid.jsx`):**
   - Upgraded to `#00C471`, `rounded-2xl`, hairline borders.
   - Dynamic task selector in quick-log bar.
   - Daily capacity indicator: 🟢 Standard 8.0h, 🟡 Under-capacity, 🔵 Overtime, 🔴 Over 24h cap warning.
   - Summary card with weekly grand total and pacing calculation.
2. **Approvals Queue (`TimesheetApprovalsPage.jsx`):**
   - Dual view modes: Grouped Weekly View (Default) vs Flat Table View.
   - Groups pending logs by **Employee + WeekNumber** with total hours and billable breakdown.
   - Single-click **"Approve Week (X.Xh)"** button calling batch-decide.
   - Multi-select checkboxes for batch approval of selected groups or individual logs.
   - Accordion expansion to inspect daily breakdown.
3. **Inspection Modal (`TimesheetDecisionModal.jsx`):**
   - Centered `rounded-3xl` modal with `z-[100]`, backdrop blur, and `useModalDismiss` (Escape/backdrop dismissal).
   - Shows Employee `PersonAvatar`, project code badge, task attribution pill, hours, and work description.
   - Clean Approve / Reject toggle with mandatory rejection comment validation.

---

## 3. Verification Artifacts & Test Evidence
- **Vitest E2E Suite:** `backend/tests/timesheets.workflow.e2e.test.js` (8/8 tests green in 32.08s):
  1. `Test 1: Project member logs daily timesheet entry linked to task` (✓)
  2. `Test 2: Enforces daily 24.0h cumulative cap (rejects 25h attempt)` (✓)
  3. `Test 3: Enforces project roster isolation (non-member employee is blocked with 403)` (✓)
  4. `Test 4: Employee logs second entry for the week and submits entire week for approval` (✓)
  5. `Test 5: Segregation of duties - Manager cannot approve own timesheet submissions (403)` (✓)
  6. `Test 6: Manager batch-approves subordinate timesheet entries via PUT /batch-decide` (✓)
  7. `Test 7: Automatic Task.actualHours Rollup updates task hours to match approved timesheets` (✓)
  8. `Test 8: Approved timesheet immutability - Cannot edit or delete locked approved logs` (✓)
- **Oxlint & Vite Build:** 0 oxlint errors; production build generated in 23.70s (`dist/assets/index-Cev8Ei8H.js`).
- **Playwright Live Screenshots:**
  - `my-timesheet-weekly-grid-live.png`
  - `timesheet-approvals-queue-live.png`
