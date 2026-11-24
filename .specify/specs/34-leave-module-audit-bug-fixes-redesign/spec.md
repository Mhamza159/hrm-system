# Feature Specification: Leave Module Audit, Bug Fixes, UI/UX Redesign & System Integration

**Feature Branch**: `34-leave-module-audit-bug-fixes-redesign`

**Created**: 2026-11-23

**Status**: Draft

**Input**: User description: "Leave Module — Complete Audit, Bug Fixes, UI/UX Redesign & System Integration (Employee Leave Cancellation Modal, Sick Leave Modal Scroll & Layout, Public Holiday Modal Redesign, Public Holiday Notification Delivery, Public Holiday Archive/Permanent Delete Text & RBAC Enforcement)"

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Employee Approved Leave Cancellation Modal & Workflow (Priority: P1)

As an employee whose leave request has already been approved, when my plans change and I click "Cancel Leave", I want to see a clear, dedicated confirmation modal displaying my leave details (type, dates, days, status) and enter a cancellation reason, so that I can cancel with confidence without relying on raw browser prompts, and ensure my leave balance is restored and my manager/HR is immediately notified.

**Why this priority**:
Currently, `MyLeavesPage.jsx` relies on a raw browser `window.prompt()`, breaking UX immersion and design system consistency. In addition, the backend `cancelLeave` restores leave balances and removes attendance records but fails to dispatch notifications to the manager/HR and omits real-time socket cache invalidation, creating state desynchronization.

**Independent Test**:
Can be fully tested by opening an approved leave request on My Leaves, clicking "Cancel", verifying the `LeaveCancellationModal` displays full details, submitting cancellation, and verifying that the modal closes, leave status transitions to `Cancelled`, the leave balance is credited back, attendance records are removed, an audit log is written, and real-time cache broadcast & notifications reach the manager.

**Acceptance Scenarios**:

1. **Given** an employee has an `Approved` leave request, **When** they click "Cancel Leave" in `MyLeavesPage.jsx`, **Then** a styled Elvara Forest `LeaveCancellationModal` opens displaying Leave Type, Start Date, End Date, Total Days, and `Approved` status badge.
2. **Given** the `LeaveCancellationModal` is open, **When** the employee provides a cancellation reason and clicks "Confirm Cancellation", **Then** the button shows a loading spinner, duplicate clicks are disabled, the backend cancels the leave, credits `LeaveBalance`, cleans up linked `Attendance` records, dispatches a `leave.cancelled` notification to reporting managers/HR, broadcasts `LEAVES` tag invalidation, and toasts success.
3. **Given** the employee changes their mind, **When** they click "Keep Leave" or close the modal, **Then** no API request is sent, and the leave remains in `Approved` status.

---

### User Story 2 - Sick Leave Application Modal Scroll & Viewport Clipping Fix (Priority: P1)

As an employee or supervisor applying for Sick Leave (or any leave requiring medical document uploads), I want the application modal to scroll smoothly within the viewport on laptop and mobile screens, with sticky headers and footers, so that all form controls and upload dropzones remain accessible and clickable without clipping.

**Why this priority**:
On lower-resolution screens or laptop displays, `ApplyLeaveModal.jsx` lacks a bounded viewport flex container (`max-h-[calc(100vh-2rem)] flex flex-col`) and an internal scrollable body (`overflow-y-auto`). When the user selects "Sick Leave" and medical upload dropzones or policy notes expand, the modal clips off-screen, hiding action buttons and preventing form submission.

**Independent Test**:
Can be fully tested by opening the Leave Application modal, selecting "Sick Leave", toggling all fields, resizing the browser to small laptop resolution (1366x768) and mobile (375x667), and verifying that the header and footer remain pinned, the body scrolls smoothly via mouse wheel and touch, dropdowns do not get clipped, and background page scroll is locked.

**Acceptance Scenarios**:

1. **Given** an employee opens the Apply Leave modal, **When** they select "Sick Leave" and additional fields (medical certificate dropzone, emergency contacts) render, **Then** the modal height adapts without overflowing off-screen (`max-h-[90vh] flex flex-col`), the header remains pinned at the top, the submit/cancel buttons remain pinned at the bottom, and the form body scrolls smoothly.
2. **Given** a user is interacting with date pickers or select dropdowns inside the scrollable modal, **When** the dropdown menu opens, **Then** options are fully visible and not clipped by overflow containers.
3. **Given** the modal is open, **When** the user scrolls with touchpad, mouse wheel, or touch swipe, **Then** only the modal interior scrolls and the background window scroll is locked.

---

### User Story 3 - Public Holiday Add/Edit Modal Complete UI Redesign (Priority: P2)

