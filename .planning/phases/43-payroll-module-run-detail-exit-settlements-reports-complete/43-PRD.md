# Payroll Module – Exit Settlement & Payroll Reports
## Complete Functional Audit, Missing Features Implementation, UI/UX Redesign & Full-Stack Integration

> Source: provided by the user verbatim as the `/gsd-plan-phase` argument for Phase 43. Every requirement below is a locked requirement for this phase.

Perform a comprehensive audit, redesign, bug fixing, and full-stack implementation of the **Exit Settlement** and **Payroll Reports** sections inside the existing HRMS Payroll Module.

This is an existing HRMS project. Do not create a separate application, duplicate existing payroll functionality, or replace the current architecture.

The objective is to ensure that both sections are professionally designed, fully functional, financially accurate, properly integrated with the rest of the HRMS, and compliant with the existing business rules, RBAC, and PBAC documentation.

**Important:** Do not limit this task to UI improvements. Audit the complete frontend, backend, APIs, database, calculations, workflows, permissions, and module integrations. If an essential feature is missing, incomplete, incorrectly implemented, or not integrated, implement or fix it.

---

# Phase 1: Mandatory Documentation & Architecture Review

Before making any changes, read the complete relevant `Docs` folder.

Mandatory documentation:

1. `Docs/design.md`
2. `Docs/UI-reference.md`
3. Complete RBAC documentation.
4. Complete PBAC documentation.
5. Payroll Module documentation.
6. Employee Lifecycle documentation.
7. Employee Resignation and Exit Management documentation.
8. Attendance and Leave Management documentation.
9. Leave Encashment documentation.
10. Salary Structure and Compensation documentation.
11. Tax and statutory deduction documentation, if available.
12. Approval Workflow documentation.
13. Organizational Settings documentation.
14. Audit Log and Activity History documentation.

Inspect the existing implementation:

- Exit Settlement frontend pages and components.
- Payroll Reports pages and components.
- Backend routes, controllers, services, and APIs.
- Database models and relationships.
- Employee lifecycle and resignation records.
- Attendance and leave records.
- Salary structures and payroll components.
- Payroll processing and approval workflow.
- Payroll history and payslip records.
- Leave encashment records.
- Loan, advance, and deduction records, if supported.
- Tax and statutory deduction configurations, if supported.
- Payment tracking and payroll transaction records.
- Existing report generation and export services.
- Notification and audit history infrastructure.

Prepare an inventory of existing features, missing features, incomplete integrations, incorrect calculations, and UI problems.

Do not assume a feature works just because a button, tab, or report is visible.

# Phase 2: Exit Settlement – Complete Functional Audit

Audit the complete Exit Settlement workflow from employee resignation/termination through final settlement and payment.

Verify whether the existing system supports:

- Employee exit identification.
- Exit eligibility.
- Final working date.
- Last payable date.
- Settlement initiation.
- Final salary calculation.
- Pending salary and dues.
- Leave encashment, where applicable.
- Allowances and reimbursements, where applicable.
- Deductions.
- Loans and salary advances.
- Notice period adjustment.
- Other recoveries, where applicable.
- Gratuity or other terminal benefits, if configured.
- Tax/statutory deductions, if configured.
- Final net settlement.
- Settlement review and approval.
- Payment processing.
- Payment status tracking.
- Settlement statement generation.
- Final settlement history.
- Audit trail.

Identify missing, duplicated, incorrect, or partially implemented features.

Do not invent financial components or assume that every organization uses the same settlement rules.

# Phase 3: Employee Exit Eligibility & Settlement Initiation

Audit how Exit Settlement obtains employee exit information.

Verify integration with:

- Resignation.
- Termination.
- Retirement, if supported.
- Employee Lifecycle.
- Notice Period.
- Exit Clearance.
- Final Working Day.
- Employee Employment Status.
- Payroll.

### Employee Selection

The Exit Settlement listing should display eligible employees whose exit process requires settlement.

Show relevant information where authorized:

- Employee Name.
- Employee Code.
- Profile Photo.
- Department.
- Designation.
- Employment Type.
- Reporting Manager.
- Exit Type.
- Resignation/Termination Date.
- Last Working Date.
- Notice Period Status.
- Exit Clearance Status.
- Settlement Status.

