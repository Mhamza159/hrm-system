# Implementation Plan: Assets & Recruitment (ATS) Module — Complete Audit, Bug Fixes & End-to-End Verification

**Branch**: `35-assets-and-recruitment-ats-bug-fixes` | **Date**: 2026-11-24 | **Spec**: [.specify/specs/35-assets-and-recruitment-ats-bug-fixes/spec.md](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/35-assets-and-recruitment-ats-bug-fixes/spec.md)

**Input**: Feature specification from `.specify/specs/35-assets-and-recruitment-ats-bug-fixes/spec.md`

---

## Summary

This plan addresses 6 core bugs across the Assets (M23) and Recruitment & ATS (M15) modules:
1. **Assignment-Cycle Issue Reporting**: Enforces one issue report per active assignment cycle; hides the "Report Issue" button once reported; preserves eligibility reset only on fresh asset reassignment.
2. **Asset Assignment Custodian Dropdown**: Normalizes ID string comparisons, prevents stale form state on modal reopen, and enforces active employee filtering.
3. **Dynamic Offer Amount**: Decouples offer base salary and allowances from static hardcoded strings (`'200000'` / `'20000'`), allowing user-entered compensation validated against business rules.
4. **Offer Letter Preview Fix**: Resolves 404 error when previewing PDF letters before formal issuance; adds draft preview mode and guards against null optional candidate/job properties.
5. **Dynamic Joining Date Selection**: Removes rigid hardcoded 14-day calculation; adds interactive date picker with future-date validation.
6. **Hiring Confirmation Email**: Implements automated, idempotent email delivery via `emailService.sendMail()` upon transition to `Hired` stage with error resilience.

---

## Technical Context

- **Language/Environment**: Node.js v20+ (ES Modules, strictly JavaScript `.js`/`.jsx`, NO TypeScript)
- **Frameworks & Libraries**: Express.js, Mongoose 8, React 18, Vite 6, Redux Toolkit Query (RTK Query), PDFKit, Nodemailer
- **Design System**: Forest & Emerald Design System (`#061A14`, `#111D17`, `#00C471`, `#1A3125`)
- **Testing**: Vitest integration tests against live/mock MongoDB Atlas environment
- **Code Quality**: Oxlint (0 errors constraint), Vite build verification

---

## Constitution & Ponytail Standards Check

- [x] **YAGNI & Shortest Working Diff**: Fix shared functions at root cause; avoid creating redundant wrapper services or external dependencies.
- [x] **Reuse Existing Infrastructure**: Leverage existing `emailService.sendMail()`, `streamOfferLetterPdf()`, `recordAuditLog()`, `paginate()`, and `CustodianSelect.jsx`.
- [x] **Data Integrity & Idempotency**: All compensation values strictly stored as integer paisa; status transitions guarded against duplicate email dispatches.
- [x] **RBAC/PBAC Conformance**: Respect existing permissions: `assets.assign`, `assets.manage`, `assets.view`, `recruitment.offer.manage`, `recruitment.offer.view`, and `recruitment.hire`.

---

## Project Structure & Files Touched

```text
.specify/specs/35-assets-and-recruitment-ats-bug-fixes/
├── spec.md                     # Feature Specification
├── plan.md                     # Architectural Implementation Plan
└── tasks.md                    # Actionable Implementation Micro-tasks

backend/
├── src/models/
│   ├── asset.model.js          # Add currentAssignmentId & issues[].assignmentId
│   └── candidate.model.js      # Add hiringEmailSentAt & verify offerDetails
├── src/modules/assets/
│   └── asset.service.js        # Cycle-based issue report validation & assignment linking
├── src/modules/recruitment/
│   ├── recruitment.controller.js # Support draft PDF preview in downloadOfferLetterPdf
│   └── recruitment.service.js  # Add sendHiringConfirmationEmail with idempotency guard
├── src/services/
│   └── offerPdf.service.js     # Safe field fallbacks for candidate & job properties
└── tests/
    └── assets-and-recruitment.bugfixes.test.js # Vitest integration test suite

frontend/
├── src/features/assets/
│   ├── components/
│   │   ├── AssetAssignModal.jsx # Reset form state on open/asset change
│   │   └── CustodianSelect.jsx  # Fix ID equality check (String coercion)
│   └── pages/
│       └── MyAssetsPage.jsx     # Hide Report Issue button if reported in current cycle
└── src/features/recruitment/
    └── components/
        └── OfferLetterModal.jsx # Dynamic salary, joining date, and draft preview URL
```

---

## Detailed Component & Data Architecture

