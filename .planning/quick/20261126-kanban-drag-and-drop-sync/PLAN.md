# Quick Task Plan: Kanban Board Drag & Drop Implementation + Task Status Change Dashboard Synchronization

## 1. Objective
Fix and harden Kanban drag-and-drop task movements across status columns (`todo`, `in_progress`, `in_review`, `completed`), enforce PBAC permissions (managers + assignees), persist to database, trigger status change notifications, log audit records, and synchronize all relevant dashboards in real-time.

## 2. Root Cause Analysis
1. **DnD Drop Target Flicker & Cancellation**: `handleDragLeave` on column elements reset `activeDropCol` whenever the mouse hovered over any child card or header.
2. **Click vs Drag Collision**: Cards had `onClick={() => onSelectTask(t._id)}` directly on the draggable container, intercepting drag gestures.
3. **Rigid Frontend Permission Gate**: `canManage` blocked assignees from moving their own assigned tasks between `To Do` and `In Progress`.
4. **Backend Cache Invalidation**: `broadcastCacheInvalidation({ entity: 'Task' })` passed an object instead of string tags, preventing RTK Query from invalidating `ProjectsDashboard` and `Dashboard` queries.

## 3. Implementation Steps
- **Backend Notification & Status Dispatch**:
  - Add `notifyTaskStatusChanged` in `projectNotification.service.js`.
  - In `task.service.js`:
    - Enforce PBAC scoping in `updateTask` for `own`, `team`, `department`, and `all`.
    - Allow assignees with `scope: 'own'` to update their task status while protecting metadata.
    - Dispatch `notifyTaskStatusChanged` when status changes.
    - Record audit log with action `STATUS_CHANGE`.
    - Broadcast cache invalidation with `['Tasks', 'Projects', 'ProjectsDashboard', 'Dashboard']`.
- **Frontend RTK Query Tags**:
  - In `tasksApi.js`, add `ProjectsDashboard` and `Dashboard` to `invalidatesTags` for `updateTask`.
- **Frontend Kanban Overhaul (`TaskKanbanView.jsx`)**:
  - Implement robust HTML5 drag and drop with drag enter counter to prevent flicker.
  - Per-card move authorization check (`canManage || isAssignee || isReporter`).
  - Optimistic card movement with loading spinner during server mutation.
  - Separate click-to-open from drag gesture.
  - Visual drop target indicators with Elvara Emerald tokens (`#00C471`).
- **End-to-End Verification**:
  - Run backend tests.
  - Run `npm --prefix frontend run build`.
  - Perform live Playwright test dragging cards between columns and verifying database persistence and status counts.