Use actual database records.

Do not allow employees with no applicable exit event to enter settlement processing accidentally.

### Settlement Initiation

Verify:

1. How settlement is initiated.
2. Whether it is automatically created or manually initiated.
3. Whether the employee must complete exit clearance first.
4. Whether pending clearances block settlement.
5. Whether authorized users can initiate settlement despite incomplete clearance under documented exceptions.
6. Whether duplicate settlement records can be created.

Follow existing workflow and policy rules.

# Phase 4: Final Salary Calculation

This is a critical financial component.

Audit and implement the complete final salary calculation using the existing payroll calculation engine.

Verify:

- Employee salary structure.
- Basic salary.
- Applicable gross salary.
- Salary components.
- Allowances.
- Effective salary changes.
- Payroll period.
- Last working date.
- Final payable days.
- Attendance records.
- Unpaid leave.
- Approved leave treatment.
- Absence deductions.
- Overtime, if configured.
- Other payable earnings.
- Applicable deductions.

### Salary Calculation Requirements

- Determine the correct salary basis from existing payroll configuration.
- Calculate payable salary for the applicable period.
- Respect the final working date and salary effective dates.
- Avoid paying for days beyond the applicable employment end date.
- Handle partial months correctly.
- Follow the existing attendance and leave deduction rules.
- Avoid duplicate earnings and deductions.
- Use the same payroll calculation engine and rounding rules wherever possible.

Do not introduce a separate calculation formula that produces results different from normal payroll.

If the employee has already received part of the final period's salary, prevent double payment.

# Phase 5: Final Settlement Components

Audit all possible settlement components and implement the ones required by existing policies and organizational configuration.

### A. Pending Salary

- Unpaid salary.
- Remaining salary for the final payroll period.
- Outstanding approved earnings.
- Applicable allowances.
- Other payable compensation.

### B. Leave Encashment

Integrate with the existing Leave Encashment and Leave Management modules.

Verify:

- Eligible leave types.
- Encashable leave balance.
- Previously encashed days.
- Remaining eligible days.
- Applicable encashment formula.
- Daily rate.
- Approved encashment records.
- Pending encashment requests.
- Already paid encashment amounts.

Prevent the same leave days from being encashed twice.

Do not automatically include pending leave encashment requests as finalized payable amounts.

Only include encashment according to the applicable policy and approved workflow.

### C. Notice Period Adjustment

Audit notice period rules.

Where applicable, support:

- Notice period required.
- Notice period served.
- Notice period remaining.
- Notice period waiver.
- Notice period recovery.
- Notice period payment, if applicable.
- Notice period deduction.
- Authorized exceptions.

Do not assume that every employee leaving the organization must pay a notice period recovery.

Use existing resignation and termination policies.

### D. Loans & Salary Advances

Integrate with the existing loan and advance modules, if available.

Verify:

- Outstanding loan balance.
- Outstanding advance balance.
- Previous repayments.
- Remaining installments.
- Recovery amount.
- Recovery approval.
- Recovery restrictions.

Do not deduct the original loan amount if part of it has already been recovered.

Prevent duplicate recovery.

### E. Reimbursements & Outstanding Claims

Where supported, verify:

- Approved unpaid expense claims.
- Outstanding reimbursements.
- Pending reimbursement approvals.
- Rejected claims.
- Previously paid claims.

Only include payable, approved, and eligible claims according to existing policy.

### F. Gratuity & Other Terminal Benefits

Audit whether the HRMS supports:

- Gratuity.
- Provident fund settlement.
- Retirement benefits.
- Other contractual terminal benefits.

If configured, integrate the existing calculation rules.

Do not invent eligibility criteria, statutory rates, formulas, or service-period requirements.

If the feature is required but not implemented, identify the missing business rules and configuration before implementing the calculation.

### G. Tax & Statutory Deductions

Verify the existing tax and statutory deduction system.

Where applicable, integrate:

- Tax deductions.
- Statutory contributions.
- Other authorized deductions.
- Applicable exemptions.
- Final-period adjustments.

Do not hardcode tax rates or statutory rules.

Use the existing payroll configuration and applicable documented policies.

# Phase 6: Exit Settlement Calculation Summary

Create a complete and transparent settlement calculation summary.