### 1. Asset Assignment Cycle Tracking (M23)
#### Schema Migration (`asset.model.js`):
```javascript
// In Asset Schema:
currentAssignmentId: {
  type: mongoose.Schema.Types.ObjectId,
  default: null
}

// In IssueSubSchema:
assignmentId: {
  type: mongoose.Schema.Types.ObjectId,
  default: null
}
```
#### Business Rules in `asset.service.js`:
- In `assignAsset`:
  ```javascript
  const newAssignmentId = new mongoose.Types.ObjectId();
  // push to history with _id: newAssignmentId
  // set currentAssignmentId: newAssignmentId
  ```
- In `returnAsset`:
  ```javascript
  // set currentAssignmentId: null
  ```
- In `reportAssetIssue`:
  ```javascript
  // 1. Check if asset currently assigned to user
  if (!asset.assignedTo || String(asset.assignedTo) !== String(employeeId)) {
    throw new ApiError(403, 'You can only report issues on assets currently assigned to you');
  }
  // 2. Identify active assignment cycle
  const activeAssignmentId = asset.currentAssignmentId || 
    asset.history.filter(h => h.action === 'assigned' && String(h.employeeId) === String(employeeId)).pop()?._id;

  // 3. Prevent duplicate report in same assignment cycle
  const existingReport = asset.issues.find(issue => 
    (issue.assignmentId && activeAssignmentId && String(issue.assignmentId) === String(activeAssignmentId)) ||
    (String(issue.reportedBy) === String(employeeId) && issue.reportedAt >= (asset.updatedAt || new Date(0)))
  );
  if (existingReport) {
    throw new ApiError(400, 'An issue has already been reported for your current asset assignment cycle.');
  }

  // 4. Attach assignmentId to issue
  issueRecord.assignmentId = activeAssignmentId;
  ```
- In `MyAssetsPage.jsx`:
  Compute `hasActiveAssignmentIssue`:
  ```javascript
  const hasActiveAssignmentIssue = Boolean(
    asset.issues?.some(i => 
      (asset.currentAssignmentId && String(i.assignmentId) === String(asset.currentAssignmentId)) ||
      (i.status !== 'resolved' && String(i.reportedBy?._id || i.reportedBy) === String(currentEmployeeId))
    )
  );
  ```
  If `hasActiveAssignmentIssue`, hide the "Report Issue" button and display an "Issue Reported" indicator.

### 2. Custodian Selection & Dropdown Bug Fix (M23)
#### In `CustodianSelect.jsx`:
- Fix ID comparison:
  ```javascript
  const isMatch = (a, b) => {
    if (!a || !b) return false;
    const strA = String(a._id || a.id || a);
    const strB = String(b._id || b.id || b);
    return strA === strB;
  };
  ```
- Use `isMatch` for `selectedEmployee` lookup and `isSelected` option highlight.
#### In `AssetAssignModal.jsx`:
- Add `useEffect` to reset form state:
  ```javascript
  useEffect(() => {
    if (isOpen) {
      setEmployeeId('');
      setAssignedDate(new Date().toISOString().split('T')[0]);
      setCondition('good');
      setNotes('');
      setErrorMsg('');
    }
  }, [isOpen, asset?._id]);
  ```
- Ensure query filters strictly eligible active/probationary employees (`status: 'Active'`).

### 3. Recruitment Offer Configuration & Preview (M15)
#### In `OfferLetterModal.jsx`:
- Initial State:
  ```javascript
  const [baseSalaryPkr, setBaseSalaryPkr] = useState('');
  const [joiningDate, setJoiningDate] = useState('');
  const [probationMonths, setProbationMonths] = useState(3);
  const [allowances, setAllowances] = useState([]);
  ```
- Dynamic Preview URL:
  ```javascript
  const previewParams = new URLSearchParams({
    preview: 'true',
    salaryPkr: baseSalaryPkr || '0',
    joiningDate: joiningDate || '',
    probation: String(probationMonths),
    token: accessToken || ''
  });
  const previewHref = `${getApiBaseUrl()}/recruitment/candidates/${candidate._id}/offer/pdf?${previewParams.toString()}`;
  ```
- Validation on submit:
  ```javascript
  if (!baseSalaryPkr || isNaN(Number(baseSalaryPkr)) || Number(baseSalaryPkr) <= 0) {
    setErrorMsg('Monthly Base Salary must be a positive number.');
    return;
  }
  if (!joiningDate) {
    setErrorMsg('Please select a proposed joining date.');
    return;
  }
  ```

