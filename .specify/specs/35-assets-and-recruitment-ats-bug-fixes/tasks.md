# Tasks: Assets & Recruitment (ATS) Module — Complete Audit, Bug Fixes & End-to-End Verification

**Input**: Design documents from `.specify/specs/35-assets-and-recruitment-ats-bug-fixes/`  
**Prerequisites**: `spec.md`, `plan.md`  
**Branch**: `35-assets-and-recruitment-ats-bug-fixes`

---

## Phase 1: Setup & Schema Foundations

**Purpose**: Core model extensions in Mongoose schemas for assignment cycles and hiring email tracking.

- [x] T001 Extend `backend/src/models/asset.model.js` to add `currentAssignmentId: { type: mongoose.Schema.Types.ObjectId, default: null }` on Asset Schema and `assignmentId: { type: mongoose.Schema.Types.ObjectId, default: null }` in `IssueSubSchema`.
- [x] T002 Extend `backend/src/models/candidate.model.js` to add `hiringEmailSentAt: { type: Date, default: null }` to ensure idempotency.
- [x] T003 [P] Verify that existing database indexes in `asset.model.js` and `candidate.model.js` remain intact.

---

## Phase 2: User Story 1 (P1) — Single Issue-Reporting Cycle per Asset Assignment

**Purpose**: Restrict employee issue reporting to at most one open/closed report per assignment cycle; reset eligibility only upon fresh reassignment.

- [x] T004 [US1] Update `assignAsset` in `backend/src/modules/assets/asset.service.js` to initialize a distinct `_id` on the assignment history record and store it in `asset.currentAssignmentId`.
- [x] T005 [US1] Update `returnAsset` in `backend/src/modules/assets/asset.service.js` to clear `asset.currentAssignmentId = null`.
- [x] T006 [US1] Update `reportAssetIssue` in `backend/src/modules/assets/asset.service.js` to validate that no issue exists in `asset.issues` for `asset.currentAssignmentId`, rejecting duplicates with HTTP 400. Attach `assignmentId: asset.currentAssignmentId` to the recorded issue.
- [x] T007 [US1] Update `frontend/src/features/assets/pages/MyAssetsPage.jsx` to hide the "Report Issue" button whenever an issue exists for the active custody cycle, replacing it with an "Issue Open" or "Issue Reported" status badge.

---

## Phase 3: User Story 2 (P1) — Asset Assignment Modal Employee Dropdown Bug

**Purpose**: Fix employee ID matching, prevent stale form state across open/close cycles, and exclude inactive/terminated employees.

- [x] T008 [US2] Update `frontend/src/features/assets/components/CustodianSelect.jsx` to compare employee identifiers safely using `String(a) === String(b)` instead of strict object reference equality.
- [x] T009 [US2] Update `frontend/src/features/assets/components/AssetAssignModal.jsx` to add a `useEffect` hook resetting `employeeId`, `assignedDate`, `condition`, `notes`, and `errorMsg` whenever `isOpen` changes or `asset` changes.
- [x] T010 [US2] Update employee query in `AssetAssignModal.jsx` to pass `status: 'Active'` and ensure inactive or terminated employees are filtered out client-side and server-side.

---

## Phase 4: User Story 3 (P1) — Dynamic Offer Configuration Amount Field

**Purpose**: Decouple base salary and allowances from static hardcoded strings (`'200000'` / `'20000'`) in `OfferLetterModal.jsx`.

- [x] T011 [US3] Remove hardcoded initial state `'200000'` for `baseSalaryPkr` and `'20000'` for allowances in `frontend/src/features/recruitment/components/OfferLetterModal.jsx`.
- [x] T012 [US3] Add form validation in `OfferLetterModal.jsx` requiring the user to explicitly input a valid monthly base salary (`> 0`) before submission.
- [x] T013 [US3] Ensure `issueOfferLetter` mutation converts the entered base salary accurately to integer paisa (`Math.round(baseSal * 100)`) and saves it in `candidate.offerDetails.baseSalaryPaisa`.

