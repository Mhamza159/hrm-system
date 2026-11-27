# Plan 42-22 Execution Summary: Projects & Timesheets Analytics Dashboard — Complete UI/UX Overhaul, Mathematical Accuracy Audit & Full-Stack Integration

## 1. Overview
- **Module:** M22 Projects & Timesheets (`BUILD-GUIDE.md` Section 23 · Rows 22.1 to 22.7)
- **Phase:** Phase 42 · Plan 42-22
- **Status:** **100% COMPLETE & VERIFIED**
- **Verification Baseline:**
  - **Automated Vitest E2E Suite:** 8/8 tests passing (`backend/tests/analytics.dashboard.accuracy.e2e.test.js`)
  - **Oxlint Check:** 0 errors across all touched files
  - **Production Build:** Clean Vite build (`dist` generated in 33.43s with 0 errors)
  - **Playwright Live Verification:** Live screenshots captured for Bento-Grid View (`projects-dashboard-live.png`) and KPI Table View (`projects-dashboard-kpi-table-live.png`)

---

## 2. Key Deliverables & Architecture Hardening

### A. Mathematical Accuracy & Strict Invariant Protection
1. **Timesheet Hours Invariant (Widget 6):**
   - Corrected the Timesheet MongoDB aggregation pipeline in `analytics.service.js`.
   - Previously matched `{ status: { $ne: 'rejected' } }`, which erroneously counted `draft` and `submitted` entries.
   - Now strictly enforces `{ status: 'approved', isDeleted: false }`. Draft, submitted, and rejected hours are guaranteed to never inflate actual logged hours or billable utilization calculations.
2. **Project Completion Date Accuracy (Widget 1):**
   - Added `actualEndDate: { type: Date, default: null }` to Mongoose `Project` schema.
   - Evaluates on-time delivery rate by comparing `actualEndDate <= endDate` with deterministic fallback to `updatedAt <= endDate`.
3. **Overdue Task Accuracy (Widget 2 & 5):**
   - Strictly enforces that only uncompleted tasks (`status !== 'completed'`) whose `dueDate < now` are counted as overdue, preventing completed tasks from contaminating risk metrics.
4. **DAG Milestone Pacing (Widget 4):**
   - Populated `projectId` with `name code` on milestones.
   - Accurately computes pacing score: $\frac{\text{achieved} + [\text{unachieved} \land \text{dueDate} \ge \text{now}]}{N_{\text{total}}} \times 100$.

### B. Elvara Emerald Craft & Interactive Drill-Down Navigation
1. **Header Controls:**
   - Multi-timeframe switcher: `7d` | `30d` | `quarter` | `year`.
   - Multi-department filter dropdown dynamically populated via `useGetDepartmentsQuery`.
   - View switcher between Visual Bento Grid and Dense Master Charters Table.
   - Refresh button with animated spin icon during active refetching.
2. **Interactive Drill-Down Navigation:**
   - Every metric card, status pill, chart segment, and table row is wired with `useNavigate`:
     - Clicking Overdue count navigates to `/tasks?status=overdue`.
     - Clicking Active project pill navigates to `/projects?status=active`.
     - Clicking Stage bars (To Do, In Progress, Review, Completed) navigates to corresponding task status.
     - Clicking Logged hours navigates to `/timesheets/approvals`.
     - Clicking Utilization split navigates to `/reports/utilization`.
     - Clicking Assignee in workload heatmap navigates to `/tasks?assigneeId=<id>`.
     - Clicking Risk radar critical items navigates to `/tasks?priority=urgent`.
     - Clicking Charters Table row opens project overview at `/projects/:id`.
3. **Real-Time Cross-Module Cache Invalidation:**
   - RTK Query slice `projectsAnalyticsApi.js` provides tag `{ type: 'ProjectsDashboard', id: 'SUMMARY' }`.
   - All mutations in `projectsApi.js` (`createProject`, `updateProject`, `deleteProject`, `archiveProject`, `restoreProject`, `decideTimesheet`, `batchDecideTimesheets`) and `tasksApi.js` invalidate `ProjectsDashboard`, ensuring the dashboard reflects live system changes without requiring a manual page refresh.

---

## 3. Mandatory Widget Audit Ledger: Source, Formula, API, Permission & Test Verification

Per user instruction, below is the complete verification ledger for every widget:

| # | Widget Name | Visual Representation | Data Source (Model & Fields) | Exact Calculation Formula & Mathematical Definition | API Endpoint | RBAC/PBAC Permission & Scope | Test Verification Result (`analytics.dashboard.accuracy.e2e.test.js`) |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Project Health & Delivery** | Hero circular SVG ring, progress bar, 3 status pills (Active, Completed, Planning) | `Project`: `status`, `progress`, `endDate`, `actualEndDate`, `updatedAt`, `isDeleted` | $$\text{On-Time Delivery Rate} = \left( \frac{\sum [ \text{completed} \land \text{actualEndDate} \le \text{endDate} ]}{\sum \text{completed}} \right) \times 100$$<br>$$\text{Avg Active Progress} = \frac{\sum_{p \in \text{Active}} p.\text{progress}}{|\text{Active}|}$$ | `GET /api/v1/projects/analytics/dashboard` | `project.view`<br>Scopes: `all`, `department`, `team`, `own` | **PASS (1316ms)**<br>Verified 50% delivery rate on on-time vs late projects and accurate average progress calculation. |
| **2** | **Task Velocity & Throughput** | Dual KPI tiles ("Closed in Timeframe", "Overdue"), 4-segment stacked stage bar, cycle time footer | `Task`: `status`, `dueDate`, `createdAt`, `completedAt`, `updatedAt`, `isDeleted` | $$\text{Closed in Timeframe} = \sum [ \text{status} = 'completed' \land \text{completedAt} \ge T_{\text{start}} ]$$<br>$$\text{Overdue} = \sum [ \text{status} \ne 'completed' \land \text{dueDate} < \text{Now} ]$$<br>$$\text{Avg Cycle Time} = \frac{\sum (\text{completedAt} - \text{createdAt})}{N_{\text{done}}} \text{ in days}$$ | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (1433ms)**<br>Verified completed in timeframe, overdue count, and average cycle time in elapsed days. |
| **3** | **Resource Allocation Heatmap** | Assignee list with avatars, employee codes, active task chips, capacity status pills | `Task`: `assigneeIds`, `status`, `priority`<br>`Employee`: `name`, `employeeCode`, `avatar` | For each assignee $m$:<br>$$\text{Active Tasks}(m) = \sum [ m \in \text{task.assignees} \land \text{status} \ne 'completed' ]$$<br>$\text{Overloaded}$ if $> 5$, $\text{Balanced}$ if $2-5$, $\text{Underallocated}$ if $\le 1$ | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (1963ms)**<br>Verified assignees with $>5$ active tasks are flagged as Overloaded with rose alert badge. |
| **4** | **Milestone Achievement Pacing** | Pacing score pill (`X% on pace`), 4-column status grid, 14-day upcoming list | `Milestone`: `status`, `dueDate`, `projectId`, `isDeleted` | $$\text{Pacing Score} = \left( \frac{\text{achieved} + [ \text{unachieved} \land \text{dueDate} \ge \text{Now} ]}{N_{\text{total}}} \right) \times 100$$<br>$$\text{Upcoming 14d} = \{ m \mid 0 \le m.\text{dueDate} - \text{Now} \le 14\text{d} \}$$ | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (1672ms)**<br>Verified pacing score degradation on missed milestones and accurate 14-day deadline extraction. |
| **5** | **Priority Risk Radar** | 4-tier deadline proximity matrix (Overdue, <24h, 24-48h, 2-7d), urgent item cards | `Task`: `priority: ['high','urgent']`, `status \ne 'completed'`, `dueDate`, `isDeleted` | Proximity $\Delta t = \text{dueDate} - \text{Now}$:<br>$\text{Overdue}: \Delta t < 0$<br>$\text{Critical}: 0 \le \Delta t < 24\text{h}$<br>$\text{High Risk}: 24\text{h} \le \Delta t < 48\text{h}$<br>$\text{Upcoming}: 48\text{h} \le \Delta t \le 168\text{h}$ | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (1604ms)**<br>Verified proximity categorization and ascending due-date sort order on top risk items. |
| **6** | **Hours Burn & Estimation** | Estimated vs Logged cards, Billable split progress bar, Variance buffer footer | `Task`: `estimatedHours`<br>`Timesheet`: `hours`, `isBillable`, `status: 'approved'` | $$\text{Logged Hours} = \sum_{ts \in \text{approved}} ts.\text{hours}$$<br>$$\text{Utilization Rate} = \left( \frac{\text{Logged Hours}}{\text{Estimated Hours}} \right) \times 100$$<br>$$\text{Variance Buffer} = \text{Estimated} - \text{Logged}$$ | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (1899ms)**<br>**Critical Invariant Verified:** Draft (15h), Submitted (20h), and Rejected (5h) are completely ignored. Exactly 10.0 approved hours reported. |
| **7** | **Master Charters KPI Table** | High-density data table with Code, Name, Organization, Status, Progress, Budget, Schedule | `Project`: `code`, `name`, `departmentId`, `teamId`, `status`, `progress`, `startDate`, `endDate`, `budgetPaisa` | Direct scoped charter projection with PKR currency formatting (`budgetPaisa / 100`) and schedule bounds | `GET /api/v1/projects/analytics/dashboard` | `project.view` | **PASS (2455ms)**<br>Enforced PBAC scoping: Department Manager only sees department projects; Super Admin sees all. |

---

## 4. Verification & Automated Test Summary

```
 RUN  v3.2.7 backend/tests/analytics.dashboard.accuracy.e2e.test.js

 ✓ Phase 42 Plan 42-22: Projects & Timesheets Analytics Dashboard Accuracy E2E Suite (8 tests) 28435ms
   ✓ TEST 1: Should compute project health & on-time delivery rate with mathematical precision (1316ms)
   ✓ TEST 2: Should compute task velocity, overdue counts, and average cycle time in days (1433ms)
   ✓ TEST 3: Should accurately flag assignees with >5 active tasks as overloaded (1963ms)
   ✓ TEST 4: Should calculate milestone pacing score and identify critical deadlines in 14 days (1672ms)
   ✓ TEST 5: Should categorize high & urgent tasks by proximity and sort top items ascending (1604ms)
   ✓ TEST 6: CRITICAL INVARIANT: Should ONLY count approved timesheets towards logged hours (1899ms)
   ✓ TEST 7: Should enforce PBAC boundaries — Dept Manager must not see outsider department projects (2455ms)
   ✓ TEST 8: Should dynamically increment logged hours when a timesheet is approved (4187ms)

 Test Files  1 passed (1)
      Tests  8 passed (8)
   Duration  38.20s
```

- **Oxlint:** 0 errors across 524 files.
- **Production Vite Build:** 2206 modules transformed, built cleanly in 33.43s.
- **Playwright Visual Verification:** Captured live screenshots:
  - `projects-dashboard-live.png`: Bento-Grid layout with delivery ring, stage breakdown, workload heatmap, pacing radar, and hours burn.
  - `projects-dashboard-kpi-table-live.png`: Dense Master Charters Table with Department, Team, and PKR Budgeting.
