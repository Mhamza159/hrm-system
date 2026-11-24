# Feature Specification: Assets & Recruitment (ATS) Module — Complete Audit, Bug Fixes & End-to-End Verification

**Feature Branch**: `35-assets-and-recruitment-ats-bug-fixes`  
**Created**: 2026-11-24  
**Status**: Draft  
**Input**: Complete audit and resolution of 6 specific issues across the Assets Module (M23) and Recruitment & ATS Module (M15), covering assignment-cycle issue reporting, custodian dropdown bug, dynamic offer amount & joining date, offer preview 404/rendering error, and automated hiring confirmation email.

---

## Pre-Implementation Audit & Root Cause Analysis

### Issue 1: Prevent Repeated Issue Reporting for Same Asset Assignment
- **Module**: Assets (M23)
- **Current Behavior**: The "Report Issue" button remains permanently visible in `MyAssetsPage.jsx` even after an employee submits an issue report. If clicked repeatedly or hit via API, multiple issues can be created for the same assignment.
- **Root Cause**:
  1. Neither backend `Asset` schema nor `reportAssetIssue` service links an issue to a specific assignment cycle or enforces that only one issue can be reported per active assignment cycle.
  2. Frontend `MyAssetsPage.jsx` unconditionally renders the "Report Issue" button for all assets without inspecting whether an issue has already been reported during the current assignment.
- **Remediation**:
  1. Add `currentAssignmentId` to `Asset` and link `assignmentId` in `Asset.issues[]`.
  2. In `reportAssetIssue`, validate that no issue has been recorded for the current assignment cycle. If one exists, reject with HTTP 400.
  3. In `MyAssetsPage.jsx`, check if an issue is recorded for the active assignment. If so, hide the "Report Issue" button and display the issue status pill. Fresh eligibility is granted only when the asset is reassigned (new assignment cycle).

### Issue 2: Asset Assignment Modal — Employee Dropdown Bug
- **Module**: Assets (M23)
- **Current Behavior**: Employee dropdown fails to cleanly handle selection, search, or resets. Selected employee is retained between modal close/open cycles. Ineligible or inactive employees risk appearing or being selected.
- **Root Cause**:
  1. `AssetAssignModal.jsx` manages `employeeId` in local state but does not reset form state when the modal closes or reopens with a different asset.
  2. `CustodianSelect.jsx` compares `(e._id || e.id) === (value._id || value.id || value)` using strict reference equality, which fails when comparing MongoDB `ObjectId` types with serialized strings.
  3. The query in `AssetAssignModal.jsx` fetches `{ limit: 100, status: 'Active' }` without accounting for larger workforce directories, missing debounce for server-side search, or filtering out suspended/terminated employees cleanly.
- **Remediation**:
  1. Normalize ID comparisons in `CustodianSelect.jsx` to `String(a) === String(b)`.
  2. Add a `useEffect` in `AssetAssignModal.jsx` to reset `employeeId`, `notes`, `condition`, and `errorMsg` whenever `isOpen` changes or `asset` changes.
  3. Ensure server-side and client-side filtering strictly targets active, non-terminated employees (`status: 'Active'` / `'Probation'`).