---

## Phase 5: User Story 4 (P1) — Offer Letter PDF Preview Error & Robust Template Rendering

**Purpose**: Allow previewing the generated offer letter PDF before official issuance without HTTP 404 errors, and guard against null optional fields.

- [x] T014 [US4] Update `downloadOfferLetterPdf` in `backend/src/modules/recruitment/recruitment.controller.js` to accept `preview=true` query parameter, synthesizing draft offer details from query parameters or draft candidate state when `offerDetails.status !== 'Issued'`.
- [x] T015 [US4] Update `backend/src/services/offerPdf.service.js` with defensive fallbacks for `candidate.phone`, `job.title`, `job.location`, `job.employmentType`, and `companyName` to avoid runtime unhandled exceptions.
- [x] T016 [US4] Update the "Preview PDF Letter" link in `frontend/src/features/recruitment/components/OfferLetterModal.jsx` to pass the draft `salaryPkr`, `joiningDate`, `probation`, and `preview=true` parameters dynamically.
- [x] T017 [US4] Verify that official offer letter download still works seamlessly for issued candidates in `CandidateDetailModal.jsx`.

---

## Phase 6: User Story 5 (P1) — Dynamic Proposed Joining Date Selection

**Purpose**: Allow the offer preparer to select an agreed future joining date rather than imposing an automatic 14-day default.

- [x] T018 [US5] Remove hardcoded `Date.now() + 14 days` default in `frontend/src/features/recruitment/components/OfferLetterModal.jsx` and initialize cleanly with an empty or prompt date value.
- [x] T019 [US5] Enforce client-side validation requiring `joiningDate >= today` and ensuring the date is sent in ISO `YYYY-MM-DD` format.
- [x] T020 [US5] Verify that the selected joining date is stored in `candidate.offerDetails.joiningDate` and properly rendered in both preview and final PDF letters.

---

## Phase 7: User Story 6 (P1) — Idempotent Automated Hiring Confirmation Email on Status 'Hired'

**Purpose**: Automatically send a professional hiring confirmation email to the candidate when transitioning to `Hired`, preventing duplicate emails on subsequent edits.

- [x] T021 [US6] Create `dispatchHiringEmail(candidate, job)` in `backend/src/modules/recruitment/recruitment.service.js` using `emailService.sendMail()` with branded HTML styling.
- [x] T022 [US6] Trigger `dispatchHiringEmail` in `hireCandidate` and `updateCandidateStage` when the stage transitions to `Hired` and `prevStage !== 'Hired'`.
- [x] T023 [US6] Update `candidate.hiringEmailSentAt = new Date()` upon dispatch to enforce idempotency and avoid duplicate emails on non-status candidate updates.
- [x] T024 [US6] Wrap email dispatch in a non-blocking `try...catch` so that external SMTP/network errors are logged without rolling back the database hiring operation.

---

## Phase 8: Verification, Test Suite & Regression Check

**Purpose**: Comprehensive automated testing, linting, and production build checks.

- [x] T025 Create comprehensive Vitest integration test suite `backend/tests/assets-and-recruitment.bugfixes.test.js` covering:
  - Asset single-issue reporting per assignment cycle & duplicate rejection.
  - Custodian assignment and clean form resets.
  - Dynamic offer salary and joining date persistence.
  - Offer PDF preview before issuance (`preview=true`).
  - Hiring email dispatch and duplicate prevention.
- [x] T026 Execute Vitest suite: `npm test -- backend/tests/assets-and-recruitment.bugfixes.test.js` and verify all tests pass.
- [x] T027 Run Oxlint across the repository: `npx oxlint --deny-warnings` and verify 0 errors.
- [x] T028 Run Vite frontend build: `npm run build --prefix frontend` and confirm clean production bundle.
