# Implementation Plan: Leave Module Audit, Bug Fixes, UI/UX Redesign & System Integration

**Branch**: `34-leave-module-audit-bug-fixes-redesign` | **Date**: 2026-11-23 | **Spec**: [`.specify/specs/34-leave-module-audit-bug-fixes-redesign/spec.md`](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/34-leave-module-audit-bug-fixes-redesign/spec.md)

**Input**: Feature specification from `.specify/specs/34-leave-module-audit-bug-fixes-redesign/spec.md`  
**Role & Guidelines**: Senior Architect, Full-Stack Engineer, UI/UX Craft & Ponytail Ladder (Native first, standard library, zero new dependencies, root-cause bug fixing, no AI slop, English only).

---

## 1. Executive Summary & Architecture Blueprint

### 1.1 Problem Statement & Intent
A comprehensive audit of the Leave and Public Holiday modules revealed several critical operational, UI/UX, and architectural gaps:
1. **Employee Approved Leave Cancellation**: `MyLeavesPage.jsx` currently relies on a native browser `window.prompt()` for inputting cancellation reasons. In addition, the backend `cancelLeave` restores leave balances and removes attendance records, but fails to dispatch `notify()` alerts to the reporting manager and HR approvers, and misses WebSocket cache invalidation (`broadcastCacheInvalidation`).
2. **Sick Leave Application Modal Scroll & Viewport Clipping**: `ApplyLeaveModal.jsx` lacks a bounded viewport flex container (`max-h-[90vh] flex flex-col`) with an internal scrollable form body (`overflow-y-auto`). When employees select "Sick Leave" and medical document upload dropzones or policy notes expand, the modal clips beyond the viewport, rendering submit and cancel buttons unreachable on smaller laptops and mobile screens.
3. **Public Holiday Add/Edit Modal Redesign**: `HolidayModal.jsx` displays dated input styling, poor layout balance, and suboptimal accessibility contrast. It must be completely redesigned into a modern Elvara Forest enterprise modal (`#061A14`, `#111D17`, `#00C471`).
4. **Public Holiday Creation Notification Failure**: When an HR admin creates a public holiday in `createHoliday` (`leave.service.js`), the holiday is saved and an audit log is recorded, but no notifications are generated for organization members. Employees receive zero in-app or real-time alerts about upcoming holidays.
5. **Public Holiday Archive Tab RBAC & Permanent Delete Text**: Non-administrative employees can see the "Archive" tab pill in `HolidaysPage.jsx`, and `getHolidays` in `leave.service.js` returns inactive holidays if no active filter is supplied. Furthermore, the permanent delete confirmation dialog text is generic and lacks clear warnings regarding irreversibility.

---

## 2. Technical Context & Scope

- **Runtime & Stack**: Node.js 22, Express 4, MongoDB (Mongoose 8), React 18, Vite, Redux Toolkit Query, Tailwind CSS, Lucide React.
- **Affected Backend Modules**:
  - `backend/src/modules/leaves/leave.service.js`:
    - `cancelLeave`: Add manager & HR notifications via `notify()`, emit socket cache invalidation for `['Leave', 'LeaveBalance', 'Attendance']`.
    - `createHoliday`: Dispatch `notify()` to all active organization users and emit socket cache invalidation for `['Holiday']`.
    - `getHolidays`: Accept `user` parameter. Enforce `query.isActive = true` when user is not Super Admin or lacks `leave.settings` permission.
  - `backend/src/modules/leaves/leave.controller.js`: Pass `req.user` into `leaveService.getHolidays(req.query, req.user)`.
- **Affected Frontend Modules**:
  - `frontend/src/features/leaves/components/LeaveCancellationModal.jsx` *(New)*: Dedicated Elvara Forest modal displaying leave summary, mandatory reason input, loading spinner, and error handling.
  - `frontend/src/features/leaves/pages/MyLeavesPage.jsx`: Replace `window.prompt()` with `LeaveCancellationModal`.
  - `frontend/src/features/leaves/components/ApplyLeaveModal.jsx`: Redesign modal wrapper into a bounded flex column (`max-h-[90vh] flex flex-col`), pinned header, scrollable body (`overflow-y-auto pr-1`), and pinned footer. Lock background scroll while open.
  - `frontend/src/features/leaves/components/HolidayModal.jsx`: Complete redesign with Elvara Forest design system tokens, clean typography, standardized input groups, inline validations, and keyboard accessibility.
  - `frontend/src/features/leaves/pages/HolidaysPage.jsx`:
    - Condition the "Archive" tab button and archive category filtering on `can('leave.settings', 'Leave') || can('leave.settings', 'all')`.
    - Redesign Permanent Delete confirmation dialog text with clear, professional warning language detailing irreversible consequences.