The summary should clearly distinguish payable earnings from recoveries and deductions.

Suggested structure:

**Earnings / Payables**
- Pending Salary.
- Unpaid Allowances.
- Approved Reimbursements.
- Leave Encashment.
- Notice Period Payment, if applicable.
- Gratuity, if applicable.
- Other Approved Benefits.

**Deductions / Recoveries**
- Notice Period Recovery.
- Outstanding Loan.
- Salary Advance Recovery.
- Unpaid Leave Deduction, where applicable.
- Tax and Statutory Deductions.
- Other Authorized Recoveries.

**Final Summary**
- Total Earnings.
- Total Deductions.
- Net Final Settlement.
- Currency.
- Calculation Date.
- Applicable Payroll Period.

The final settlement amount must be calculated by the backend.

### Calculation Accuracy

- Do not trust amounts submitted by the frontend.
- Do not allow unauthorized manual changes to calculated components.
- Recalculate when relevant underlying data changes, according to policy.
- Preserve calculation snapshots at appropriate approval stages.
- Maintain calculation history.
- Prevent negative or duplicate amounts unless the existing policy explicitly supports them.
- Apply correct rounding and currency precision.
- Clearly identify manual adjustments and their authorized reasons.
- Do not silently change a finalized or approved settlement.

# Phase 7: Exit Clearance Integration

Audit integration with the existing Exit Clearance process.

Verify clearance from relevant departments, where configured:

- HR.
- IT.
- Finance.
- Administration.
- Assets.
- Library or other departments, if applicable.

Check whether the employee has:

- Unreturned company assets.
- Outstanding loans or advances.
- Pending expense claims.
- Unresolved recoveries.
- Other departmental clearance requirements.

### Clearance Behavior

- Display clearance status.
- Identify pending departments.
- Show outstanding items where authorized.
- Link relevant clearance records.
- Prevent final settlement completion when mandatory clearance requirements are unmet.
- Allow documented exceptions only through authorized workflows.
- Record who approved an exception and why.

Do not duplicate the Exit Clearance module. Reuse existing clearance records and workflows.

# Phase 8: Settlement Review & Approval Workflow

Audit the existing approval workflow and implement the required approval stages.

Possible stages, depending on existing configuration:

1. Draft.
2. Initiated.
3. Under Review.
4. Pending HR Approval.
5. Pending Finance Approval.
6. Pending Management Approval.
7. Approved.
8. Ready for Payment.
9. Payment Processing.
10. Paid.
11. Rejected.
12. On Hold.
13. Cancelled, if permitted.

Use the existing workflow statuses where available. Do not create duplicate or conflicting statuses.

### Authorized Reviewer Actions

Where permitted, reviewers should be able to:

- View settlement details.
- Review calculation breakdown.
- Review clearance status.
- Review supporting documents.
- Verify pending salary and deductions.
- Add comments.
- Request corrections.
- Approve.
- Reject.
- Put settlement on hold.
- Return for revision.

### Approval Rules

- Follow exact RBAC/PBAC approval permissions.
- Respect approval hierarchy.
- Prevent unauthorized self-approval where existing policy prohibits it.
- Preserve approval history.
- Record actor, timestamp, action, and comments.
- Do not allow direct database status changes through frontend manipulation.

**Super Admin exception:** Super Admin must be able to perform authorized settlement actions without requiring HR or another role's approval. Preserve existing approval workflows for all other roles.

# Phase 9: Settlement Adjustments & Recalculation

Audit whether authorized users can make corrections to settlement calculations.

Where supported, implement controlled adjustments for:

- Additional payable earnings.
- Additional deductions.
- Recovery corrections.
- Salary calculation corrections.
- Leave encashment corrections.
- Other documented adjustments.

Requirements:

- Require a reason for manual adjustment.
- Record the user who made the adjustment.
- Preserve previous and updated amounts.
- Recalculate the final settlement.
- Revalidate authorization.
- Trigger reapproval if the existing workflow requires it.
- Prevent unauthorized modifications after finalization.
- Preserve the original calculation snapshot.

Do not allow arbitrary manual editing of the final net settlement amount without an auditable adjustment process.

# Phase 10: Payment Processing & Settlement Status

Audit the complete payment lifecycle.

