# Phase 43: Exit Settlement & Payroll Reports - Context

**Gathered:** 2026-12-01
**Status:** Ready for planning
**Source:** PRD Express Path (.planning/phases/43-payroll-module-run-detail-exit-settlements-reports-complete/43-PRD.md)

<domain>
## Phase Boundary

Audit, fix, complete and redesign the **Exit Settlement** (`/payroll/settlement`) and **Payroll Reports** (`/payroll/reports`) sections of the existing Payroll module — frontend, backend, database, calculations, workflows, permissions and integrations — inside the current MERN architecture. Not a new app, not a second payroll engine.

Delivers: exit eligibility from real resignation/termination + exit clearance records; a backend-calculated, snapshotted, auditable final settlement (salary to last working day, approved encashment, notice adjustment, remaining loan/advance balance, approved unpaid reimbursements, configured gratuity/PF, configured tax/statutory); an approval → ready-for-payment → paid lifecycle with Super Admin exception; adjustments with reasons; a settlement statement (print/PDF); a redesigned listing and detail view; and an audited, accurate, filterable, exportable Payroll Reports section with real charts and drilldowns. Full requirements: 43-PRD.md (26 sections) — it is the authoritative scope.

</domain>

<decisions>
## Implementation Decisions

Every item in 43-PRD.md is locked. Grouped summary (the PRD wording governs on any conflict):

### Audit-first & architecture
- Read the documentation (design, UI reference, RBAC/PBAC matrix, payroll, lifecycle/resignation/exit, attendance/leave, encashment, salary, tax, approval workflow, settings, audit log) and inspect the full implementation before changing code. Produce an inventory: existing / missing / incomplete integration / incorrect calculation / UI problems.
- Never assume a feature works because a button, tab or report is visible.
- Reuse the existing payroll calculation engine (`payrollProcessor.js`, `taxCalculator.js`, `contributionsCalculator.js`, `payrollCycle.js`) and rounding; no second engine, no duplicate financial tables if existing services cover it.

### Exit eligibility & initiation
- Settlement listing shows only employees with a real exit event (resignation/termination/retirement if supported) from actual DB records; no accidental entry without an exit event.
- Show (where authorized): name, code, photo, department, designation, employment type, reporting manager, exit type, resignation/termination date, last working date, notice status, clearance status, settlement status.
- Determine and enforce: manual vs automatic initiation, whether clearance must complete first, whether pending clearance blocks, documented exceptions only, no duplicate settlement records.

### Final salary calculation (critical)
- Use salary in effect (structure effective dates), payroll period, last working date, payable days, attendance, unpaid leave, approved leave, absence deductions, overtime if configured — same rules as normal payroll.
- Never pay beyond the employment end date; partial months correct; no duplicate earnings/deductions; prevent double payment if part of the final period was already paid.

### Settlement components
- Pending salary / allowances / approved earnings.
- Leave encashment: only approved per policy; pending requests not finalized; previously encashed/paid days never encashed twice.
- Notice period: required/served/remaining/waiver/recovery/payment only per existing resignation/termination policy; not assumed for everyone.
- Loans & advances: recover remaining balance (not original amount), no duplicate recovery.
- Reimbursements: only approved, unpaid, eligible claims.
- Gratuity / PF / terminal benefits: integrate only configured rules; if required but unconfigured, report missing business rules before implementing — no invented rates/eligibility.
- Tax/statutory: from existing configuration, never hardcoded.

### Calculation summary & accuracy
- Backend computes all amounts; frontend amounts never trusted.
- Summary separates Earnings/Payables from Deductions/Recoveries with totals, net, currency, calculation date, payroll period.
- Snapshots at approval stages, calculation history, correct rounding/precision, no silent change to finalized settlements, no negative/duplicate amounts unless policy allows, manual adjustments clearly marked with reasons.

### Exit clearance
- Reuse existing exit clearance (offboarding checklist) records; show status, pending departments, outstanding items (assets, loans, expenses, recoveries); block completion while mandatory items are pending; exceptions only via authorized workflow with who/why recorded. No duplicate clearance module.

### Approval workflow
- Use existing statuses where available; add only required stages, no conflicting duplicates.
- Reviewer actions as permitted: view, review breakdown/clearance/documents, comment, request correction, approve, reject, hold, return.
- Exact RBAC/PBAC, hierarchy, no prohibited self-approval, full history (actor, time, action, comment), no client-side status manipulation.
- **Super Admin exception:** Super Admin can perform authorized settlement actions without HR/other approval; other roles' workflows unchanged.

### Adjustments & recalculation
- Controlled adjustments (extra earnings/deductions, recovery/salary/encashment corrections) with mandatory reason, actor, before/after, recalculation, re-authorization, re-approval if workflow requires, original snapshot preserved, no post-finalization edits, never a free-edit of the net amount.

