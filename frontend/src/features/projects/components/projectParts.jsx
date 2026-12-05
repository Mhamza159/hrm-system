/**
 * @file projectParts.jsx
 * @description Shared pieces for the Projects & Timesheets pages: one place that answers
 * "may this person do X" (mirroring the backend rules), and the status vocabulary every page uses.
 */

import { useSelector } from 'react-redux';
import { usePermission } from '../../../hooks/usePermission.js';

const idOf = (v) => (v && typeof v === 'object' ? v._id || v.id : v);
const same = (a, b) => a != null && b != null && String(idOf(a)) === String(idOf(b));

/**
 * What the signed-in user may do in this module. The backend enforces every one of these;
 * the UI only uses them to hide controls that would end in a 403.
 */
export function useProjectAccess() {
  const { can, canScope, isSuperAdmin } = usePermission();
  const user = useSelector((s) => s.auth?.user);
  const userId = user?._id || user?.id;
  const employeeId = idOf(user?.employeeId);

  const canManageProjects = can('project.manage');
  const canManageTasks = can('task.manage');
  const canManageTeams = can('team.manage');
  const isMe = (personOrId) => same(personOrId, userId) || same(personOrId, employeeId);
  const manageFor = { Project: canManageProjects, Task: canManageTasks, Subtask: canManageTasks, Team: canManageTeams };

  return {
    isSuperAdmin,
    userId,
    employeeId,
    isMe,
    canViewProjects: can('project.view'),
    canManageProjects,
    canManageTasks,
    canManageTeams,
    canLogTime: can('timesheet.log'),
    canApproveTime: can('timesheet.approve'),
    canSeeCompliance: can('timesheet.compliance'),
    canSeeUtilization: can('report.utilization'),
    canSeeProfitability: can('report.profitability'),
    canComment: can('comment.create'),
    canUpload: can('attachment.upload'),
    canImportTasks: canManageTasks,
    canImportProjects: canManageProjects,
    /** Company-wide grant; false means the backend limits them to their own department */
    projectsCompanyWide: isSuperAdmin || canScope('project.manage', 'all'),
    teamsCompanyWide: isSuperAdmin || canScope('team.manage', 'all'),
    utilizationAcrossDepartments: isSuperAdmin || canScope('report.utilization', 'department'),

    isAssignee: (task) => (task?.assigneeIds || []).some(isMe),
    /** Approve / reject work in review: never your own, and only as reviewer or task manager */
    canReview(task) {
      if (!task || task.status !== 'in_review') return false;
      if ((task.assigneeIds || []).some(isMe)) return false;
      return isSuperAdmin || isMe(task.reviewerId) || canManageTasks;
    },
    /** Edit every field of a task; an assignee without task.manage may only move its status */
    canEditTask: () => canManageTasks,
    canMoveTaskStatus: (task) => canManageTasks || (task?.assigneeIds || []).some(isMe),
    /** Comments and files: the author, or whoever manages the record they belong to */
    canDeleteComment: (comment, entityType) => isSuperAdmin || isMe(comment?.authorId) || !!manageFor[entityType || comment?.entityType],
    canDeleteAttachment: (file, entityType) => isSuperAdmin || isMe(file?.uploadedBy) || !!manageFor[entityType || file?.entityType]
  };
}

/** Every task status the backend knows, in workflow order */
export const TASK_STATUS = {
  todo: { label: 'To do', tone: 'slate' },
  in_progress: { label: 'In progress', tone: 'blue' },
  in_review: { label: 'In review', tone: 'violet' },
  blocked: { label: 'Blocked', tone: 'rose' },
  completed: { label: 'Done', tone: 'emerald' },
  cancelled: { label: 'Cancelled', tone: 'zinc' }
};

export const TASK_PRIORITY = {
  low: { label: 'Low', tone: 'slate' },
  medium: { label: 'Medium', tone: 'blue' },
  high: { label: 'High', tone: 'amber' },
  urgent: { label: 'Urgent', tone: 'rose' }
};

export const PROJECT_STATUS = {
  draft: { label: 'Draft', tone: 'slate' },
  planning: { label: 'Planning', tone: 'slate' },
  active: { label: 'Active', tone: 'emerald' },
  in_progress: { label: 'In progress', tone: 'blue' },
  on_hold: { label: 'On hold', tone: 'amber' },
  completed: { label: 'Completed', tone: 'blue' },
  cancelled: { label: 'Cancelled', tone: 'zinc' },
  archived: { label: 'Archived', tone: 'zinc' }
};

export const TONE_CLS = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300',
  zinc: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-400',
  blue: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
};

/** Modal tab bar and tab: the active tab is a filled green pill, so the selection reads at a glance */
export const tabBarCls = 'flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] rounded-xl bg-slate-100 p-1 dark:bg-[#0A110D]';
export const tabCls = (on) =>
  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${
    on ? 'bg-[#00C471] text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-[#049856] dark:text-slate-300 dark:hover:bg-[#111D17] dark:hover:text-emerald-300'
  }`;

/** Tinted toolbar buttons: each action keeps its own colour so the row is scannable */
const TINT_BASE = 'h-9 px-3 shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40';
export const tintBtn = {
  emerald: `${TINT_BASE} border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20`,
  sky: `${TINT_BASE} border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20`,
  violet: `${TINT_BASE} border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300 dark:hover:bg-violet-500/20`,
  amber: `${TINT_BASE} border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20`,
  slate: `${TINT_BASE} border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200 dark:hover:bg-[#13221B]`,
  rose: `${TINT_BASE} border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20`
};

/** A status chip with text, never colour alone */
export function Chip({ meta, children, className = '' }) {
  const m = meta || { label: children, tone: 'slate' };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONE_CLS[m.tone] || TONE_CLS.slate} ${className}`}>
      {children ?? m.label}
    </span>
  );
}

/** Rates the backend sends as null (no data yet) render as a dash, never as 0% or 100% */
export const pct = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Math.round(Number(v))}%`);
export const hrs = (v) => (v == null ? '—' : `${Number(v).toFixed(Number(v) % 1 ? 1 : 0)}h`);

/** Chart series colours (validated palette), in fixed order */
export const SERIES = {
  light: ['#00a888', '#257de0', '#e76624'],
  dark: ['#00b894', '#338ced', '#f47230']
};