Verify whether the existing system supports:

- Ready for Payment.
- Payment Initiated.
- Payment Processing.
- Paid.
- Payment Failed.
- On Hold.
- Partially Paid, if supported.

Use existing payroll/payment status conventions.

### Payment Details

Where supported and authorized, record:

- Settlement Reference.
- Payment Date.
- Payment Method.
- Bank/Payment Reference.
- Payment Amount.
- Currency.
- Payment Status.
- Processed By.
- Payment Remarks.
- Supporting Documents.

### Important Rules

- Approval does not automatically mean payment has been completed.
- Payment status must reflect actual processing.
- Prevent duplicate payment.
- Handle payment failures safely.
- Support authorized corrections and reversals.
- Do not mark settlement Paid without actual payment confirmation or the existing authorized payment workflow.
- Preserve complete financial history.

# Phase 11: Settlement Statement & Final Documents

Implement a professional Exit Settlement Statement.

The statement should include, where authorized:

**Employee Information**
- Employee Name.
- Employee Code.
- Department.
- Designation.
- Employment Type.
- Joining Date.
- Resignation/Termination Date.
- Last Working Date.

**Settlement Information**
- Settlement Reference Number.
- Settlement Date.
- Payroll Period.
- Exit Type.
- Settlement Status.

**Financial Breakdown**
- Earnings.
- Leave Encashment.
- Reimbursements.
- Notice Period Adjustment.
- Loan/Advance Recovery.
- Other Deductions.
- Tax/Statutory Deductions, where applicable.
- Total Earnings.
- Total Deductions.
- Final Net Settlement.

**Payment Information**
- Payment Date.
- Payment Method.
- Payment Reference.
- Payment Status.

### Document Requirements

- Generate a printable settlement statement.
- Generate PDF using the existing document/PDF infrastructure.
- Ensure currency formatting.
- Ensure correct totals.
- Use company branding and existing HRMS document standards.
- Support download/print permissions.
- Do not expose confidential financial information to unauthorized users.
- Ensure the statement reflects the correct finalized settlement version.

# Phase 12: Exit Settlement Listing & Management UI Redesign

Completely audit and redesign the Exit Settlement listing page.

Display useful information such as:

- Settlement Reference.
- Employee Name.
- Employee Code.
- Department.
- Designation.
- Exit Type.
- Last Working Date.
- Total Earnings.
- Total Deductions.
- Net Settlement.
- Approval Status.
- Clearance Status.
- Payment Status.
- Settlement Date.
- Actions.

Only show sensitive salary and financial fields to users with the appropriate permissions.

### Listing Functionality

- Search by employee name.
- Search by Employee Code.
- Search by settlement reference.
- Filter by department.
- Filter by exit type.
- Filter by settlement status.
- Filter by approval status.
- Filter by clearance status.
- Filter by payment status.
- Filter by date range.
- Sorting.
- Server-side pagination.
- Accurate record counts.
- Export according to permissions.

### Settlement Details UI

Redesign the complete details page/modal.

Include:

- Employee information.
- Exit information.
- Clearance information.
- Salary breakdown.
- Leave encashment.
- Deductions and recoveries.
- Final settlement summary.
- Approval history.
- Payment details.
- Supporting documents.
- Activity history.

Ensure:

- Proper page alignment.
- Consistent spacing.
- Correct table alignment.
- Professional status badges.
- Consistent button styling.
- Properly sized centered modals.
- Scrollable content.
- Responsive layout.
- Clear action hierarchy.
- Back buttons wherever required.

Do not remove existing working actions.

---

# Phase 13: Payroll Reports – Complete Functional Audit

Perform a complete audit of the existing Payroll Reports section.

Do not assume that existing reports are accurate simply because they display data.

Verify the report inventory, report calculations, data sources, filters, aggregation logic, export behavior, and permission enforcement.

### Reports to Audit

Check whether the following essential reports are available and correctly implemented. If any report is missing and is required by the existing HRMS requirements, implement it.