### Payment
- Statuses per existing payroll/payment conventions (ready, initiated/processing, paid, failed, on hold, partially paid if supported).
- Record reference, date, method, bank reference, amount, currency, processed by, remarks, documents.
- Approval ≠ paid; no duplicate payment; safe failure handling; authorized corrections/reversals; full financial history.

### Settlement statement
- Printable statement + PDF via existing PDF infrastructure (`payslipPdf.service.js` pattern), company branding, correct totals/currency, finalized version only, download/print permission-gated, no confidential leakage.

### Exit Settlement UI
- Listing columns per PRD §12 (financial columns only for authorized users); search (name, code, reference); filters (department, exit type, settlement/approval/clearance/payment status, date range); sorting; server-side pagination; accurate counts; permission-gated export.
- Detail page/modal: employee, exit, clearance, salary breakdown, encashment, deductions/recoveries, summary, approval history, payment, documents, activity — aligned, responsive, scrollable, clear action hierarchy, back buttons. Keep existing working actions.

### Payroll Reports
- Audit the 23 listed reports; implement missing ones that the HRMS requirements need; reuse existing report services; no duplicates of reports in other modules.
- For every report: DB source → query → API → UI mapping → compare to records → totals → filters (date, employee, department, status) → currency/rounding → duplicates → archived employees → finalized periods only where finalized values are implied.
- Payroll summary, employee-wise, department-wise (correct department relationship for the period), salary register (finalized records), variance (correct periods, no drafts), exit settlement report (each settlement counted once, by state).
- Filters are real backend params, combinable, resettable, pagination keeps them, timezone-safe dates, empty vs error states distinguished, no unauthorized search exposure.
- Charts only with real aggregated data that matches tables, labeled with units/ranges, drilldown, no placeholders, hidden when insufficient data, no restricted leakage.
- Export (Excel/PDF/CSV/print): same records and totals as screen, filters applied, title/range/generated-at/company info, permission enforced in backend, export hidden without permission.
- Drilldowns use correct IDs, keep filter context, enforce URL/API authorization, back navigation.

### Authorization (both sections)
- Map every feature to **existing** permission definitions (`backend/src/shared/permissions.js`, roles seed, docs matrix); no invented permission names; no hardcoded role checks; record-level PBAC; hide (not disable) unauthorized pages/tabs/buttons/columns/fields; enforce independently in backend; protect direct URLs/APIs; no leakage via charts/totals/exports/drilldowns; revocation honored; Super Admin behavior preserved. Absent/ambiguous permissions are reported as gaps, not invented.

### UI standards
- Existing design system (DESIGN.md, docs/UI-REFERENCE.md); consistent headers, back buttons, aligned tables, consistent pills/badges/buttons, properly sized centered modals, responsive, clear empty/loading/error states. Remove misalignment, inconsistent colors, unnecessary icons, duplicate actions, excessive shadows, random gradients, decorative cards, fake charts, unclear labels, raw backend data.

### Notifications & activity
- Use the central notification (`notify` service) and audit log (`recordAuditLog`) systems for the settlement lifecycle events listed in PRD §22 and for report exports where required; record actor, time, reference, before/after, reason; no duplicate notifications.

### Verification
- Cross-module scenarios in PRD §23 and the test matrix in PRD §24; run existing tests, add regression tests; nothing claimed verified unless actually tested. Final report per PRD §26.

### Claude's Discretion
- Exact data model shape for settlement snapshots/adjustments/payments (extend existing models where reasonable).
- Split of work into plans/waves, file decomposition, component reuse.
- Chart library choice (recharts@2.15.3 is already installed and used).
- Which of the 23 reports to implement vs fold into an existing one, justified against HRMS requirements (FRD/MODULES/BUILD-GUIDE).
- Visual design details within the existing emerald theme.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope
- `.planning/phases/43-payroll-module-run-detail-exit-settlements-reports-complete/43-PRD.md` — authoritative, full requirements (26 sections)
- `.planning/ROADMAP.md` — Phase 43 entry