#### In `recruitment.controller.js` (`downloadOfferLetterPdf`):
- Check for `req.query.preview === 'true'`:
  ```javascript
  export const downloadOfferLetterPdf = asyncHandler(async (req, res) => {
    const { candidate } = await recruitmentService.getCandidateById(req.params.id, req.user, req.permissionScope);
    
    let offerDetails = candidate.offerDetails;
    const isPreview = String(req.query.preview) === 'true';

    if (isPreview) {
      // Build ephemeral preview offer details from query or candidate draft
      offerDetails = {
        baseSalaryPaisa: req.query.salaryPkr ? Math.round(Number(req.query.salaryPkr) * 100) : (offerDetails?.baseSalaryPaisa || 0),
        joiningDate: req.query.joiningDate ? new Date(req.query.joiningDate) : (offerDetails?.joiningDate || new Date()),
        probationMonths: req.query.probation ? Number(req.query.probation) : (offerDetails?.probationMonths || 3),
        allowances: offerDetails?.allowances || []
      };
    } else if (!offerDetails || offerDetails.status !== 'Issued') {
      throw new ApiError(404, 'No offer letter has been issued for this candidate yet.');
    }

    let companyName = 'HRM Enterprise Suite';
    try {
      const company = await SettingService.getSetting('company');
      if (company?.name) companyName = company.name;
    } catch {}

    streamOfferLetterPdf(res, {
      candidate,
      job: candidate.jobId || {},
      offerDetails,
      companyName
    });
  });
  ```

#### In `offerPdf.service.js`:
- Add defensive null-safety for `candidate.phone`, `job.title`, `job.location`, `job.employmentType`.

### 4. Automated Idempotent Hiring Confirmation Email (M15)
#### In `recruitment.service.js`:
- Create helper `dispatchHiringEmail(candidate, job, actor)`:
  ```javascript
  const dispatchHiringEmail = async (candidate, job) => {
    if (!candidate?.email) return;
    try {
      const joiningFormatted = candidate.offerDetails?.joiningDate
        ? new Date(candidate.offerDetails.joiningDate).toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' })
        : 'To be confirmed during onboarding';
      
      const salaryFormatted = candidate.offerDetails?.baseSalaryPaisa
        ? `PKR ${(candidate.offerDetails.baseSalaryPaisa / 100).toLocaleString('en-PK')} / month`
        : 'As per formal offer agreement';

      await emailService.sendMail({
        to: candidate.email,
        subject: `Welcome to the Team! Employment Confirmation - ${job?.title || 'Team Member'}`,
        html: `
          <div style="font-family: sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #00C471;">Welcome to the Team, ${candidate.name}!</h2>
            <p>We are delighted to confirm your appointment for the position of <strong>${job?.title || 'your new role'}</strong>.</p>
            <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
              <p style="margin: 4px 0;"><strong>Position:</strong> ${job?.title || 'N/A'}</p>
              <p style="margin: 4px 0;"><strong>Agreed Compensation:</strong> ${salaryFormatted}</p>
              <p style="margin: 4px 0;"><strong>Anticipated Start Date:</strong> ${joiningFormatted}</p>
            </div>
            <p>Our People Operations team will contact you shortly with onboarding instructions and workplace credentials.</p>
            <p>Best regards,<br/><strong>People & Talent Operations</strong></p>
          </div>
        `
      });
      await Candidate.updateOne({ _id: candidate._id }, { $set: { hiringEmailSentAt: new Date() } });
    } catch (emailErr) {
      console.error('[Hiring Email Failed]', emailErr.message);
      // Non-blocking: Do not revert hiring transaction
    }
  };
  ```
- Invoke in:
  1. `hireCandidate`: When candidate status transitions to `Hired`.
  2. `updateCandidateStage`: When candidate status transitions to `Hired` and `candidate.stage !== 'Hired'`.

---

## Verification Plan

### Automated Vitest Suite
File: `backend/tests/assets-and-recruitment.bugfixes.test.js`
1. **Asset Single Issue Cycle**:
   - Assign asset to Employee A -> report issue -> verify `assignmentId` set -> report issue again -> assert HTTP 400.
   - Resolve issue -> attempt report under same assignment -> assert HTTP 400.
   - Return asset -> reassign to Employee A (new cycle) -> report issue -> assert HTTP 200.
2. **Asset Assignment Modal Validation**:
   - Query employees -> select employee -> assign asset -> verify `asset.assignedTo` matches `employee._id`.
3. **Offer Configuration Dynamic Amount**:
   - Issue offer with custom `baseSalaryPaisa: 35000000` and specific `joiningDate` -> assert persisted values in DB.
4. **Offer Preview PDF**:
   - Request preview PDF before offer is officially issued (`?preview=true`) -> assert HTTP 200 and Content-Type `application/pdf`.
5. **Hiring Email & Idempotency**:
   - Transition candidate from 'Offer' to 'Hired' -> assert email dispatched and `hiringEmailSentAt` set.
   - Update candidate tags/notes while 'Hired' -> assert no duplicate email dispatched.

### Static Code Quality
- `npx oxlint --deny-warnings` (0 errors).
- `npm run build --prefix frontend` (clean bundle).