1. Payroll Summary Report.
2. Employee-wise Payroll Report.
3. Department-wise Payroll Report.
4. Monthly Payroll Report.
5. Annual Payroll Report.
6. Salary Register.
7. Earnings & Deductions Report.
8. Allowances Report.
9. Deductions Report.
10. Overtime Report, if supported.
11. Attendance-based Payroll Report.
12. Unpaid Leave Deduction Report.
13. Tax/Statutory Deduction Report, if supported.
14. Loan & Advance Recovery Report, if supported.
15. Leave Encashment Payroll Report.
16. Payroll Processing Status Report.
17. Payroll Approval Status Report.
18. Paid vs Unpaid Payroll Report.
19. Payroll Arrears/Adjustments Report, if supported.
20. Payslip/Payment History Report.
21. Exit Settlement Report.
22. Payroll Variance Report.
23. Payroll Audit/Transaction Report.

Do not create duplicate reports that already exist under another module. Reuse existing report services where appropriate.

# Phase 14: Payroll Reports – Data Accuracy & Calculation Verification

This is one of the most important phases.

For every existing and newly implemented report:

1. Identify the exact database source.
2. Identify the backend query or aggregation.
3. Verify the API response.
4. Verify frontend mapping.
5. Compare report figures against actual payroll records.
6. Verify totals and subtotals.
7. Verify date range filtering.
8. Verify employee and department filters.
9. Verify payroll status filtering.
10. Verify currency formatting.
11. Verify rounding.
12. Verify duplicate prevention.
13. Verify archived employee handling.
14. Verify finalized payroll period handling.

### Payroll Summary

Verify:

- Total Employees Processed.
- Total Gross Earnings.
- Total Deductions.
- Total Net Payable.
- Total Paid Amount.
- Total Pending Amount.
- Total Failed/On-Hold Amount, where supported.

Ensure totals are based on the correct payroll status and period.

### Employee-wise Payroll

Verify:

- Employee identity.
- Salary components.
- Earnings.
- Deductions.
- Net salary.
- Payment status.
- Payroll period.

### Department-wise Payroll

Verify:

- Employee counts.
- Gross earnings.
- Deductions.
- Net payable.
- Paid amount.
- Pending amount.

Ensure employees are grouped by the correct department relationship for the relevant payroll record or period.

### Salary Register

Verify that the salary register matches actual finalized payroll records.

### Payroll Variance

Where supported, compare the correct payroll periods and identify changes in:

- Basic salary.
- Gross salary.
- Allowances.
- Deductions.
- Net salary.
- Other applicable components.

Do not compare unrelated periods or include draft/unapproved payroll records as finalized values.

### Exit Settlement Report

Ensure the report distinguishes:

- Initiated Settlements.
- Pending Approvals.
- Approved Settlements.
- Ready for Payment.
- Paid Settlements.
- Rejected/Cancelled Settlements.
- Total Earnings.
- Total Deductions.
- Net Settlement Amount.

Do not count the same settlement multiple times.

# Phase 15: Payroll Reports – Filters, Search & Interaction

Audit all report filters and implement missing functionality.

Relevant filters should include:

- Payroll Period.
- Month.
- Year.
- Custom Date Range.
- Employee.
- Employee Code.
- Department.
- Designation.
- Employment Status.
- Payroll Status.
- Approval Status.
- Payment Status.
- Salary Component.
- Exit Type, where relevant.

### Filter Behavior

- Filters must use actual backend parameters.
- Multiple filters must work together.
- Reset/Clear All must work correctly.
- Changing filters must update report data.
- Pagination must preserve selected filters.
- Sorting must use the correct field.
- Date ranges must be timezone-safe.
- Empty states must distinguish no records from API failure.
- Search must not expose unauthorized employee information.

Do not build frontend-only filters that operate on incomplete data while the backend returns incorrect results.

# Phase 16: Payroll Reports – Dashboard & Visualization Redesign

Audit the existing report dashboard and visualizations.

Where relevant, provide meaningful business analytics:

- Payroll Cost Trend.
- Monthly Gross vs Net Salary.
- Department-wise Payroll Cost.
- Earnings vs Deductions.
- Paid vs Pending Payroll.
- Employee Payroll Distribution.
- Payroll Variance.
- Exit Settlement Summary.

### Visualization Requirements