As an HR Administrator or Super Admin, when managing company public holidays, I want modern, accessible, and responsive Add, Edit, and View Public Holiday modals matching the Elvara Forest design system, so that holiday management is intuitive and visually cohesive.

**Why this priority**:
The current `HolidayModal.jsx` has inconsistent spacing, dated form inputs, poor contrast, and unpolished date pickers. Redesigning this modal brings it to the top-tier enterprise standard established in Phases 24–33.

**Independent Test**:
Can be tested by navigating to `/leaves/holidays`, clicking "Add Holiday" or "Edit Holiday", verifying the updated UI layout, typography, inputs, dark-mode Elvara Forest tokens, validation errors, and saving the record.

**Acceptance Scenarios**:

1. **Given** an authorized HR user visits the Holidays page, **When** they click "Add Holiday", **Then** a modal opens with Elvara Forest tokens (`#061A14`, `#111D17`, `#00C471`), clear group headings, required indicators, standardized inputs, and accessible keyboard navigation (`Escape` to close, `Tab` cycling).
2. **Given** the form is submitted with empty required fields, **When** the user clicks "Create Holiday", **Then** clean inline validation errors appear without shifting layout destructively.
3. **Given** editing an existing holiday, **When** the modal opens in edit mode, **Then** existing values populate correctly and saving updates the record with accurate loading indicators.

---

### User Story 4 - Public Holiday Creation Notification Delivery (Priority: P2)

As an employee or organization member, when HR publishes a new public holiday, I want to receive an in-app notification and badge update, so that I am promptly aware of upcoming non-working days.

**Why this priority**:
Currently, `createHoliday` in `leave.service.js` creates the holiday in the database and logs an audit entry, but completely misses calling the notification service. Consequently, employees are unaware of newly published holidays until they manually inspect the calendar.

**Independent Test**:
Can be tested by creating a holiday via the Admin/HR account and verifying that `notify()` generates notification records for active organization members, the socket delivers the notification in real-time, the notification badge increments, and clicking the notification redirects to `/leaves/holidays`.

**Acceptance Scenarios**:

1. **Given** an HR Admin creates a new Public Holiday, **When** the holiday is saved successfully in the database, **Then** `notify()` is invoked targeting active staff, creating in-app notification records with type `holiday.created`.
2. **Given** an employee is online via WebSocket, **When** the holiday notification is dispatched, **Then** the employee's notification bell increments, toast feedback is shown, and the RTK Query `HOLIDAYS` cache is invalidated across connected clients.
3. **Given** the holiday creation fails or validation rejects the input, **Then** no notifications are dispatched.

---

### User Story 5 - Public Holiday Archive & Permanent Delete RBAC & Professional Wording (Priority: P2)

As a regular employee, I must never see or access the Public Holiday "Archive" tab or any archive action buttons. As an authorized Admin, when permanently deleting an archived holiday, I want clear, professional warning text highlighting the irreversible nature of permanent deletion.

**Why this priority**:
Employees currently see the "Archive" tab button in `HolidaysPage.jsx` and can query inactive holidays if backend filters aren't enforced. Furthermore, the existing permanent delete confirmation dialog text is generic and unprofessional.

**Independent Test**:
Can be tested by logging in as an employee with standard permissions and verifying that the "Archive" tab is invisible, direct API queries for archived holidays return empty/forbidden, and when logging in as Super Admin to permanently delete a holiday, a professional warning modal appears clearly describing the action.

**Acceptance Scenarios**:

1. **Given** an employee logs in without `leave.settings` permission, **When** they visit `/leaves/holidays`, **Then** the "Archive" tab button is not rendered, and archived holiday action buttons are hidden.
2. **Given** an unprivileged employee calls `GET /api/v1/leaves/holidays?isActive=false`, **When** the request reaches `leave.service.getHolidays`, **Then** the backend overrides `isActive` to `true` (enforcing active-only for non-admins) or rejects unauthorized queries.
3. **Given** an authorized Super Admin views an archived holiday and clicks "Permanently Delete", **When** the confirmation modal opens, **Then** the modal states:
   - **Title**: "Permanently Delete Public Holiday?"
   - **Body**: "You are about to permanently delete **[Holiday Name]** scheduled for [Date]. This action cannot be undone. Historical records and calendars referencing this date may be affected."
   - **Buttons**: "Cancel" and "Permanently Delete" (with danger button styling and loading indicator).

---

### Edge Cases

