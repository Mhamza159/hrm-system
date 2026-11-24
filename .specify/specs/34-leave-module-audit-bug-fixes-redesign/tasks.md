# Tasks: Leave Module Audit, Bug Fixes, UI/UX Redesign & System Integration

**Input**: Design documents from `.specify/specs/34-leave-module-audit-bug-fixes-redesign/`  
**Prerequisites**: [plan.md](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/34-leave-module-audit-bug-fixes-redesign/plan.md), [spec.md](file:///c:/Users/hamih/OneDrive/Desktop/AtoZ%20Coder/Advanced%20MERN/HRM/.specify/specs/34-leave-module-audit-bug-fixes-redesign/spec.md)  
**Tests**: Automated Vitest suite in `backend/tests/leave.cancellation-and-holiday-notification.test.js`

---

## Format: `[ID] [P?] [Story] Description`
- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: User story mapping (US1 = Leave Cancellation, US2 = Sick Leave Modal Scroll, US3 = Holiday Modal Redesign, US4 = Holiday Notification, US5 = Holiday Archive RBAC & Text)

---

## Phase 1: Setup & Foundational Infrastructure

**Purpose**: Test harness preparation and baseline validation

- [x] T001 Setup test harness and mocks for leave cancellation notifications, socket broadcasts, and holiday RBAC in `backend/tests/leave.cancellation-and-holiday-notification.test.js`

---

## Phase 2: User Story 1 - Approved Leave Cancellation Modal & Backend Workflow (Priority: P1) 🎯 MVP

**Goal**: Replace raw `window.prompt()` in `MyLeavesPage.jsx` with a dedicated `LeaveCancellationModal.jsx`, and ensure backend `cancelLeave` dispatches notifications to the reporting manager and HR approvers, records audit logs, and triggers real-time socket cache invalidation.

**Independent Test**:
Open My Leaves page with an approved leave request, click "Cancel Leave", verify the modal displays leave type, start/end date, and total days, input cancellation reason, submit, and verify status changes to cancelled, balance is restored, attendance records are removed, and notification & socket invalidation are triggered.

### Implementation for User Story 1

- [x] T002 [P] [US1] Create `frontend/src/features/leaves/components/LeaveCancellationModal.jsx` adhering to Elvara Forest design system tokens (`#061A14`, `#111D17`, `#00C471`), showing leave summary details, mandatory cancellation reason textarea (min 5 chars), error state, and loading spinner.
- [x] T003 [US1] Refactor `frontend/src/features/leaves/pages/MyLeavesPage.jsx` to replace `window.prompt()` with `LeaveCancellationModal`, managing modal state (`selectedLeaveToCancel`), and invoking `cancelLeave` mutation with toast feedback.
- [x] T004 [US1] Enhance `cancelLeave` in `backend/src/modules/leaves/leave.service.js` to dispatch notifications to the employee's reporting manager and HR approvers via `notify()`, and emit real-time WebSocket cache invalidation via `broadcastCacheInvalidation(['Leave', 'LeaveBalance', 'Attendance'], { company: true })`.

**Checkpoint**: User Story 1 fully functional and independently testable.

---

## Phase 3: User Story 2 - Sick Leave Application Modal Scroll & Viewport Clipping Fix (Priority: P1)

**Goal**: Fix modal container and scrolling in `ApplyLeaveModal.jsx` so that forms with extra fields (such as Sick Leave with medical certificate dropzone and policy notes) scroll smoothly within the viewport on laptops and mobile devices without clipping action buttons.

**Independent Test**:
Open Apply Leave modal, select Sick Leave with >= 3 days duration to expand the medical attachment dropzone, resize screen to small laptop (1366x768) and mobile (375x667), verify header and footer are pinned, form body scrolls smoothly, and inputs/buttons are fully accessible.

### Implementation for User Story 2

- [x] T005 [US2] Refactor `frontend/src/features/leaves/components/ApplyLeaveModal.jsx` layout:
  - Bounded viewport container: `max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden`
  - Pinned sticky header with `shrink-0`
  - Scrollable form body: `flex-1 overflow-y-auto pr-1`
  - Pinned action footer with `shrink-0 bg-white dark:bg-slate-900`
  - Background page scroll lock while modal is open

**Checkpoint**: User Story 2 fully functional with smooth scrolling and zero clipping across all screen sizes.

---

## Phase 4: User Story 3 - Public Holiday Add/Edit Modal Redesign (Priority: P2)

**Goal**: Redesign `HolidayModal.jsx` into a modern, accessible, and responsive dialog conforming to the Elvara Forest enterprise design system.

**Independent Test**:
Navigate to `/leaves/holidays`, open Add Holiday and Edit Holiday modals, verify clean field grouping, date picker, category selection cards, lunar calendar toggle, inline error messages, and keyboard accessibility (`Escape` to close).

### Implementation for User Story 3

- [x] T006 [US3] Redesign `frontend/src/features/leaves/components/HolidayModal.jsx` with Elvara Forest design system tokens (`#061A14`, `#111D17`, `#00C471`), rounded-2xl inputs, category pills/cards, lunar toggle switch, inline validations, and accessible footer buttons with loading states.

**Checkpoint**: User Story 3 fully functional and visually aligned with design system specifications.

---

## Phase 5: User Story 4 - Public Holiday Creation Notification Delivery (Priority: P2)

**Goal**: Deliver in-app and real-time WebSocket notifications to all active organization employees when a new public holiday is published.

**Independent Test**:
Create a public holiday as HR Admin, verify that `notify()` generates notification records for active organization users, WebSocket emits `notification:new`, the notification bell badge increments, and `broadcastCacheInvalidation(['Holiday'])` refreshes client cache.

### Implementation for User Story 4

- [x] T007 [US4] Update `createHoliday` in `backend/src/modules/leaves/leave.service.js` to query active users (`isActive: true, isDeleted: { $ne: true }`), dispatch in-app notifications via `notify()`, and emit `broadcastCacheInvalidation(['Holiday'], { company: true })`.

**Checkpoint**: User Story 4 fully functional with verified notification generation and socket broadcast.

---

## Phase 6: User Story 5 - Public Holiday Archive Tab RBAC & Permanent Delete Text (Priority: P2)

**Goal**: Enforce RBAC on frontend and backend so regular employees cannot see or query the Public Holiday Archive tab, and overhaul the Permanent Delete confirmation dialog text to be professional and explicit regarding irreversibility.

**Independent Test**:
Log in as standard employee, verify Archive tab pill is hidden in `HolidaysPage.jsx` and querying `isActive=false` returns only active records. Log in as Super Admin, delete an archived holiday, and verify the professional warning modal.

### Implementation for User Story 5

- [x] T008 [P] [US5] Refactor `frontend/src/features/leaves/pages/HolidaysPage.jsx`:
  - Check `can('leave.settings', 'Leave') || can('leave.settings', 'all')` using `usePermission()`.
  - Hide Archive tab pill and archive actions for unauthorized users; fallback `categoryFilter` to `'all'`.
  - Update `ConfirmDialog` for permanent deletion with professional wording:
    - Title: "Permanently Delete Public Holiday?"
    - Message: "You are about to permanently delete this public holiday. This action cannot be undone. Please make sure you understand the consequences before proceeding."
    - Actions: "Cancel" & "Permanently Delete" (danger variant).
- [x] T009 [P] [US5] Update `getHolidays` in `backend/src/modules/leaves/leave.service.js` and `backend/src/modules/leaves/leave.controller.js` to pass `req.user` and enforce `query.isActive = true` when caller lacks `leave.settings` permission.

**Checkpoint**: User Story 5 fully functional with frontend & backend RBAC security and professional dialog copy.

---

## Phase 7: Polish, Quality Assurance & Verification

**Purpose**: Automated end-to-end testing, linting, and build verification

- [x] T010 Implement automated test scenarios in `backend/tests/leave.cancellation-and-holiday-notification.test.js`:
  - Approved leave cancellation restores balance, cleans attendance, notifies manager & HR, broadcasts cache invalidation.
  - Holiday creation notifies all active users and broadcasts cache invalidation.
  - `getHolidays` restricts archived records from non-admin users.
- [x] T011 Run Oxlint on all modified files, execute Vitest test suite, and run Vite production build in `frontend/`.

---

## Dependencies & Execution Order

1. **Phase 1 (Setup)**: T001
2. **Phase 2 (US1 - MVP)**: T002, T003, T004 (can run after Phase 1)
3. **Phase 3 (US2 - Sick Leave Scroll)**: T005 (can run in parallel with US1)
4. **Phase 4 (US3 - Holiday Modal Redesign)**: T006 (independent frontend task)
5. **Phase 5 (US4 - Holiday Notifications)**: T007 (backend service task)
6. **Phase 6 (US5 - Holiday Archive RBAC & Text)**: T008, T009 (frontend & backend RBAC tasks)
7. **Phase 7 (QA & Verification)**: T010, T011 (after all tasks complete)