- Use real payroll data.
- Use correct aggregation.
- Respect selected filters.
- Clearly label chart titles, axes, units, and date ranges.
- Use consistent currency formatting.
- Make charts readable.
- Ensure chart values match report tables.
- Make chart-to-report drilldowns work.
- Do not display fake metrics or placeholder charts.
- Do not show charts when there is insufficient data.
- Do not expose restricted financial information through charts or aggregate values.

Avoid unnecessary charts and decorative cards. Every visualization must provide useful business information.

# Phase 17: Payroll Reports – Export & Document Generation

Audit the complete export system.

Where supported, implement:

- Excel export.
- PDF export.
- CSV export.
- Print-friendly report layout.

### Export Rules

- Export must respect the selected filters.
- Export must contain the same records as the displayed report.
- Totals must match the on-screen report.
- Currency and dates must be formatted correctly.
- Large reports should use safe backend processing.
- Prevent duplicate rows.
- Include relevant report title, date range, generation date, and authorized company information.
- Respect RBAC/PBAC for exported fields and records.
- Do not allow direct API export to bypass permissions.

If the user lacks permission to export salary or financial data, hide the export action and enforce the restriction in the backend.

# Phase 18: Payroll Report Drilldown & Navigation

Verify that users can navigate from summary reports to detailed records where authorized.

Examples:

- Payroll Summary → Employee-wise Payroll.
- Department Payroll → Employees in Department.
- Employee Payroll → Relevant Payroll Record.
- Salary Register → Payroll Details.
- Payroll Variance → Compared Payroll Periods.
- Exit Settlement Report → Individual Settlement Details.
- Leave Encashment Payroll Report → Related Encashment Record.
- Payment Report → Payment Details.

Requirements:

- Use correct record identifiers.
- Preserve current filters and period context.
- Enforce direct URL and API authorization.
- Do not expose unauthorized employee or salary information.
- Provide Back navigation wherever required.

# Phase 19: Payroll Reports & Exit Settlement Backend/Database Audit

Inspect the full backend and database architecture.

Verify:

- Payroll records.
- Payroll line items.
- Salary components.
- Earnings and deductions.
- Payroll periods.
- Payroll approvals.
- Payment records.
- Employee relationships.
- Exit settlement records.
- Leave encashment records.
- Loan/advance records.
- Attendance and leave records.
- Tax/statutory records, if applicable.
- Report aggregation queries.
- Export services.
- Audit history.

### Backend Requirements

- Correct aggregation queries.
- Accurate employee and department mapping.
- Efficient indexes.
- Server-side pagination.
- Safe sorting.
- Input validation.
- Consistent API response structure.
- Proper error handling.
- Transaction safety for financial operations.
- Prevention of duplicate financial records.
- Proper decimal precision.
- Correct date/time handling.
- Performance optimization for large datasets.

Do not create a second payroll calculation engine or duplicate financial tables if existing services already support the required functionality.

# Phase 20: Complete RBAC/PBAC Authorization Audit

Read the complete RBAC/PBAC documentation.

Map every Exit Settlement and Payroll Reports feature to the exact existing permissions.

Audit permissions for:

### Exit Settlement
- View settlement module.
- View own settlement.
- View other employees' settlements.
- Initiate settlement.
- Edit settlement.
- View salary breakdown.
- View deductions and recoveries.
- Calculate/recalculate settlement.
- Review settlement.
- Approve settlement.
- Reject settlement.
- Adjust settlement.
- Process settlement.
- Update payment status.
- Generate settlement statement.
- Download settlement documents.

### Payroll Reports
- View payroll reports.
- View employee-wise salary information.
- View department-wise payroll information.
- View salary components.
- View financial summaries.
- View payroll variance.
- View exit settlement reports.
- View payment reports.
- Export reports.
- Download reports.
- Access report drilldowns.

### Mandatory Authorization Rules

1. Use existing permission definitions.
2. Do not invent permission names.
3. Do not hardcode role checks.
4. Apply record-level PBAC.
5. Hide unauthorized pages, tabs, buttons, widgets, columns, and financial fields completely.
6. Do not use disabled buttons as a substitute for hiding unauthorized actions.
7. Enforce permissions independently on backend APIs.
8. Protect direct URLs and API requests.
9. Prevent unauthorized financial data leakage through charts, totals, exports, and report drilldowns.
10. Verify permission revocation.
11. Follow existing Super Admin behavior.

