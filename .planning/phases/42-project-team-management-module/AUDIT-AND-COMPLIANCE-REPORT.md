# Phase 42: Project & Team Management Module
## Complete Pre-Implementation Architecture, Documentation & RBAC/PBAC Compliance Audit

**Execution Date:** 2026-11-24  
**Target Milestone:** Project & Team Management Module (M22 Expansion & Team Lifecycle)  
**Author:** Senior Full-Stack Software Architect & Security Engineer  
**Status:** ✅ Complete Audit & Authorization Contract Established  

---

## 1. Documentation Inventory

Below is the verified inventory of all governing documentation inspected across `docs/` and architecture specifications:

| File Path | Document Name | Document Purpose | Relevant Sections | Authorization Rules Extracted | Related Documents |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `docs/ROLE-PERMISSION-VISIBILITY-MATRIX.md` | Role-Permission Visibility Matrix | Authoritative system matrix for RBAC/PBAC and frontend element visibility | Sections 1, 2, 3 | Zero UI Leakage Rule; `Can` component gating; backend 1:1 `checkPermission` middleware; Super Admin master override; dynamic RTK query cache invalidation on role changes | `docs/TECH-SPEC.md`, `backend/src/shared/permissions.js` |
| `docs/FRD.md` | Functional Requirements Document | Complete functional baseline across all modules | Section 5 (M26 RBAC), Section 9 (M22 Projects & Timesheets) | Permission catalogue definitions; 4 standard roles; custom role support; scope inheritance (`own`, `team`, `department`, `all`); timesheet compliance & approvals | `docs/BUILD-GUIDE.md`, `docs/MODULES.md` |
| `docs/TECH-SPEC.md` | Technical Specification | Full-stack engineering guidelines, layer pipelines, data models & security | Section 3 (Architecture Pipeline), Section 6 (RBAC), Section 8 (Security) | `routes` $\rightarrow$ `validate` (Zod) $\rightarrow$ `checkPermission` (CASL) $\rightarrow$ `controller` $\rightarrow$ `service` $\rightarrow$ `model`; standard response envelope; integer paisa financial invariant; UTC/`Asia:Karachi` date handling | `docs/FRD.md`, `backend/src/middlewares/checkPermission.js` |
| `docs/BUILD-GUIDE.md` | Vertical Slice Build Guide | Step-by-step checklist of vertical slices | Section 5 (M26), Section 23 (M22 Projects & Timesheets) | Slices 22.1–22.7 specifications: client & project CRUD, member assignments, timesheet entry, submit/approval workflows, utilization reporting, profitability analytics | `docs/FRD.md`, `docs/MODULES.md` |
| `docs/MODULES.md` | Modular Architecture Guide | End-to-end data flows, dependencies, and checklist | Section 9 (Office Management Modules: M22) | Dependency order: M3, M4; Project model charter; member scoping; timesheet submission lock; checkPermission conventions | `docs/BUILD-GUIDE.md` |
| `docs/UI-REFERENCE.md` | UI Reference Guideline | Design tokens, color palettes, and component standards | Sections 1–10 (Elvara Emerald Design System) | Dark canvas `#061A14`, card `#111D17`, border `#1A3125`, accent emerald `#00C471`; high-density data tables, centered dialog modals, accessible ARIA roles | `frontend/src/index.css` |
| `backend/src/shared/permissions.js` | Master Permission Catalogue | Centralized single source of truth for all valid action-subject tuples | `module: 'projects'` (lines 773–828), `MODULE_CATEGORIES` | `project.view`, `project.manage`, `timesheet.log`, `timesheet.approve`, `timesheet.compliance`, `report.utilization`, `report.profitability` with allowed/default scopes | `backend/src/middlewares/checkPermission.js`, `frontend/src/hooks/usePermission.js` |

---

## 2. Pre-Implementation Codebase & Architecture Audit