### Issue 3: Offer Configuration Amount Must Not Be Hardcoded or Preselected
- **Module**: Recruitment (M15)
- **Current Behavior**: `OfferLetterModal.jsx` initializes `baseSalaryPkr` with a hardcoded `'200000'` and allowances with `'20000'`.
- **Root Cause**: Hardcoded initial state in `OfferLetterModal.jsx` lines 19 and 25: `useState('200000')` and `useState([{ name: 'Medical Allowance', amountPkr: '20000' }])`.
- **Remediation**:
  1. Remove hardcoded defaults; initialize `baseSalaryPkr` to `''` (or populate from candidate's expected/negotiated salary only if explicitly present) and allowances to `[]`.
  2. Require the offer preparer to enter the agreed salary, validating that `baseSalaryPkr > 0`.
  3. Persist the exact entered value in DB (`candidate.offerDetails.baseSalaryPaisa = Math.round(Number(baseSalaryPkr) * 100)`).

### Issue 4: Fix Offer Letter Preview Error
- **Module**: Recruitment (M15)
- **Current Behavior**: Clicking "Preview PDF Letter" in `OfferLetterModal.jsx` throws an error or fails to load.
- **Root Cause**:
  1. `downloadOfferLetterPdf` in `recruitment.controller.js` line 233 executes:
     `if (!candidate?.offerDetails || candidate.offerDetails.status !== 'Issued') throw new ApiError(404, 'No offer letter has been issued for this candidate yet.');`
     Because the offer has not yet been issued, clicking "Preview PDF Letter" before submission returns a 404 error!
  2. In `streamOfferLetterPdf`, missing optional candidate fields (e.g., `candidate.phone`, `job.location`, `job.departmentId`) cause unhandled string coercions or formatting failures.
- **Remediation**:
  1. Update `downloadOfferLetterPdf` (or provide preview mode via query parameters `?preview=true&baseSalaryPaisa=...&joiningDate=...`) to allow generating draft preview PDFs before the offer status is transitioned to 'Issued'.
  2. Safely guard all fields in `streamOfferLetterPdf` (`candidate.phone || 'N/A'`, `job?.title || 'Position'`, etc.).

### Issue 5: Joining Date Must Be Selected by Offer Sender
- **Module**: Recruitment (M15)
- **Current Behavior**: `OfferLetterModal.jsx` defaults `joiningDate` to `Date.now() + 14 days` automatically.
- **Root Cause**: `useState(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0])` enforces a rigid 14-day default without letting the user select a date with clean validation.
- **Remediation**:
  1. Initialize `joiningDate` cleanly (empty or today's date placeholder), allowing the offer preparer to select the proposed joining date via date picker.
  2. Validate that proposed joining date is not in the past.
  3. Ensure the exact date is saved in `candidate.offerDetails.joiningDate` and accurately mapped to the preview and generated PDF.

### Issue 6: Send Hiring Confirmation Email When Candidate Is Hired
- **Module**: Recruitment (M15)
- **Current Behavior**: When candidate status is transitioned to `Hired` in `hireCandidate` or `updateCandidateStage`, no hiring confirmation email is sent to the candidate.
- **Root Cause**: Neither `hireCandidate` nor `updateCandidateStage` triggers an email dispatch or notification event upon transitioning to `stage === 'Hired'`.
- **Remediation**:
  1. Add a dedicated hiring confirmation email dispatcher using `emailService.sendMail()`.
  2. Idempotency Guard: Ensure the email is only sent when the candidate's previous stage was NOT `Hired` (`prevStage !== 'Hired' && nextStage === 'Hired'`). Unrelated candidate updates must not trigger duplicate emails.
  3. Graceful Failure: Wrap email delivery in a `try...catch` block so that an SMTP/Brevo network hiccup records an error log without rolling back the successful database hiring transaction.

---

## User Scenarios & Testing

### User Story 1 - Single Issue-Reporting Cycle per Asset Assignment (Priority: P1)

As an employee holding custody of an assigned company asset,  
I want to report an equipment issue once during my active custody period,  
So that duplicate complaints are avoided, while retaining a full resolution history.

**Why this priority**: Prevents duplicate tickets, prevents API spam, and ensures asset health tracking maintains strict audit integrity.

**Independent Test**:
- An employee reports an issue on an assigned laptop -> button disappears immediately -> page reload maintains hidden state -> direct POST request to `/api/v1/assets/:id/issues` is rejected with HTTP 400.
- When HR marks the issue 'resolved', button remains hidden for that assignment.
- When the asset is returned and reassigned, a fresh assignment cycle is created and the button appears again.

**Acceptance Scenarios**:
1. **Given** an employee has an active assigned asset with no reported issues, **When** they navigate to My Assets, **Then** the "Report Issue" button is visible and active.
2. **Given** the employee submits an issue report, **When** submission succeeds, **Then** the "Report Issue" button is replaced with an "Issue Open" status indicator.
3. **Given** an issue on an asset has been resolved by IT/HR, **When** the employee views the same asset under the same assignment, **Then** the "Report Issue" button remains hidden.
4. **Given** an asset is returned and subsequently reassigned to an employee (new assignment cycle), **When** the employee views My Assets, **Then** the "Report Issue" button is available once for the new cycle.

---

### User Story 2 - Asset Assignment Modal Employee Selection & Dropdown Bug Fix (Priority: P1)

As an HR Manager,  
I want a responsive, accurate employee search and selection dropdown in the Asset Assignment modal,  
So that I can assign assets to active employees without dropdown glitches, stale selections, or phantom data.

**Why this priority**: Asset assignment is a core operational workflow; dropdown state corruption blocks IT/HR asset operations.

**Independent Test**:
- Open the assignment modal, search for an employee by name or code, select them, verify the preview card displays their designation, role, and department.
- Close the modal and reopen it: verify the form resets cleanly and no stale ID persists.
- Submit the assignment: verify the asset successfully assigns to the chosen custodian in the database.

**Acceptance Scenarios**:
1. **Given** the HR user opens the Asset Assignment modal, **When** they type an employee's name or code in the search bar, **Then** matching active employees are filtered with proper name, code, designation, and department.
2. **Given** an employee is selected, **When** the modal is closed and reopened, **Then** the selection is reset and does not retain the prior employee.
3. **Given** an employee is inactive, terminated, or suspended, **When** searching the custodian dropdown, **Then** they are excluded from the selectable list.
4. **Given** an employee is selected and the form is submitted, **When** the API processes the assignment, **Then** the exact selected `employeeId` is stored in `asset.assignedTo` and recorded in `asset.history`.

---

### User Story 3 - Offer Configuration Dynamic Amount Field (Priority: P1)

As a Talent Acquisition specialist / HR Manager,  
I want to manually specify the candidate's base salary and allowances during offer preparation without hardcoded defaults,  
So that every candidate receives an accurate, tailored compensation package.

**Why this priority**: Hardcoded salaries lead to accidental over/under-offer errors and require manual overrides.

**Independent Test**:
- Open the Offer Letter Modal for a shortlisted candidate -> verify Base Salary field is empty or unpopulated by static constants.
- Enter a customized amount (e.g. `250000`), submit the offer, and inspect the database and preview: verify exactly `25000000` paisa is persisted and formatted as PKR `250,000`.

**Acceptance Scenarios**:
1. **Given** HR opens the Offer Letter Modal, **When** the modal renders, **Then** the base salary input is not pre-populated with a hardcoded `200000` default.
2. **Given** the user attempts to submit without entering a salary or enters `<= 0`, **When** clicking Issue Offer, **Then** validation blocks submission with a clear error message.
3. **Given** a valid custom amount is entered, **When** submitted, **Then** the exact amount is saved in `candidate.offerDetails.baseSalaryPaisa`.

---

### User Story 4 - Robust Offer Letter Preview Before Issuance (Priority: P1)

As an HR Manager preparing an employment offer,  
I want to preview the formal offer letter PDF directly from the modal before formally issuing it,  
So that I can verify formatting, compensation details, and candidate information without receiving a 404 error.

**Why this priority**: Users must verify the generated legal letter before sending it to the candidate. Currently, previewing throws a 404.

**Independent Test**:
- Open the Offer Letter Modal for a candidate whose status is not yet 'Issued'.
- Click "Preview PDF Letter" (or inspect preview endpoint) with draft parameters -> verify PDF renders with candidate name, position, entered base salary, and joining date without crashing or returning 404.

**Acceptance Scenarios**:
1. **Given** an offer has not yet been issued, **When** HR clicks "Preview PDF Letter", **Then** the system renders a draft PDF incorporating the current candidate, job, and draft salary/joining date instead of throwing a 404 error.
2. **Given** a candidate lacks optional details (e.g. phone number), **When** generating the preview PDF, **Then** the PDF service gracefully handles missing values without throwing a `TypeError`.
3. **Given** an issued offer letter exists, **When** HR or candidate downloads it, **Then** the official issued letter matches the configured terms exactly.

---

### User Story 5 - Dynamic Joining Date Selection for Candidate Offers (Priority: P1)

As an HR offer sender,  
I want to select the proposed joining date via an intuitive date picker,  
So that the start date matches the negotiated timeline rather than an arbitrary 14-day calculation.

**Why this priority**: Joining dates vary widely depending on candidate notice periods (e.g. 30 days, 60 days, immediate).

**Independent Test**:
- Open Offer Letter Modal -> select a custom joining date (e.g. 1st of next month) -> verify date picker enforces future dates.
- Submit offer -> verify database `offerDetails.joiningDate` matches the selected date -> verify preview PDF displays the exact date in readable format (`Month DD, YYYY`).

**Acceptance Scenarios**:
1. **Given** the Offer Letter Modal is opened, **When** viewing the Joining Date field, **Then** an HTML5 date input is available without a forced hardcoded 14-day timestamp.
2. **Given** the user selects a past date, **When** validating the form, **Then** the system requires a date equal to or after today.
3. **Given** a valid date is submitted, **When** viewed in Candidate Details and PDF, **Then** the exact selected date is displayed consistently.

---

### User Story 6 - Automated Idempotent Hiring Confirmation Email on Status 'Hired' (Priority: P1)

As a candidate who has accepted an offer,  
I want to receive an official hiring confirmation email when my status transitions to 'Hired',  
So that I have confirmation of my appointment, reporting details, and welcome instructions.

**Why this priority**: Completes the candidate journey, ensures brand professionalism, and eliminates manual HR email drafting.

**Independent Test**:
- Move a candidate to 'Hired' via candidate pipeline or one-click hire -> verify `emailService.sendMail` is invoked with candidate's registered email, candidate name, job title, and company details.
- Edit another field on the now-Hired candidate -> verify no duplicate email is dispatched.
- Simulate an email delivery failure -> verify candidate status update persists safely with error logged to audit/console.

**Acceptance Scenarios**:
1. **Given** a candidate transitions from 'Offer' or other stage to 'Hired', **When** the status update succeeds, **Then** an automated hiring confirmation email is dispatched to the candidate's email address.
2. **Given** a candidate is already 'Hired', **When** an HR user updates candidate notes or tags, **Then** no duplicate hiring confirmation email is triggered.
3. **Given** SMTP/email service encounters a network error during dispatch, **When** the candidate is hired, **Then** the hiring record is NOT rolled back, and the email failure is recorded in server logs / audit trail.

---

## Technical Architecture & Implementation Blueprint

```
+-----------------------------------------------------------------------------------+
|                                  HRM PLATFORM                                     |
|                                                                                   |
|  +---------------------------+             +----------------------------------+   |
|  |       ASSETS (M23)        |             |        RECRUITMENT (M15)         |   |
|  |                           |             |                                  |   |
|  | - Asset Model:            |             | - Candidate Model:               |   |
|  |   currentAssignmentId     |             |   offerDetails { baseSalaryPaisa |   |
|  |   issues[].assignmentId   |             |   joiningDate, allowances }      |   |
|  | - Service:                |             | - Offer Modal:                   |   |
|  |   Single issue per cycle  |             |   No hardcoded salary/date       |   |
|  | - CustodianSelect:        |             | - Offer PDF:                     |   |
|  |   String ID match, reset  |             |   Draft preview support          |   |
|  | - MyAssetsPage:           |             | - Email Pipeline:                |   |
|  |   Cycle-aware button      |             |   Hired email + deduplication    |   |
|  +---------------------------+             +----------------------------------+   |
+-----------------------------------------------------------------------------------+
```

### 1. Database Schema Enhancements
- **`Asset` (`asset.model.js`)**:
  - `currentAssignmentId`: `{ type: mongoose.Schema.Types.ObjectId, default: null }`
  - In `IssueSubSchema`: `assignmentId: { type: mongoose.Schema.Types.ObjectId, default: null }`
- **`Candidate` (`candidate.model.js`)**:
  - Ensure `offerDetails.baseSalaryPaisa`, `offerDetails.joiningDate`, `offerDetails.allowances`, and `hiringEmailSentAt` are tracked.

### 2. Authorization (RBAC/PBAC)
- Asset assignment: `assets.assign` / `assets.manage`
- Asset issue reporting: `assets.view` (Employees reporting on assigned assets)
- Offer configuration & preview: `recruitment.offer.manage` / `recruitment.offer.view`
- Candidate hiring: `recruitment.hire` / `recruitment.candidate.edit`

### 3. Verification Plan
- Unit & integration tests for all 6 issues in `backend/tests/assets-and-recruitment.bugfixes.test.js`.
- Oxlint code quality validation with 0 errors.
- Clean Vite frontend production build.