**Super Admin exception:** Super Admin must be able to perform authorized settlement actions without requiring HR or another role's approval. Preserve other roles' existing approval workflows.

If a required permission is absent or ambiguous in documentation, report the gap rather than creating an undocumented authorization system.

# Phase 21: UI/UX Complete Redesign Standards

Redesign both Exit Settlement and Payroll Reports using the existing HRMS design system.

Mandatory references:

- `Docs/design.md`
- `Docs/UI-reference.md`

### Overall UI Quality

- Professional enterprise-grade appearance.
- Consistent page headers.
- Proper Back button positioning.
- Clear section hierarchy.
- Correct table alignment.
- Consistent column widths.
- Correct row alignment.
- Consistent spacing.
- Proper typography.
- Clear status badges.
- Consistent buttons.
- Proper filter placement.
- Responsive layouts.
- Properly sized centered modals.
- Scrollable long forms.
- Clear empty/loading/error states.
- Professional report charts and tables.

### Remove UI Problems

Audit and fix:

- Misaligned columns.
- Misaligned buttons.
- Inconsistent pill tabs.
- Incorrect colors.
- Oversized or undersized modals.
- Broken responsive layouts.
- Unnecessary icons.
- Duplicate actions.
- Excessive shadows.
- Random gradients.
- Decorative cards without purpose.
- Fake or meaningless charts.
- Unclear financial labels.
- Raw database/backend data exposed in UI.

Do not replace the existing theme. Improve the existing design system consistently.

# Phase 22: Notifications & Activity History

Integrate both sections with the existing centralized notification and audit systems.

### Exit Settlement Notifications

Where applicable:

- Settlement initiated.
- Settlement submitted for review.
- Approval pending.
- Settlement approved.
- Settlement rejected.
- Settlement returned for correction.
- Clearance pending.
- Ready for payment.
- Payment processed.
- Payment failed.
- Settlement completed.

### Payroll Reports

Report generation or export notifications should follow existing system conventions where asynchronous processing is supported.

### Activity History

Track:

- Settlement initiation.
- Calculation changes.
- Manual adjustments.
- Approval/rejection.
- Clearance exceptions.
- Payroll transfer.
- Payment status updates.
- Report generation/export, where required.

Record actor, timestamp, relevant reference, previous value, new value, and reason wherever applicable.

Prevent duplicate notifications and preserve audit history.

# Phase 23: Cross-Module Integration Verification

Verify complete integration with:

1. Employee Module.
2. Employee Lifecycle.
3. Resignation.
4. Termination.
5. Exit Clearance.
6. Attendance.
7. Leave Management.
8. Leave Policy.
9. Leave Encashment.
10. Loan Management.
11. Salary Advances.
12. Expense/Reimbursement.
13. Salary Structure.
14. Payroll Processing.
15. Payroll Approval.
16. Payslips.
17. Payment Processing.
18. Tax/Statutory Configuration.
19. Notifications.
20. Activity History.
21. Audit Log.
22. Reports & Analytics.
23. RBAC/PBAC.

### Critical Integration Scenarios

- Employee resignation triggers the correct settlement eligibility workflow.
- Employee termination follows the correct settlement rules.
- Last Working Date is consistent across Employee Lifecycle and Payroll.
- Final salary uses correct attendance and leave data.
- Leave encashment is not duplicated.
- Outstanding loan/advance recovery uses actual remaining balances.
- Approved reimbursements are included only according to policy.
- Clearance restrictions are respected.
- Settlement approval and payment status remain synchronized.
- Payroll reports reflect finalized payroll records.
- Exit Settlement reports reflect correct settlement states.
- Changes in underlying records update relevant reports according to documented rules.
- Employee profile and historical payroll records remain consistent after exit.

# Phase 24: Performance, Security & Edge Case Testing

Test the complete functionality, including:

### Exit Settlement Scenarios
- Employee resignation.
- Employee termination.
- Employee retirement, if supported.
- Employee with complete exit clearance.
- Employee with pending exit clearance.
- Employee with pending salary.
- Employee with leave encashment.
- Employee with outstanding loan.
- Employee with outstanding advance.
- Employee with unpaid reimbursements.
- Employee with partial-month salary.
- Employee with salary changes.
- Employee with notice period recovery.
- Employee with no deductions.
- Employee with zero payable amount.
- Employee with negative net settlement, if policy supports it.
- Duplicate settlement prevention.
- Settlement recalculation.
- Settlement reversal/correction.