- **Testing & Verification**:
  - `backend/tests/leave.cancellation-and-holiday-notification.test.js`: Vitest test suite testing approved leave cancellation notifications, socket cache invalidation, public holiday notification delivery to active staff, and RBAC query filtering for archived holidays.

---

## 3. Architecture Diagrams

### 3.1 Sequence Diagram: Approved Leave Cancellation Workflow
```mermaid
sequenceDiagram
    autonumber
    actor Employee as Employee
    participant App as Web Frontend (React)
    participant Modal as LeaveCancellationModal
    participant API as Express Router
    participant Service as leave.service.js
    participant Notify as notify.service.js
    participant Socket as socket.service.js
    participant DB as MongoDB Atlas

    Employee->>App: Clicks "Cancel Leave" on Approved Leave
    App->>Modal: Opens with leave details (Type, Dates, Days)
    Employee->>Modal: Enters reason & clicks "Confirm Cancellation"
    Modal->>API: PATCH /api/v1/leaves/:id/cancel { cancellationReason }
    API->>Service: cancelLeave(leaveId, reason, user)
    Service->>DB: Restore LeaveBalance (usedDays - daysToRestore)
    Service->>DB: Delete future on_leave Attendance records
    Service->>DB: Update Leave status = 'cancelled'
    Service->>DB: Record AuditLog (LEAVE_CANCEL)
    Service->>Notify: notify(managerId & hrUserIds, "Leave Cancelled")
    Service->>Socket: broadcastCacheInvalidation(['Leave', 'LeaveBalance', 'Attendance'])
    Service-->>API: 200 OK (updated leave)
    API-->>Modal: Success
    Modal-->>App: Closes modal & toasts success
```

### 3.2 Sequence Diagram: Public Holiday Creation & Broadcast
```mermaid
sequenceDiagram
    autonumber
    actor HR as HR Admin
    participant App as Web Frontend (React)
    participant Modal as HolidayModal (Redesigned)
    participant API as Express Router
    participant Service as leave.service.js
    participant Notify as notify.service.js
    participant Socket as socket.service.js
    participant DB as MongoDB Atlas

    HR->>Modal: Submits new holiday details
    Modal->>API: POST /api/v1/leaves/holidays
    API->>Service: createHoliday(data, actor)
    Service->>DB: Create Holiday record
    Service->>DB: Record AuditLog (HOLIDAY_CREATE)
    Service->>DB: Query active staff User IDs
    Service->>Notify: notify(allActiveUserIds, "New Public Holiday Published")
    Service->>Socket: broadcastCacheInvalidation(['Holiday'])
    Service-->>API: 201 Created
    API-->>App: Refreshes holiday roster & invalidates RTK Query cache
```

---

## 4. Detailed Component & Service Designs

### 4.1 `LeaveCancellationModal.jsx` (New Component)
- **Location**: `frontend/src/features/leaves/components/LeaveCancellationModal.jsx`
- **Props**:
  - `isOpen: boolean`
  - `onClose: () => void`
  - `leave: object` (contains `_id`, `leaveType`, `startDate`, `endDate`, `days`, `status`, etc.)
  - `onConfirm: (reason: string) => Promise<void>`
  - `isLoading: boolean`
- **Layout & Tokens**:
  - Backdrop: `fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in`
  - Container: `relative w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6`
  - Summary Card: Shows leave type badge, date range formatted cleanly, total duration in days, and an amber alert callout detailing balance restoration and attendance unlinking.
  - Reason Input: `<textarea>` with min 5 characters validation, placeholder explaining requirement for audit trails.
  - Actions: Secondary "Keep Leave" and Danger "Confirm Cancellation" with spinner state.

### 4.2 `ApplyLeaveModal.jsx` Layout & Scroll Refactor
- **Root Cause**: The outer wrapper lacked height bounding (`max-h-[90vh]`) and `flex flex-col`, causing the form to push submit buttons off-screen when conditional fields (e.g. `FileUpload` for Sick Leave >= 3 days) expanded.
- **Fix**:
  1. Set modal container to: `relative w-full max-w-lg max-h-[calc(100vh-2rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden`.
  2. Pin header at top with `p-6 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0`.
  3. Wrap form fields in `flex-1 overflow-y-auto p-6 space-y-4`.
  4. Pin footer actions at bottom with `p-6 pt-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900`.
  5. Add scroll-lock on document body while modal is open.

