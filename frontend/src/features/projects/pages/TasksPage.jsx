/**
 * @file TasksPage.jsx
 * @description Master Task & Checklist management console with subtask meters, filters, and approval workflows.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-04)
 */

import React, { useState } from 'react';
import {
  CheckSquare,
  Plus,
  Search,
  Filter,
  Users,
  Calendar,
  Clock,
  AlertCircle,
  FolderKanban,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  Eye,
  Edit,
  Trash2,
  CheckCheck
} from 'lucide-react';
import {
  useGetTasksQuery,
  useDeleteTaskMutation
} from '../tasksApi.js';
import { useGetProjectsQuery } from '../projectsApi.js';
import { TaskModal } from '../components/TaskModal.jsx';
import { TaskDetailModal } from '../components/TaskDetailModal.jsx';
import { TaskApprovalModal } from '../components/TaskApprovalModal.jsx';
import { TaskFilterToolbar } from '../components/TaskFilterToolbar.jsx';
import { GlobalSearchModal } from '../components/GlobalSearchModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { toast } from 'sonner';

export const TasksPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'my' | 'review'
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', overdue: false });
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [projectFilter, setProjectFilter] = useState('');

  // Modals state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  // Queries
  const { data: tasksRes, isLoading: isTasksLoading, isFetching: isTasksFetching, refetch } = useGetTasksQuery({
    search: filters.search.trim() || undefined,
    status: activeTab === 'review' ? 'in_review' : (filters.status || undefined),
    priority: filters.priority || undefined,
    overdue: filters.overdue || undefined,
    projectId: projectFilter || undefined,
    limit: 100
  });

  const { data: projectsRes } = useGetProjectsQuery({ limit: 100 });
  const [deleteTask] = useDeleteTaskMutation();

  const allTasks = tasksRes?.data || [];
  const projects = (projectsRes?.data || []).filter((p) => p.status !== 'archived');

  const currentEmpId = user?.employeeId?._id || user?.employeeId;

  // Filter based on active tab
  const displayedTasks = allTasks.filter((t) => {
    if (activeTab === 'review') return t.status === 'in_review';
    if (activeTab === 'my') {
      const isAssigned = (t.assigneeIds || []).some(
        (a) => String(a?._id || a) === String(currentEmpId)
      );
      const isSubtaskAssigned = (t.subtasks || []).some(
        (s) => String(s?.assigneeId?._id || s?.assigneeId) === String(currentEmpId)
      );
      return isAssigned || isSubtaskAssigned || String(t.reporterId?._id || t.reporterId) === String(user?._id);
    }
    return true;
  });

  const inReviewCount = allTasks.filter((t) => t.status === 'in_review').length;
  const inProgressCount = allTasks.filter((t) => t.status === 'in_progress').length;
  const completedCount = allTasks.filter((t) => t.status === 'completed').length;

  const handleDeleteTask = async (taskItem) => {
    if (!window.confirm(`Are you sure you want to delete task "${taskItem.title}" (${taskItem.taskCode})?`)) return;
    try {
      await deleteTask(taskItem._id).unwrap();
      toast.success(`Task "${taskItem.title}" deleted successfully`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete task');
    }
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'urgent':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">Urgent</span>;
      case 'high':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">High</span>;
      case 'low':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">Low</span>;
      default:
        return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">Medium</span>;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Completed</span>;
      case 'in_progress':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">In Progress</span>;
      case 'in_review':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">In Review</span>;
      case 'blocked':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">Blocked</span>;
      case 'cancelled':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border border-zinc-500/20">Cancelled</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">To Do</span>;
    }
  };

  if (isTasksLoading && !tasksRes) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <ScreenSkeleton variant="table" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <CheckSquare className="h-7 w-7 text-primary" />
            Tasks & Checklists
          </h1>
          <p className="text-sm text-muted-foreground">
            Actionable work items, multi-assignees, deadline validations, and completion review workflows.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isTasksFetching} />
          <Can I="task.manage">
            <button
              onClick={() => {
                setSelectedTask(null);
                setIsTaskModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition"
            >
              <Plus className="h-4 w-4" />
              New Task
            </button>
          </Can>
        </div>
      </div>

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CheckSquare className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Total Tasks</p>
            <p className="text-xl font-bold text-foreground">{allTasks.length}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600">
            <Clock className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">In Progress</p>
            <p className="text-xl font-bold text-foreground">{inProgressCount}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Pending Review</p>
            <p className="text-xl font-bold text-foreground">{inReviewCount}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Completed</p>
            <p className="text-xl font-bold text-foreground">{completedCount}</p>
          </div>
        </div>
      </div>

      {/* Task Multi-Criteria Filter Toolbar */}
      <TaskFilterToolbar
        filters={filters}
        onChange={setFilters}
        onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
      />

      {/* Main Container */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        {/* Navigation Tabs & Filters */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-border p-4 gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'all'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              All Tasks ({allTasks.length})
            </button>
            <button
              onClick={() => setActiveTab('my')}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'my'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              My Assigned
            </button>
            <button
              onClick={() => setActiveTab('review')}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'review'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Pending Sign-off ({inReviewCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search tasks, codes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-48 sm:w-56 pl-9 pr-3 py-1.5 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              />
            </div>

            {/* Project filter */}
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.code}
                </option>
              ))}
            </select>

            {/* Priority filter */}
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              <option value="">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Status filter */}
            {activeTab !== 'review' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              >
                <option value="">All Statuses</option>
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="completed">Completed</option>
                <option value="blocked">Blocked</option>
                <option value="cancelled">Cancelled</option>
              </select>
            )}
          </div>
        </div>

        {/* Tasks Table */}
        <div className="overflow-x-auto">
          {displayedTasks.length === 0 ? (
            <div className="p-12 text-center">
              <CheckSquare className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
              <h3 className="text-sm font-medium text-foreground">No tasks found</h3>
              <p className="text-xs text-muted-foreground mt-1">
                {activeTab === 'review'
                  ? 'No tasks are currently waiting for manager sign-off.'
                  : 'Get started by creating a new task.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-5 py-3">Task & Code</th>
                  <th className="px-5 py-3">Project</th>
                  <th className="px-5 py-3">Priority</th>
                  <th className="px-5 py-3">Checklist Progress</th>
                  <th className="px-5 py-3">Assignees</th>
                  <th className="px-5 py-3">Due Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayedTasks.map((t) => {
                  const completedSubtasksCount = (t.subtasks || []).filter((s) => s.isCompleted).length;
                  const totalSubtasksCount = (t.subtasks || []).length;
                  const isOverdue = t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed';

                  return (
                    <tr
                      key={t._id}
                      onClick={() => {
                        setSelectedTaskId(t._id);
                        setIsDetailModalOpen(true);
                      }}
                      className="hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      {/* Title & Code */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-foreground max-w-xs truncate">{t.title}</div>
                        <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">{t.taskCode}</div>
                      </td>

                      {/* Project */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-foreground">{t.projectId?.name || 'Unassigned'}</div>
                        <div className="text-xs text-muted-foreground font-mono">{t.projectId?.code}</div>
                      </td>

                      {/* Priority */}
                      <td className="px-5 py-4">
                        {getPriorityBadge(t.priority)}
                      </td>

                      {/* Subtask Checklist Progress */}
                      <td className="px-5 py-4 min-w-[130px]">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">{t.progress || 0}%</span>
                            <span className="text-[10px] text-muted-foreground">
                              {totalSubtasksCount > 0 ? `${completedSubtasksCount}/${totalSubtasksCount}` : 'No checklist'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(0, t.progress || 0))}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Assignees */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1">
                          {t.assigneeIds && t.assigneeIds.length > 0 ? (
                            <div className="flex -space-x-1.5 overflow-hidden">
                              {t.assigneeIds.slice(0, 3).map((a) => (
                                <div
                                  key={a._id}
                                  title={a.name}
                                  className="h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-card flex items-center justify-center text-[10px] font-semibold"
                                >
                                  {a.name?.charAt(0)}
                                </div>
                              ))}
                              {t.assigneeIds.length > 3 && (
                                <div className="h-6 w-6 rounded-full bg-muted text-muted-foreground border border-card flex items-center justify-center text-[10px] font-semibold">
                                  +{t.assigneeIds.length - 3}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Unassigned</span>
                          )}
                        </div>
                      </td>

                      {/* Due Date */}
                      <td className="px-5 py-4">
                        {t.dueDate ? (
                          <div className={`text-xs ${isOverdue ? 'text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1' : 'text-foreground'}`}>
                            {isOverdue && <AlertCircle className="h-3.5 w-3.5" />}
                            {new Date(t.dueDate).toLocaleDateString()}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        {getStatusBadge(t.status)}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {/* Inspect Detail */}
                          <button
                            title="Inspect Task Details"
                            onClick={() => {
                              setSelectedTaskId(t._id);
                              setIsDetailModalOpen(true);
                            }}
                            className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg transition"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {/* Decide Review */}
                          {t.status === 'in_review' && (
                            <Can I="task.manage">
                              <button
                                title="Review & Sign-off"
                                onClick={() => {
                                  setSelectedTask(t);
                                  setIsApprovalModalOpen(true);
                                }}
                                className="p-1.5 text-amber-500 hover:bg-amber-500/10 rounded-lg transition"
                              >
                                <ShieldCheck className="h-4 w-4" />
                              </button>
                            </Can>
                          )}

                          {/* Edit */}
                          <Can I="task.manage">
                            <button
                              title="Edit Task"
                              onClick={() => {
                                setSelectedTask(t);
                                setIsTaskModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg transition"
                            >
                              <Edit className="h-4 w-4" />
                            </button>

                            {/* Delete */}
                            <button
                              title="Delete Task"
                              onClick={() => handleDeleteTask(t)}
                              className="p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive rounded-lg transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </Can>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modals */}
      <TaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        task={selectedTask}
      />
      <TaskDetailModal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        taskId={selectedTaskId}
        onEdit={(taskItem) => {
          setSelectedTask(taskItem);
          setIsTaskModalOpen(true);
        }}
      />
      <TaskApprovalModal
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        task={selectedTask}
      />
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
      />
    </div>
  );
};