### Approval & Payment
- Normal approval flow.
- Rejection.
- Recalculation after changes.
- Unauthorized approval.
- Super Admin approval exception.
- Payment success.
- Payment failure.
- Duplicate payment prevention.
- Payroll period locked.
- Settlement already paid.

### Payroll Reports
- Monthly report.
- Annual report.
- Employee-wise report.
- Department-wise report.
- Salary register.
- Earnings/deductions.
- Payment status.
- Payroll variance.
- Exit Settlement report.
- Empty report.
- Large dataset.
- Multiple filters.
- Sorting and pagination.
- Excel/PDF/CSV export.
- Chart-to-table accuracy.
- Direct URL/API access.

### RBAC/PBAC
- Authorized users.
- Unauthorized users.
- Employee-level access.
- Department-level access.
- Cross-department data restrictions.
- Financial field visibility.
- Export permissions.
- Permission revocation.
- Direct API access.

Run existing automated tests and add regression tests for missing functionality.

Do not claim a feature is verified unless it has actually been tested.

# Phase 25: GSD Implementation Workflow

Follow the existing GSD project workflow.

1. Complete documentation and architecture review.
2. Audit Exit Settlement.
3. Audit Payroll Reports.
4. Identify missing functionality.
5. Identify calculation and data accuracy problems.
6. Prepare a module integration map.
7. Prepare an RBAC/PBAC compliance matrix.
8. Identify business-rule gaps and conflicts.
9. Prepare implementation milestones.
10. Implement backend/database fixes.
11. Implement settlement calculation and workflows.
12. Implement payroll integration.
13. Implement report calculations and aggregation.
14. Redesign frontend pages and modals.
15. Implement notifications and audit history.
16. Implement permissions.
17. Run complete integration and regression testing.
18. Verify final results.

Do not skip the audit and planning phase.

# Phase 26: Final Audit & Implementation Report

Provide a detailed completion report containing:

### Exit Settlement
1. Existing functionality audited.
2. Missing features identified.
3. Employee exit integration.
4. Salary calculation.
5. Leave encashment integration.
6. Notice period adjustment.
7. Loan/advance recovery.
8. Reimbursements and other components.
9. Tax/benefit integration, where applicable.
10. Exit clearance integration.
11. Approval workflow.
12. Adjustment and recalculation functionality.
13. Payment tracking.
14. Settlement statement generation.
15. UI/UX redesign.
16. Backend/database changes.

### Payroll Reports
1. Existing report inventory.
2. Missing reports implemented.
3. Data source verification.
4. Calculation accuracy results.
5. Filter/search/pagination verification.
6. Dashboard/chart accuracy.
7. Export functionality.
8. Drilldown navigation.
9. UI/UX redesign.
10. Backend/database changes.

### Overall
1. RBAC/PBAC compliance.
2. Cross-module integration results.
3. Security verification.
4. Tests executed and results.
5. Files/components modified.
6. Remaining issues.
7. Business-rule decisions requiring clarification.

## Final Non-Negotiable Instructions

- Work inside the existing Payroll Module.
- Read all relevant documentation completely.
- Audit before modifying code.
- Implement missing essential features, not just UI.
- Verify all calculations against actual database records.
- Do not use mock or hardcoded financial data.
- Reuse existing payroll calculation and approval architecture.
- Prevent duplicate salary payments, deductions, and settlement transactions.
- Preserve financial history and audit trails.
- Respect existing leave, attendance, employee lifecycle, and exit clearance policies.
- Follow complete RBAC/PBAC rules.
- Preserve the Super Admin approval exception without changing other roles' approval workflows.
- Do not expose unauthorized salary or financial information.
- Do not break existing payroll processing, payslips, or reports.
- Complete frontend, backend, database, and integration testing.

**FINAL OBJECTIVE:** Deliver a complete, reliable, financially accurate, secure, and professionally redesigned Exit Settlement and Payroll Reports system, fully integrated with the existing HRMS and free from unresolved functional, calculation, authorization, and UI issues within the audited scope.