- **Leave Cancellation on Finalized Payroll Period**: If an employee cancels an approved leave belonging to an already-finalized/locked payroll month, the cancellation must record an audit flag for retroactive adjustment without corrupting finalized payroll records.
- **Overlapping Approved Holidays & Leaves**: When a holiday is added that overlaps with an already-approved annual leave, the system alerts the employee and leaves balance intact unless recalculation is requested.
- **Rapid Multi-Clicking on Modals**: All modal confirm buttons must have disabled and loading states while mutations are in flight to prevent duplicate submissions or multiple notification broadcasts.
- **Mobile Viewport Soft Keyboard**: On mobile devices, opening text inputs inside `ApplyLeaveModal` or `LeaveCancellationModal` must not hide form action buttons behind the virtual keyboard.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST provide a dedicated `LeaveCancellationModal.jsx` component replacing `window.prompt()` in `MyLeavesPage.jsx`.
- **FR-002**: The `LeaveCancellationModal` MUST present leave details: Leave Type, Start Date, End Date, Total Days, and Current Approval Status.
- **FR-003**: The `LeaveCancellationModal` MUST require a non-empty cancellation reason (min 5 characters) before allowing submission.
- **FR-004**: System MUST restore the employee's `LeaveBalance` (both `used` and `pending` counters) when an approved or pending leave is successfully cancelled.
- **FR-005**: System MUST delete or revert any linked `Attendance` records marked as `On Leave` for the cancelled dates when an approved leave is cancelled.
- **FR-006**: System MUST dispatch a `leave.cancelled` notification to the employee's reporting manager and HR admins upon approved leave cancellation.
- **FR-007**: System MUST broadcast real-time cache invalidation (`LEAVES`, `ATTENDANCE`, `LEAVE_BALANCES`) via WebSocket upon leave cancellation.
- **FR-008**: `ApplyLeaveModal.jsx` MUST constrain height to `max-h-[90vh]`, structure layout into pinned header, scrollable body (`overflow-y-auto`), and pinned footer.
- **FR-009**: `HolidayModal.jsx` MUST be redesigned following the Elvara Forest design system (`#061A14`, `#111D17`, `#00C471`, accessible contrast, clean typography, standardized inputs).
- **FR-010**: System MUST dispatch an in-app notification (`holiday.created`) and broadcast cache invalidation (`HOLIDAYS`) to all active organization employees upon successful creation of a public holiday.
- **FR-011**: System MUST restrict the "Archive" tab in `HolidaysPage.jsx` to users holding `leave.settings` permission.
- **FR-012**: Backend `leave.service.getHolidays` MUST enforce `isActive: true` filtering by default for users without `leave.settings` permissions, preventing unauthorized access to archived holidays.
- **FR-013**: The Permanent Delete confirmation dialog in `HolidaysPage.jsx` MUST feature professional warning wording explicitly naming the holiday and explaining that the deletion is permanent and irreversible.
- **FR-014**: System MUST log comprehensive `AuditLog` entries for every holiday creation, archival, restoration, permanent deletion, and leave cancellation.
- **FR-015**: All modals MUST support keyboard accessibility (`Escape` key to close, `Tab` focus trap) and lock background scroll while mounted.

### Key Entities

- **Leave**: Represents an employee leave request (`employee`, `leaveType`, `startDate`, `endDate`, `totalDays`, `status: pending|approved|rejected|cancelled`, `cancellationReason`).
- **LeaveBalance**: Tracks allocated, used, and remaining leave quotas per employee per leave type per calendar year.
- **Holiday**: Represents an official non-working company public holiday (`name`, `date`, `year`, `type: gazetted|optional|restricted`, `isLunar`, `isActive`, `description`).
- **Notification**: In-app notifications alerting employees, managers, and HR about leave requests, cancellations, and holiday announcements.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% elimination of browser native `window.prompt()` / `window.alert()` in the Leave module.
- **SC-002**: Zero UI clipping or inaccessible buttons in `ApplyLeaveModal` across standard desktop (1920x1080), laptop (1366x768), tablet (768x1024), and mobile (375x667) viewports.
- **SC-003**: 100% automated notification generation and delivery for public holiday creation verified via automated tests.
- **SC-004**: Zero unauthorized access: Non-admin users are completely unable to view or retrieve archived public holidays via UI or direct API.
- **SC-005**: All automated unit and integration tests for Leave cancellation, Holiday management, and RBAC pass with 100% success rate.
- **SC-006**: 0 Oxlint/ESLint errors and successful Vite production build.

---

## Assumptions

- The organization uses standard Elvara Forest design tokens and dark/light mode standards established across the HRM application.
- Notifications follow the existing `notificationService.createNotification` / `notify()` pattern with WebSocket push.
- The RBAC permission governing holiday administration and leave policies is `leave.settings`.
- Public holiday creation notifies all active employees across the organization unless department/branch scoping is explicitly configured.
