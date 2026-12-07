/**
 * @file TasksPage.jsx
 * @description Tasks & checklists: headline stats, one row of filters, and four views of the same
 * list (board, table, calendar, timeline). Controls follow useProjectAccess(): create, import,
 * bulk actions and delete need task.manage; assignees move status on their own tasks.
 * Deep links: ?projectId= pre-filters the list, ?taskId= opens that task.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { motion } from 'motion/react';
import { AlertCircle, Ban, CalendarDays, CheckCircle2, CircleDot, Command, GanttChart, Kanban, ListChecks, Plus, ShieldCheck, Table, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useGetTasksQuery, useDeleteTaskMutation, useUpdateTaskMutation } from '../tasksApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { TaskModal } from '../components/TaskModal.jsx';
import { TaskDetailModal } from '../components/TaskDetailModal.jsx';
import { TaskApprovalModal } from '../components/TaskApprovalModal.jsx';
import { TaskFilterToolbar, EMPTY_TASK_FILTERS } from '../components/TaskFilterToolbar.jsx';
import { TaskTableView } from '../components/TaskTableView.jsx';
import { TaskKanbanView } from '../components/TaskKanbanView.jsx';
import { TaskCalendarView } from '../components/TaskCalendarView.jsx';
import { TaskGanttView } from '../components/TaskGanttView.jsx';
import { GlobalSearchModal } from '../components/GlobalSearchModal.jsx';
import { ProjectImportModal } from '../components/ProjectImportModal.jsx';
import { useProjectAccess, TASK_STATUS } from '../components/projectParts.jsx';
import { isOverdue } from '../components/tasksParts.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { btn, Dialog, CountUp, StaggerList, StaggerItem } from '../../../components/common/kit.jsx';
import { springs } from '../../../lib/motion.js';

const VIEWS = [
  { value: 'board', label: 'Board', icon: Kanban },
  { value: 'table', label: 'Table', icon: Table },
  { value: 'calendar', label: 'Calendar', icon: CalendarDays },
  { value: 'timeline', label: 'Timeline', icon: GanttChart }
];

const startOfWeek = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d;
};

const TONE = {
  slate: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300'
};

function StatTile({ label, value, hint, icon: Icon, tone, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
        active ? 'border-[#00C471] bg-emerald-50/50 dark:bg-[#00C471]/10' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#1A3125] dark:bg-[#111D17] dark:hover:border-[#24402F]'
      }`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${TONE[tone]}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <span className="mt-0.5 block text-xl font-bold text-slate-900 dark:text-white">
          <CountUp value={value} />
        </span>
        {hint && <span className="mt-0.5 block text-[11px] text-slate-400">{hint}</span>}
      </span>
    </button>
  );
}

export const TasksPage = () => {
  const access = useProjectAccess();
  const [searchParams, setSearchParams] = useSearchParams();
  // Opened from a project or team link (the params are cleared after use, so remember it once)
  const [openedFromLink] = useState(() => Boolean(searchParams.get('projectId') || searchParams.get('taskId')));
  const [view, setView] = useState('board');
  const [filters, setFilters] = useState(() => ({ ...EMPTY_TASK_FILTERS, projectId: searchParams.get('projectId') || '' }));

  const [taskModal, setTaskModal] = useState({ open: false, task: null });
  const [detailId, setDetailId] = useState(() => searchParams.get('taskId'));
  const [reviewTask, setReviewTask] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // { tasks, done }
  const [deleting, setDeleting] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Deep links can change while the page is open (global search, notifications)
  const linkProject = searchParams.get('projectId');
  const linkTask = searchParams.get('taskId');
  useEffect(() => {
    if (linkProject) setFilters((f) => (f.projectId === linkProject ? f : { ...f, projectId: linkProject }));
  }, [linkProject]);
  useEffect(() => {
    if (linkTask) setDetailId(linkTask);
  }, [linkTask]);

  const closeDetail = () => {
    setDetailId(null);
    if (linkTask) {
      const next = new URLSearchParams(searchParams);
      next.delete('taskId');
      setSearchParams(next, { replace: true });
    }
  };

  // Status, overdue and review are applied here so the stats always describe the whole list
  const { data: tasksRes, isLoading, isFetching, refetch } = useGetTasksQuery({
    search: filters.search.trim() || undefined,
    priority: filters.priority || undefined,
    projectId: filters.projectId || undefined,
    assigneeId: filters.mine && access.employeeId ? access.employeeId : undefined,
    limit: 100
  });
  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 }, { skip: !access.canViewProjects });
  const [deleteTask] = useDeleteTaskMutation();
  const [updateTask] = useUpdateTaskMutation();

  const allTasks = useMemo(() => tasksRes?.data || [], [tasksRes]);
  const total = tasksRes?.meta?.total ?? allTasks.length;
  const projects = useMemo(() => (projectsRes?.data || []).filter((p) => p.status !== 'archived'), [projectsRes]);

  const stats = useMemo(() => {
    const weekStart = startOfWeek();
    const by = (s) => allTasks.filter((t) => t.status === s).length;
    return {
      open: by('todo') + by('in_progress'),
      review: by('in_review'),
      blocked: by('blocked'),
      overdue: allTasks.filter(isOverdue).length,
      doneWeek: allTasks.filter((t) => t.status === 'completed' && t.completedAt && new Date(t.completedAt) >= weekStart).length
    };
  }, [allTasks]);

  const shown = useMemo(
    () =>
      allTasks.filter(
        (t) =>
          (!filters.status || t.status === filters.status) &&
          (!filters.overdue || isOverdue(t)) &&
          (!filters.review || access.canReview(t))
      ),
    // access.canReview depends only on the signed-in user
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allTasks, filters.status, filters.overdue, filters.review]
  );
  const reviewable = allTasks.some((t) => access.canReview(t));

  const openCreate = () => setTaskModal({ open: true, task: null });
  const pickStatus = (s) => setFilters((f) => ({ ...f, status: f.status === s ? '' : s, overdue: false }));

  const runDelete = async () => {
    const { tasks, done } = confirmDelete;
    setDeleting(true);
    const results = await Promise.allSettled(tasks.map((t) => deleteTask(t._id).unwrap()));
    setDeleting(false);
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) toast.error(failed[0].reason?.data?.message || `${failed.length} of ${tasks.length} tasks could not be deleted`);
    if (failed.length < tasks.length) toast.success(tasks.length === 1 ? `Deleted "${tasks[0].title}"` : `Deleted ${tasks.length - failed.length} tasks`);
    setConfirmDelete(null);
    done?.();
  };

  const bulkStatus = async (tasks, status) => {
    const results = await Promise.allSettled(tasks.map((t) => updateTask({ id: t._id, status }).unwrap()));
    const failed = results.filter((r) => r.status === 'rejected');
    const routed = results.filter((r) => r.status === 'fulfilled' && r.value?.data?.status && r.value.data.status !== status).length;
    if (failed.length) toast.error(`${failed.length} not moved: ${failed[0].reason?.data?.message || 'try again'}`);
    if (failed.length < tasks.length) toast.success(`Moved ${tasks.length - failed.length} to ${TASK_STATUS[status].label}${routed ? ` (${routed} need sign-off and went to review)` : ''}`);
  };

  if (isLoading && !tasksRes) return <ScreenSkeleton variant="table" />;

  const tiles = [
    { key: 'open', label: 'Open', icon: CircleDot, tone: 'slate', hint: 'To do and in progress', active: false, onClick: () => setFilters((f) => ({ ...f, status: '', overdue: false })) },
    { key: 'review', label: 'In review', icon: ShieldCheck, tone: 'violet', active: filters.status === 'in_review', onClick: () => pickStatus('in_review') },
    { key: 'blocked', label: 'Blocked', icon: Ban, tone: 'rose', active: filters.status === 'blocked', onClick: () => pickStatus('blocked') },
    { key: 'overdue', label: 'Overdue', icon: AlertCircle, tone: 'rose', active: filters.overdue, onClick: () => setFilters((f) => ({ ...f, overdue: !f.overdue, status: '' })) },
    { key: 'doneWeek', label: 'Done this week', icon: CheckCircle2, tone: 'emerald', hint: 'Since Monday', active: false, onClick: () => pickStatus('completed') }
  ];

  return (
    <div className="space-y-5">
      {openedFromLink && <BackButton fallback="/projects" />}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <ListChecks className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Plan, move and review work across your projects.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          {access.canImportTasks && (
            <button type="button" className={btn.quiet} onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import
            </button>
          )}
          {access.canManageTasks && (
            <button type="button" className={btn.primary} onClick={openCreate}>
              <Plus className="h-4 w-4" /> New task
            </button>
          )}
        </div>
      </header>

      <StaggerList as="div" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map(({ key, ...tile }) => (
          <StaggerItem as="div" key={key}>
            <StatTile value={stats[key]} {...tile} />
          </StaggerItem>
        ))}
      </StaggerList>

      {/* Row 1: view switcher + global search. Row 2: filters get the full width so they don't wrap awkwardly */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="View" className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#1A3125] dark:bg-[#0A110D]">
            {VIEWS.map((v) => {
              const on = view === v.value;
              const Icon = v.icon;
              return (
                <button
                  key={v.value}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setView(v.value)}
                  className={`relative inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${on ? 'text-white' : 'text-slate-600 hover:text-[#049856] dark:text-slate-300 dark:hover:text-emerald-300'}`}
                >
                  {on && <motion.span layoutId="tasks-view-pill" transition={springs.snappy} className="absolute inset-0 rounded-md bg-[#00C471] shadow-sm" />}
                  <Icon className="relative h-3.5 w-3.5" aria-hidden="true" />
                  <span className="relative">{v.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search everything"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-200 dark:hover:bg-[#13221B] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40"
          >
            <Command className="h-3.5 w-3.5 text-[#00C471]" aria-hidden="true" /> Search all
          </button>
        </div>
        <TaskFilterToolbar
          filters={filters}
          onChange={setFilters}
          projects={projects}
          showMine={Boolean(access.employeeId)}
          showReview={reviewable || filters.review}
        />
      </div>

      {total > allTasks.length && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Showing the first {allTasks.length} of {total} tasks. Pick a project or search to narrow the list.
        </p>
      )}

      {view === 'board' && <TaskKanbanView tasks={shown} onSelectTask={setDetailId} onCreateTask={access.canManageTasks ? openCreate : undefined} />}
      {view === 'table' && (
        <TaskTableView
          tasks={shown}
          onSelectTask={setDetailId}
          onEditTask={(task) => setTaskModal({ open: true, task })}
          onDeleteTask={(task) => setConfirmDelete({ tasks: [task] })}
          onApproveTask={setReviewTask}
          onBulkStatus={access.canManageTasks ? bulkStatus : undefined}
          onBulkDelete={access.canManageTasks ? (tasks, done) => setConfirmDelete({ tasks, done }) : undefined}
        />
      )}
      {view === 'calendar' && <TaskCalendarView tasks={shown} onSelectTask={setDetailId} />}
      {view === 'timeline' && <TaskGanttView tasks={shown} onSelectTask={setDetailId} />}

      <TaskModal isOpen={taskModal.open} onClose={() => setTaskModal({ open: false, task: null })} task={taskModal.task} initialProjectId={filters.projectId} />
      <TaskDetailModal isOpen={Boolean(detailId)} onClose={closeDetail} taskId={detailId} onEdit={(task) => setTaskModal({ open: true, task })} />
      <TaskApprovalModal isOpen={Boolean(reviewTask)} onClose={() => setReviewTask(null)} task={reviewTask} onOpenDetails={setDetailId} />
      <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
      {access.canImportTasks && <ProjectImportModal isOpen={importOpen} onClose={() => setImportOpen(false)} />}

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        busy={deleting}
        icon={Trash2}
        title={confirmDelete?.tasks.length === 1 ? 'Delete this task?' : `Delete ${confirmDelete?.tasks.length} tasks?`}
        subtitle="They disappear from the project for everyone. This cannot be undone here."
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirmDelete(null)} disabled={deleting}>
              Keep
            </button>
            <button type="button" className={btn.danger} onClick={runDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : confirmDelete?.tasks.length === 1 ? 'Delete task' : `Delete ${confirmDelete?.tasks.length} tasks`}
            </button>
          </>
        }
      >
        <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
          {(confirmDelete?.tasks || []).slice(0, 8).map((t) => (
            <li key={t._id} className="truncate">
              <span className="font-mono text-xs text-slate-400">{t.taskCode}</span> {t.title}
            </li>
          ))}
          {(confirmDelete?.tasks.length || 0) > 8 && <li className="text-xs text-slate-400">and {confirmDelete.tasks.length - 8} more</li>}
        </ul>
      </Dialog>
    </div>
  );
};

export default TasksPage;