### Design system
- `DESIGN.md` — design tokens and rules (the PRD's `Docs/design.md`)
- `docs/UI-REFERENCE.md` and `docs/ui-reference.png` — UI reference (the PRD's `Docs/UI-reference.md`)

### Requirements, modules & authorization
- `docs/FRD.md` — functional requirements (payroll, settlement, reports)
- `docs/MODULES.md` — module inventory
- `docs/BUILD-GUIDE.md` — build rows for payroll (M9), offboarding, reports
- `docs/TECH-SPEC.md` — architecture, API and data conventions
- `docs/ROLE-PERMISSION-VISIBILITY-MATRIX.md` — RBAC/PBAC visibility matrix
- `backend/src/shared/permissions.js` — permission catalogue (source of truth for names)
- `backend/src/seed/roles.seed.js` — default role → permission/scope grants

### Feature specs
- `.specify/specs/10-payroll/spec.md`, `plan.md`, `tasks.md` — payroll, settlement, reports spec
- `.specify/specs/33-payroll-ui-craft-and-lifecycle-management/` — payroll UI/lifecycle spec
- `.specify/specs/19-onboarding-offboarding/spec.md`, `plan.md`, `tasks.md` — resignation, exit clearance
- `.specify/specs/13-Loans/spec.md`, `plan.md`; `.specify/specs/25-loans-and-advances-ui-and-settlement/spec.md`, `plan.md` — loans/advances and their settlement
- `.specify/specs/14-Expenses/tasks.md`; `.specify/specs/27-expenses-ui-craft-and-details/` — reimbursements
- `.specify/specs/36-leave-encashment-module/spec.md`, `plan.md`, `tasks.md` — leave encashment
- `docs/specs/SPEC-pre-payroll-audit-console.md` — pre-payroll audit console

### Existing implementation (inspect before changing)
- Backend payroll: `backend/src/modules/payroll/` (payroll.routes.js `/final-settlement/:id`, payroll.service.js, payroll.controller.js, payrollProcessor.js, payrollCycle.js, taxCalculator.js, contributionsCalculator.js, bankSheet.service.js, payslipPdf.service.js, salaryStructure.routes.js)
- Backend reports: `backend/src/modules/reports/` (reports.routes.js `/:type`, `/:type/inspect`, reports.service.js)
- Backend offboarding: `backend/src/modules/onboarding/` and `backend/src/models/resignation.model.js`, `checklist.model.js`
- Related models: `payrollRun.model.js`, `payslip.model.js`, `salaryStructure.model.js`, `leaveEncashment.model.js`, `loan.model.js`, `expense.model.js`, `auditLog.model.js`, `notification.model.js`, `employee.model.js`
- Frontend: `frontend/src/features/payroll/pages/FinalSettlementPage.jsx`, `PayrollReportsPage.jsx`, `components/SettlementGratuityModal.jsx`, `components/BankAdviceExportModal.jsx`, `payrollApi.js`; `frontend/src/features/onboarding/pages/OffboardingPage.jsx`, `ResignationPage.jsx`, `components/ExitClearanceDetailModal.jsx`, `ResignationDetailModal.jsx`
- Existing tests: `backend/tests/payroll.*.test.js`, `reports.test.js`, `reports.analytics.test.js`, `leave.report.test.js`, `m18*` offboarding tests

</canonical_refs>

<specifics>
## Specific Ideas

Conventions established in the immediately preceding payroll work (Payroll Overview + Salary Structures), which this phase must follow:

- **PBAC on the frontend:** CASL `can()` ignores scope. Use `usePermission().canScope(action, 'all')` for company-wide gates; wrap pages that need company-wide access in a `canScope` check rendering `PermissionDeniedState`.
- **PBAC on the backend:** decide visibility by permission scope (`checkPermission` + scope helpers), never by role name. Nobody but Super Admin changes or approves their own pay (`assertNotOwnSalary`-style guard in `payroll.service.js`).
- **Salary in effect:** use `salaryInEffectFilter(cycleEnd)` + `latestPerEmployee()` from `payrollCycle.js` — a structure dated after the period must not be paid for it.
- **Encashment linkage:** encashments are linked to runs via `payrollRunId`/`paymentStatus` (`unpaid` → `in_payroll` → `paid`); settlement must respect this so days are never paid twice.
- **Shared UI:** `PageHeader`, `BackButton`, `ConfirmDialog` (variants: default/emerald, `warning` amber for reversible, `danger` with `requireText="DELETE"`), `PersonAvatar`, `ScreenSkeleton`, `RefreshButton`, `features/payroll/components/PayrollParts.jsx` (`formatPkr`, `MONTHS`, `RunStatusBadge`, `MonthStamp`, `Pager`), `SalaryFields.jsx`. RTK Query `currentData` (not `data`) for argument-driven lists. Money is integer paisa end to end.
- **Theme:** emerald `#00C471` / hover `#049856`, slate neutrals; no invalid Tailwind fractions (`p-4.5`, `w-13`), no undefined shadcn tokens.
- **E2E:** Playwright (`frontend/playwright.config.js`, `frontend/e2e/*.spec.js`) against the isolated database launched by `backend/src/scripts/e2eEncashmentServer.js` (`npm run e2e:server`, port 5055, DB `hrm_e2e_encashment`, seeded users `sa|hr|emp|colleague|mgr|noenc|narrow|newbie @e2e.test`). Extend that seed for resignation/clearance/settlement fixtures. Backend tests use `hrm_test_*` DBs (forced by `tests/setup.js`).
- **Safety:** the developer `.env` points at a database named `hrm_production`; never run scripts or tests against it.

</specifics>

<deferred>
## Deferred Ideas

- Payroll Run Detail page and My Payslips redesign — not in this PRD; candidates for a later phase.

</deferred>

---

*Phase: 43-exit-settlement-payroll-reports*
*Context gathered: 2026-12-01 via PRD Express Path*