### 2.1 Existing Architecture & Reusable Components
1. **Backend Pipeline:**
   - Universal middleware pipeline: `authenticate` $\rightarrow$ `validate(schema)` $\rightarrow$ `checkPermission(action, subject)` $\rightarrow$ `controller` $\rightarrow$ `service` $\rightarrow$ `model`.
   - CASL `@casl/ability` dynamically compiles user roles and temporary delegations via `buildAbilityForUser` in `backend/src/middlewares/checkPermission.js`.
   - Centralized notifications via `notify(userIds, payload)` in `backend/src/services/notify.service.js` with Socket.io real-time broadcast and email dispatch.
   - Centralized immutable audit logging via `recordAuditLog({ actorId, action, resource, resourceId, before, after })` in `backend/src/services/audit.service.js`.
   - Multer file upload pipelines with sanitized mime-types and storage adapters.

2. **Frontend Architecture:**
   - Redux Toolkit + RTK Query in `frontend/src/app/store.js` with centralized `baseApi.js`.
   - Dynamic UI element gating via `<Can action="..." subject="..." />` and `usePermission().can(action)` hook.
   - Zero UI Leakage: If a permission check fails, elements return `null` (zero DOM footprint), avoiding disabled buttons or exposed locked views.
   - Elvara Emerald theme tokens across cards, tables, search inputs, badges, and modals.
   - Reusable components: `ScreenSkeleton`, `RefreshButton`, `FileUpload`, `Can`, `PaginationBar`, `SearchInput`.

### 2.2 Existing Project & Timesheet Implementation (M22)
- Existing models: `client.model.js`, `project.model.js`, `timesheet.model.js`.
- Existing backend routes/controllers: `/api/v1/projects` (CRUD for clients and projects, member assignment, timesheet logging, weekly approval, utilization, and profitability).
- Existing frontend pages: `ProjectsPage.jsx`, `MyTimesheetPage.jsx`, `TimesheetApprovalsPage.jsx`, `TimesheetCompliancePage.jsx`, `UtilizationReportPage.jsx`, `ProjectProfitabilityPage.jsx`.

### 2.3 Critical Gaps & Missing Functionality Identified
1. **Team Architecture (Completely Missing):**
   - No `Team` model, routes, controllers, or services exist.
   - No team membership workflow, approval requests, team leader assignment, or team lifecycle (active/archive).
   - Projects currently link directly to departments and individual members, but have no association with cohesive functional teams.
2. **Task & Subtask Architecture (Completely Missing):**
   - No `Task` or `Subtask` models exist. Projects currently track aggregate timesheet hours, but have no granular hierarchical task breakdown, priority, checklists, or assignees.
   - No task completion approval workflows or deadline tracking.
3. **Multi-Level Attachments & Discussions (Completely Missing):**
   - Projects, tasks, subtasks, and comments lack unified attachment versioning, previews, and drag-and-drop file upload.
   - No threaded comments, discussions, or `@mentions` exist for collaborative task/project tracking.
4. **Milestones, Dependencies & Recurring Tasks (Completely Missing):**
   - No `Milestone` model or project progress milestones exist. Project progress cannot be calculated automatically from task completion.
   - No `TaskDependency` logic (preventing circular loops) and no recurring task generation engine exist.
5. **Advanced Visualizations & Widgets (Partially Missing):**
   - No Interactive Kanban Board for tasks, no Gantt Chart timeline, no Project/Task Calendar, and no Executive Project/Team Dashboard widgets.
6. **Project & Task Templates (Completely Missing):**
   - No reusable project charter templates or task checklist templates exist.

---

## 3. RBAC & PBAC Compliance Matrix

Below is the complete, non-negotiable authorization matrix mapped directly to documented permissions and CASL scope policies:

| Feature / Domain | Resource / Subject | Action Identifier | Documented Permission | PBAC Conditions & Scope Evaluation | Frontend UI Visibility (`Can`) | Backend Route Enforcement |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Team Directory** | `Team` | `team.view` | `team.view` (or `project.view`) | `all`: company-wide; `department`: own department teams; `team`/`own`: assigned teams only | Render team cards/tables; hide if unauthorized | `checkPermission('team.view', 'Team')` + scope filter |
| **Team Creation / Edit** | `Team` | `team.manage` | `team.manage` (or `project.manage`) | `all`: Super Admin / HR; `department`: Dept Manager for own dept | Render "Create Team", "Edit Team" buttons; hide otherwise | `checkPermission('team.manage', 'Team')` |
| **Team Leader Assignment** | `Team` | `team.manage` | `team.manage` | Selected leader must have managerial / lead eligibility and belong to team department | Render Leader Select dropdown; hide otherwise | Service-level PBAC check + `checkPermission` |
| **Team Member Add/Remove**| `TeamMember` | `team.manage` | `team.manage` | Approval authority required; membership history preserved; does not unassign existing tasks | Render Add/Remove member controls; hide otherwise | `checkPermission('team.manage', 'Team')` + audit log |
| **Team Archive / Restore**| `Team` | `team.manage` | `team.manage` | Soft archive only; zero hard delete; archived teams hidden from active pickers | Render Archive/Restore modal triggers; hide otherwise | `checkPermission('team.manage', 'Team')` |
| **Project Charter Listing**| `Project` | `project.view` | `project.view` | `all`: all projects; `department`: dept projects; `own`: assigned project member/lead | Render Project tabs, cards, filters; hide otherwise | `checkPermission('project.view', 'Project')` + scope query |
| **Project Creation / Edit** | `Project` | `project.manage` | `project.manage` | Super Admin, HR, or Dept Manager within department scope | Render "Create Project", "Edit Project" buttons | `checkPermission('project.manage', 'Project')` |
| **Project Assignment** | `Project` | `project.manage` | `project.manage` | Assign teams and individual staff; validate active employment status | Render Team & Member assignment modals | `checkPermission('project.manage', 'Project')` |
| **Project Archive/Restore**| `Project` | `project.manage` | `project.manage` | Soft archive only (`isDeleted: false`, `status: 'archived'`); active tasks preserved | Render Archive/Restore actions; hide otherwise | `checkPermission('project.manage', 'Project')` |
| **Task Creation / Edit** | `Task` | `task.manage` | `task.manage` (or `project.manage`) | Project Manager, Team Leader, or authorized staff within project | Render "Add Task", "Edit Task" buttons | `checkPermission('task.manage', 'Task')` + project membership guard |
| **Task Assignment** | `Task` | `task.manage` | `task.manage` | Single or multiple assignees; must belong to assigned project or team | Render Assignee picker; hide otherwise | Service-level membership validation |
| **Task Status / Kanban** | `Task` | `task.status` | `task.status` (or `project.view` with assignee rule) | Assignees can advance status; approval required if task requires review | Enable drag-and-drop / status dropdown | `checkPermission('task.status', 'Task')` + assignee check |
| **Subtask Management** | `Subtask` | `task.manage` | `task.manage` | Same as parent task; independent deadlines validated against parent | Render subtask checklist items & add forms | Backend validation & permission check |
| **Attachments (All Levels)**| `Attachment` | `attachment.upload` / `delete` | `project.view` (upload) / `project.manage` (delete) | Upload: project/task members; Delete: uploader or Project Manager / Admin | Render Upload zone & delete trash icon | `checkPermission` + uploader ownership check |
| **Comments & @Mentions** | `Comment` | `comment.create` / `delete` | `project.view` (create) / `project.manage` (delete) | Edit/Delete: comment author only (within 24h) or Project Manager / Super Admin | Render comment input & edit/delete menu | Service-level author/manager check |
| **Milestones** | `Milestone` | `project.manage` | `project.manage` | Define target completion dates; calculate automatic progress | Render Milestone tabs & creation forms | `checkPermission('project.manage', 'Project')` |
| **Dependencies** | `Dependency` | `task.manage` | `task.manage` | Prevent circular cycles ($A \rightarrow B \rightarrow A$); validate DAG graph | Render dependency link selector in task modal | Graph cycle detection in service layer |
| **Calendar & Gantt** | `Project` / `Task` | `project.view` | `project.view` | Scoped to authorized projects and assigned tasks; no leaking cross-team tasks | Render Calendar & Gantt navigation tabs | Query-level CASL scope filtering |
| **Templates** | `Template` | `template.manage` | `project.manage` (or `template.manage`) | Global templates: Super Admin / HR; Project templates: Project Managers | Render Template library & "Save as Template" | `checkPermission('project.manage', 'Project')` |
| **Dashboard Widgets** | `Dashboard` | `project.view` | `project.view` | Real-time counts, progress bars, workload heatmaps scoped to user ability | Render 6 dashboard widgets with scoped metrics | Scoped aggregation pipeline |
| **Import / Export** | `ProjectData`| `project.manage` (import) / `project.view` (export) | `project.manage` / `project.view` | Export: Excel, PDF, CSV (scoped records only); Import: Super Admin / HR only | Render Export/Import buttons; hide otherwise | Stream response with scoped filters |