### 4.3 `HolidayModal.jsx` Complete UI Redesign
- **Redesign Requirements**:
  - Match Elvara Forest typography, border radii (`rounded-2xl` / `rounded-3xl`), and 1px hairline borders (`border-slate-200 dark:border-slate-800`).
  - Form Fields:
    - Holiday Name (Text input with clear placeholder)
    - Holiday Date (Date picker with clear labels)
    - Category / Type (`gazetted`, `optional`, `restricted`) with styled radio/toggle cards
    - Lunar Calendar Flag (Toggle switch with moon icon)
    - Description / Notes (Textarea)
  - Validation: Inline error messages styled with `AlertCircle`.
  - Accessible footer with Cancel and Submit buttons with in-flight loading states.

### 4.4 `HolidaysPage.jsx` RBAC & Text Refactor
- **RBAC Restriction**:
  - Import `usePermission` and check `const canManageSettings = can('leave.settings', 'Leave') || can('leave.settings', 'all');`.
  - Only include `{ id: 'archive', label: 'Archive', ... }` in the category filter pills if `canManageSettings` is true.
  - If a user lacks permission and `categoryFilter === 'archive'`, auto-fallback to `'all'`.
  - Hide archive action buttons on individual holiday cards/rows for unauthorized users.
- **Permanent Delete Text Overhaul**:
  - Update `ConfirmDialog` props for permanent deletion:
    - `title="Permanently Delete Public Holiday?"`
    - `message="You are about to permanently delete this public holiday. This action cannot be undone. Please make sure you understand the consequences before proceeding."`
    - `confirmText="Permanently Delete"`
    - `cancelText="Cancel"`

### 4.5 Backend Service Enhancements (`leave.service.js`)
1. **`cancelLeave`**:
   - Query reporting manager (`manager = await Employee.findById(applicant.reportsTo).populate('userId')`).
   - If `manager?.userId`, call:
     ```js
     await notify([manager.userId._id], {
       type: 'leave',
       title: 'Approved Leave Cancelled by Employee',
       message: `${applicant.firstName} ${applicant.lastName} has cancelled their approved leave (${leave.startDate.toISOString().split('T')[0]} to ${leave.endDate.toISOString().split('T')[0]}).`,
       link: '/leaves/approvals'
     });
     ```
   - Also dispatch to HR approvers via `notifyHRApprovers(...)`.
   - Call `broadcastCacheInvalidation(['Leave', 'LeaveBalance', 'Attendance'], { company: true })`.
2. **`createHoliday`**:
   - Fetch active users:
     ```js
     const activeUsers = await User.find({ isActive: true, isDeleted: { $ne: true } }, '_id').lean();
     if (activeUsers.length > 0) {
       await notify(activeUsers.map(u => u._id), {
         type: 'holiday',
         title: `Public Holiday: ${holiday.name}`,
         message: `${holiday.name} has been added for ${new Date(holiday.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`,
         link: '/leaves/holidays'
       });
     }
     ```
   - Call `broadcastCacheInvalidation(['Holiday'], { company: true })`.
3. **`getHolidays`**:
   - Accept `(filter = {}, user = null)`.
   - If `!user` or `!isUserAdminOrHR(user)`, enforce `query.isActive = true`.

---

## 5. Project Structure

```text
frontend/src/features/leaves/
├── components/
│   ├── ApplyLeaveModal.jsx          # Refactored: Flex column & overflow scroll fix
│   ├── HolidayModal.jsx             # Redesigned: Elvara Forest enterprise UI
│   └── LeaveCancellationModal.jsx  # New: Cancellation confirmation modal
└── pages/
    ├── HolidaysPage.jsx             # Refactored: Archive RBAC & permanent delete text
    └── MyLeavesPage.jsx             # Refactored: Replace window.prompt with modal

backend/src/modules/leaves/
├── leave.controller.js              # Refactored: Pass req.user to getHolidays
└── leave.service.js                 # Refactored: cancelLeave notifications & socket sync,
                                     # createHoliday notifications, getHolidays RBAC enforcement

backend/tests/
└── leave.cancellation-and-holiday-notification.test.js # New: Test suite covering all 5 user stories
```

---

## 6. Success & Verification Metrics

- **Unit/Integration Tests**: 100% pass rate in `leave.cancellation-and-holiday-notification.test.js`.
- **Lint & Syntax**: 0 Oxlint/ESLint errors across modified frontend and backend files.
- **Production Build**: Clean Vite production build (`npm run build` in `frontend`).
- **No Regressions**: Existing leave approval chains, balance calculations, and attendance deductions remain completely intact.
