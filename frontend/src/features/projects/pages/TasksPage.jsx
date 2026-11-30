/**
 * @file TasksPage.jsx
 * @description Master Task & Checklist management console with interactive multi-dimensional views:
 * Table, Kanban Board, Calendar, and Gantt Chart.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-09)
 */

import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BackButton } from '../../../components/common/BackButton.jsx';
import {
  CheckSquare,
  Plus,
  Clock,
  CheckCircle2,
  ShieldCheck,
  Table,
  Kanban,
  Calendar,
  GanttChart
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
import { TaskTableView } from '../components/TaskTableView.jsx';
import { TaskKanbanView } from '../components/TaskKanbanView.jsx';
import { TaskCalendarView } from '../components/TaskCalendarView.jsx';
import { TaskGanttView } from '../components/TaskGanttView.jsx';
import { GlobalSearchModal } from '../components/GlobalSearchModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { toast } from 'sonner';

export const TasksPage = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'my' | 'review'
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'kanban' | 'calendar' | 'gantt'
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', overdue: false });
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [searchParams] = useSearchParams();
  // Opened from a squad's project card: /projects/tasks?projectId=...
  const [projectFilter, setProjectFilter] = useState(searchParams.get('projectId') || '');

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

  const handleOpenDetail = (taskId) => {
    setSelectedTaskId(taskId);
    setIsDetailModalOpen(true);
  };

  const handleOpenEdit = (taskItem) => {
    setSelectedTask(taskItem);
    setIsTaskModalOpen(true);
  };

  const handleOpenApproval = (taskItem) => {
    setSelectedTask(taskItem);
    setIsApprovalModalOpen(true);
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
      <BackButton fallback="/teams/my" />
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <CheckSquare className="h-7 w-7 text-primary" />
            Tasks & Checklists
          </h1>
          <p className="text-sm text-muted-foreground">
            Multi-dimensional interactive work tracking across Table, Kanban, Calendar, and Gantt views.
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

      {/* View Switcher & Category Tabs Row */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 p-2 rounded-xl border border-border bg-card shadow-2xs">
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition ${
              activeTab === 'all'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            All Tasks ({allTasks.length})
          </button>
          <button
            onClick={() => setActiveTab('my')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition ${
              activeTab === 'my'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            My Assigned
          </button>
          <button
            onClick={() => setActiveTab('review')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg transition ${
              activeTab === 'review'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Pending Sign-off ({inReviewCount})
          </button>
        </div>

        {/* View Mode Segmented Controls */}
        <div className="flex items-center self-start md:self-auto gap-2">
          {projects.length > 0 && (
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.code} - {p.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center rounded-lg border border-border bg-muted/30 p-1 gap-1">
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition ${
                viewMode === 'table'
                  ? 'bg-background text-foreground shadow-2xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Table className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition ${
                viewMode === 'kanban'
                  ? 'bg-background text-foreground shadow-2xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
            <button
              onClick={() => setViewMode('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition ${
                viewMode === 'calendar'
                  ? 'bg-background text-foreground shadow-2xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Calendar</span>
            </button>
            <button
              onClick={() => setViewMode('gantt')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition ${
                viewMode === 'gantt'
                  ? 'bg-background text-foreground shadow-2xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <GanttChart className="h-3.5 w-3.5" />
              <span>Gantt</span>
            </button>
          </div>
        </div>
      </div>

      {/* Render Active View */}
      {viewMode === 'table' && (
        <TaskTableView
          tasks={displayedTasks}
          onSelectTask={handleOpenDetail}
          onEditTask={handleOpenEdit}
          onDeleteTask={handleDeleteTask}
          onApproveTask={handleOpenApproval}
        />
      )}

      {viewMode === 'kanban' && (
        <TaskKanbanView
          tasks={displayedTasks}
          onSelectTask={handleOpenDetail}
          onCreateTask={() => {
            setSelectedTask(null);
            setIsTaskModalOpen(true);
          }}
        />
      )}

      {viewMode === 'calendar' && (
        <TaskCalendarView
          tasks={displayedTasks}
          onSelectTask={handleOpenDetail}
        />
      )}

      {viewMode === 'gantt' && (
        <TaskGanttView
          tasks={displayedTasks}
          onSelectTask={handleOpenDetail}
        />
      )}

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

export default TasksPage;