---

## 4. Database Schema Extensions Required

1. **`Team` Model (`team.model.js`):**
   - Fields: `name`, `code`, `description`, `departmentId`, `leaderId` (Employee ref), `members` (Array of `{ employeeId, role, joinedAt, status }`), `status` (`'active'`, `'archived'`), `isDeleted`, `auditTrail`.
   - Compound indexes: `{ code: 1, isDeleted: 1 }`, `{ departmentId: 1, isDeleted: 1 }`, `{ leaderId: 1 }`.
2. **`Task` Model (`task.model.js`):**
   - Fields: `title`, `taskCode`, `description`, `projectId`, `teamId`, `parentTaskId` (null for parent tasks), `priority` (`'low'`, `'medium'`, `'high'`, `'urgent'`), `status` (`'todo'`, `'in_progress'`, `'review'`, `'completed'`), `startDate`, `dueDate`, `assignees` (Array of Employee refs), `progressPercentage`, `requiresApproval`, `approvedBy`, `milestoneId`, `isDeleted`.
   - Compound indexes: `{ projectId: 1, status: 1 }`, `{ assignees: 1 }`, `{ dueDate: 1 }`.
3. **`Subtask` Sub-schema / Embedded Checklist:**
   - Embedded in `task.model.js` or separate collection with independent assignees, start/due dates, priority, status, and completion state.
4. **`Attachment` & `Comment` Schemas:**
   - Unified polymorphic or dedicated sub-schemas referencing entity (`entityType: 'Project' | 'Task' | 'Subtask'`, `entityId`).
   - S3/Cloudinary URL, original name, size, mimeType, version history, uploadedBy.
5. **`Milestone` & `TaskDependency` Schemas:**
   - Target dates, completion criteria, dependency pairs (`predecessorTaskId`, `successorTaskId`, `type: 'FS' | 'SS' | 'FF' | 'SF'`).

---

## 5. Implementation Roadmap Milestones (GSD Workflow)

- **Milestone 1:** Database Schemas & RBAC/PBAC Authorization Infrastructure (`Team`, `Task`, `Comment`, `Attachment`).
- **Milestone 2:** Team Management Module (CRUD, Leaders, Members, Approval Workflows, Dashboard).
- **Milestone 3:** Project Management & Auto-Progress Engine (Charters, Team/Member Allocations, Milestone Progress).
- **Milestone 4:** Task & Subtask Management (Hierarchy, Deadlines, Multi-Assignees, Approval Workflow).
- **Milestone 5:** Attachments & Versioning (4-Level Polymorphic Storage, Previews, Downloads).
- **Milestone 6:** Comments, Threaded Discussions & @Mentions with Real-time Alerts.
- **Milestone 7:** Unified Notifications, Activity Auditing & Event Dispatcher.
- **Milestone 8:** Multi-dimensional Search, Filters & Traditional Pagination.
- **Milestone 9:** Modern Project Views (Interactive Kanban, High-Density Table, Calendar & Gantt Timelines).
- **Milestone 10:** Milestones, Task Dependencies (DAG Validation) & Recurring Tasks.
- **Milestone 11:** Project & Task Templates Management.
- **Milestone 12:** Executive Dashboard (Cards/Table View, 6 Key Widgets) & Multi-Format Import/Export.
- **Milestone 13:** UI/UX Craft & Elvara Emerald Polish (Zero UI Leakage Verification).
- **Milestone 14:** Comprehensive Automated Testing & End-to-End Multi-Role Verification.
