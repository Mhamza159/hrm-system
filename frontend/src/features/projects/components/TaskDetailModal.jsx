/**
 * @file TaskDetailModal.jsx
 * @description Enterprise Task Details & Management Modal with 7-tab architecture, 
 * rich squad member cards, interactive checklists, dependency visualization, 
 * timesheet logs, and PBAC-guarded actions.
 * 
 * SPECIFICATION & SECURITY:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-19)
 * - Design: Elvara Emerald Design Tokens (#00C471, rounded-3xl, max-w-5xl, internal scroll)
 * - Record-Level Authorization: PBAC enforcement, Zero UI Leakage for sensitive actions.
 */

import React, { useState, useMemo } from 'react';
import {
  X,
  CheckSquare,
  Clock,
  Calendar,
  Users,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  FolderKanban,
  Edit,
  Send,
  Loader2,
  CheckCheck,
  Flag,
  Plus,
  Trash2,
  FileText,
  MessageSquare,
  History,
  Paperclip,
  Timer,
  ChevronRight,
  Layers,
  Briefcase,
  AlertCircle,
  Building2,
  UserCheck
} from 'lucide-react';
import {
  useGetTaskByIdQuery,
  useToggleSubtaskMutation,
  useManageSubtasksMutation,
  useSubmitTaskForReviewMutation,
  useUpdateTaskMutation
} from '../tasksApi.js';
import { useLogTimeEntryMutation } from '../projectsApi.js';
import { TaskApprovalModal } from './TaskApprovalModal.jsx';
import AttachmentList from './AttachmentList.jsx';
import CommentThread from './CommentThread.jsx';
import ActivityTimeline from './ActivityTimeline.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { toast } from 'sonner';

const TABS = [
  { id: 'overview', label: 'Overview', icon: FileText },
  { id: 'subtasks', label: 'Subtasks & Checklist', icon: CheckCheck },
  { id: 'dependencies', label: 'Dependencies & Milestones', icon: Layers },
  { id: 'timesheets', label: 'Timesheet & Logs', icon: Timer },
  { id: 'attachments', label: 'Attachments', icon: Paperclip },
  { id: 'discussions', label: 'Discussions', icon: MessageSquare },
  { id: 'activities', label: 'Audit Trail', icon: History }
];

export const TaskDetailModal = ({ isOpen, onClose, taskId, onEdit }) => {
  const { data: taskRes, isLoading: isTaskLoading, refetch } = useGetTaskByIdQuery(taskId, {
    skip: !isOpen || !taskId
  });

  const [toggleSubtask, { isLoading: isToggling }] = useToggleSubtaskMutation();
  const [manageSubtasks, { isLoading: isManagingSubtasks }] = useManageSubtasksMutation();
  const [submitForReview, { isLoading: isSubmitting }] = useSubmitTaskForReviewMutation();
  const [updateTask, { isLoading: isUpdatingStatus }] = useUpdateTaskMutation();
  const [logTimeEntry, { isLoading: isLoggingTime }] = useLogTimeEntryMutation();

  const [activeTab, setActiveTab] = useState('overview');
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);

  // Quick Time Log Form State
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [logHours, setLogHours] = useState('1');
  const [logDescription, setLogDescription] = useState('');
  const [isBillable, setIsBillable] = useState(true);
  const [showLogForm, setShowLogForm] = useState(false);

  useModalDismiss(isOpen && !isApprovalModalOpen, onClose);

  const task = taskRes?.data;

  // Planned Duration & Overdue Calculation
  const scheduleMetrics = useMemo(() => {
    if (!task) return { plannedDays: 0, isOverdue: false, overdueDays: 0 };
    let plannedDays = 0;
    if (task.startDate && task.dueDate) {
      const diffTime = Math.abs(new Date(task.dueDate) - new Date(task.startDate));
      plannedDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
    }
    const isOverdue =
      task.dueDate &&
      new Date(task.dueDate) < new Date() &&
      task.status !== 'completed' &&
      task.status !== 'cancelled';
    const overdueDays = isOverdue
      ? Math.ceil((new Date() - new Date(task.dueDate)) / (1000 * 60 * 60 * 24))
      : 0;
    return { plannedDays, isOverdue, overdueDays };
  }, [task]);

  if (!isOpen || !taskId) return null;

  // Subtask Check-off
  const handleToggleSubtask = async (subtaskId, currentStatus) => {
    try {
      await toggleSubtask({
        id: task._id,
        subtaskId,
        isCompleted: !currentStatus
      }).unwrap();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update subtask');
    }
  };

  // Inline Subtask Creation
  const handleAddSubtask = async (e) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;

    try {
      setIsAddingSubtask(true);
      const existing = (task.subtasks || []).map((s) => ({
        title: s.title,
        isCompleted: s.isCompleted,
        dueDate: s.dueDate || null,
        assigneeId: s.assigneeId?._id || s.assigneeId || null
      }));

      const updated = [
        ...existing,
        {
          title: newSubtaskTitle.trim(),
          isCompleted: false
        }
      ];

      await manageSubtasks({
        id: task._id,
        subtasks: updated
      }).unwrap();

      setNewSubtaskTitle('');
      toast.success('Subtask added successfully');
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to add subtask');
    } finally {
      setIsAddingSubtask(false);
    }
  };

  // Delete Subtask
  const handleDeleteSubtask = async (subtaskIndex) => {
    try {
      const existing = (task.subtasks || []).map((s) => ({
        title: s.title,
        isCompleted: s.isCompleted,
        dueDate: s.dueDate || null,
        assigneeId: s.assigneeId?._id || s.assigneeId || null
      }));

      const updated = existing.filter((_, idx) => idx !== subtaskIndex);

      await manageSubtasks({
        id: task._id,
        subtasks: updated
      }).unwrap();

      toast.success('Subtask removed');
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to remove subtask');
    }
  };

  // Status Change via Header Dropdown
  const handleStatusChange = async (newStatus) => {
    if (newStatus === task.status) return;
    try {
      await updateTask({
        id: task._id,
        status: newStatus
      }).unwrap();
      toast.success(`Task status updated to ${newStatus.replace('_', ' ')}`);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update task status');
    }
  };

  // Submit Task For Review
  const handleSubmitForReview = async () => {
    try {
      await submitForReview({ id: task._id }).unwrap();
      toast.success('Task submitted for manager review');
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to submit task for review');
    }
  };

  // Quick Time Logging
  const handleLogTime = async (e) => {
    e.preventDefault();
    const hoursNum = parseFloat(logHours);
    if (!hoursNum || hoursNum <= 0) {
      toast.error('Please enter valid hours');
      return;
    }
    if (!logDescription.trim()) {
      toast.error('Please provide a work description');
      return;
    }

    try {
      await logTimeEntry({
        projectId: task.projectId?._id,
        taskId: task._id,
        date: logDate,
        hours: hoursNum,
        taskDescription: logDescription.trim(),
        isBillable
      }).unwrap();

      toast.success(`Logged ${hoursNum} hrs on task`);
      setLogDescription('');
      setShowLogForm(false);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to log timesheet');
    }
  };

  // Priority Styles
  const getPriorityStyle = (priority) => {
    switch (priority) {
      case 'urgent':
        return 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20';
      case 'high':
        return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20';
      case 'medium':
        return 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20';
      default:
        return 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';
    }
  };

  const completedSubtasksCount = task?.subtasks?.filter((s) => s.isCompleted).length || 0;
  const totalSubtasksCount = task?.subtasks?.length || 0;
  const totalLoggedHours = task?.timesheets?.totalHours || 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 sm:p-5 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-5xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col text-slate-900 dark:text-slate-100">
        
        {/* Pinned Header */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 py-4 bg-slate-50/70 dark:bg-slate-900/70 backdrop-blur-md">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-0">
              {/* Badges strip */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                  {task?.taskCode || 'TASK'}
                </span>

                {task?.projectId && (
                  <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    <FolderKanban className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="font-medium truncate max-w-[180px]">{task.projectId.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">({task.projectId.code})</span>
                  </div>
                )}

                {task?.milestoneId && (
                  <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400">
                    <Flag className="h-3 w-3" />
                    <span className="font-medium truncate max-w-[140px]">{task.milestoneId.name}</span>
                    <span className="font-mono text-[10px]">({task.milestoneId.progress || 0}%)</span>
                  </div>
                )}

                {task?.priority && (
                  <span className={`px-2.5 py-0.5 rounded-full border capitalize font-medium ${getPriorityStyle(task.priority)}`}>
                    {task.priority} Priority
                  </span>
                )}

                {/* Status Dropdown */}
                {task && (
                  <Can I="task.manage" fallback={
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 capitalize text-xs">
                      {task.status?.replace('_', ' ')}
                    </span>
                  }>
                    <select
                      value={task.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      disabled={isUpdatingStatus}
                      className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="in_review">In Review</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </Can>
                )}
              </div>

              {/* Task Title */}
              <h2 className="text-xl font-bold text-slate-900 dark:text-white truncate">
                {task?.title || 'Loading task specifications...'}
              </h2>
            </div>

            <button
              onClick={onClose}
              className="rounded-full p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition"
              aria-label="Close dialog"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Alert Banners */}
          {task?.status === 'in_review' && (
            <div className="mt-3 flex items-center justify-between p-3 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-900 dark:text-purple-200 text-xs">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-purple-600 dark:text-purple-400 shrink-0" />
                <div>
                  <span className="font-semibold block">Under Quality & Management Review</span>
                  <span className="text-[11px] text-purple-700 dark:text-purple-300">Task has been submitted for evidence verification and sign-off.</span>
                </div>
              </div>
              <Can I="task.view">
                <button
                  onClick={() => setIsApprovalModalOpen(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-purple-600 text-white hover:bg-purple-700 shadow-sm transition flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Inspect & Review</span>
                </button>
              </Can>
            </div>
          )}

          {task?.status === 'completed' && task?.approvedAt && (
            <div className="mt-3 flex items-center gap-2.5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              <div>
                <span className="font-semibold">Sign-off Approved</span>
                <span className="text-slate-500 dark:text-slate-400 ml-1.5">
                  by {task.approvedBy?.name || 'Manager'} on {new Date(task.approvedAt).toLocaleDateString()}
                </span>
                {task.approvalNotes && <p className="italic text-[11px] mt-0.5 text-slate-600 dark:text-slate-300">"{task.approvalNotes}"</p>}
              </div>
            </div>
          )}
        </div>

        {/* Tab Navigation Strip */}
        <div className="border-b border-slate-200 dark:border-slate-800 px-6 bg-slate-50/40 dark:bg-slate-900/40 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 py-3 px-3.5 text-xs font-semibold border-b-2 transition whitespace-nowrap ${
                  isActive
                    ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? 'text-emerald-500' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.id === 'subtasks' && totalSubtasksCount > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    completedSubtasksCount === totalSubtasksCount
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}>
                    {completedSubtasksCount}/{totalSubtasksCount}
                  </span>
                )}
                {tab.id === 'timesheets' && totalLoggedHours > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full font-mono bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    {totalLoggedHours}h
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isTaskLoading || !task ? (
            <div className="py-20 text-center text-sm text-slate-400 flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
              <span>Loading complete task specifications and audit metrics...</span>
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Top 4 KPI Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-500 dark:text-slate-400 text-xs font-medium block">Current Status</span>
                      <span className="text-sm font-bold capitalize mt-1 block text-slate-900 dark:text-white">
                        {task.status?.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-500 dark:text-slate-400 text-xs font-medium block">Priority Level</span>
                      <span className={`text-sm font-bold capitalize mt-1 inline-block ${
                        task.priority === 'urgent' ? 'text-rose-500' : task.priority === 'high' ? 'text-amber-500' : 'text-blue-500'
                      }`}>
                        {task.priority} Priority
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-500 dark:text-slate-400 text-xs font-medium block">Schedule & Deadline</span>
                      <span className="text-sm font-bold mt-1 block text-slate-900 dark:text-white">
                        {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No Deadline'}
                      </span>
                      {scheduleMetrics.isOverdue && (
                        <span className="text-[10px] text-rose-500 font-semibold block mt-0.5">
                          Overdue by {scheduleMetrics.overdueDays} day(s)
                        </span>
                      )}
                      {!scheduleMetrics.isOverdue && scheduleMetrics.plannedDays > 0 && (
                        <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
                          {scheduleMetrics.plannedDays} days planned duration
                        </span>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-500 dark:text-slate-400 text-xs font-medium block">Hours Tracking</span>
                      <div className="flex items-baseline gap-1 mt-1">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{totalLoggedHours}h</span>
                        <span className="text-xs text-slate-400">/ {task.estimatedHours || 0}h est</span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full mt-2 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, task.estimatedHours ? (totalLoggedHours / task.estimatedHours) * 100 : 0)}%`
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Task Description */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5" />
                      Task Description & Scope
                    </h3>
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {task.description || <span className="italic text-slate-400">No detailed description provided for this task.</span>}
                    </div>
                  </div>

                  {/* Assigned Squad Members (Rich Cards) */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" />
                        Assigned Squad Staff ({task.assigneeIds?.length || 0})
                      </h3>
                    </div>

                    {task.assigneeIds && task.assigneeIds.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {task.assigneeIds.map((assignee) => (
                          <div
                            key={assignee._id}
                            className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 shadow-sm"
                          >
                            <PersonAvatar name={assignee.name} src={assignee.avatar} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {assignee.name}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                  {assignee.employeeCode}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {assignee.designationId?.title || 'Team Member'}
                              </p>
                              {assignee.departmentId?.name && (
                                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                                  {assignee.departmentId.name}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                        No team members currently assigned to this task.
                      </div>
                    )}
                  </div>

                  {/* Project & Context Details */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5" />
                      Project & Organizational Hierarchy
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50/60 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Associated Project</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">
                          {task.projectId?.name || 'Unassigned'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Client Organization</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">
                          {task.projectId?.clientId?.name || task.projectId?.clientId?.companyName || 'Internal Company Project'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Task Reporter / Owner</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">
                          {task.reporterId?.name || 'System / Administrator'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SUBTASKS & CHECKLIST */}
              {activeTab === 'subtasks' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <CheckCheck className="h-4 w-4 text-emerald-500" />
                        Checklist Deliverables & Subtasks
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Completed items automatically roll up to calculate overall task completion.
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                      {completedSubtasksCount} / {totalSubtasksCount} ({task.progress || 0}%)
                    </span>
                  </div>

                  {/* Overall Subtask Progress Bar */}
                  <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                      style={{ width: `${task.progress || 0}%` }}
                    />
                  </div>

                  {/* Inline Quick-Add Subtask Input */}
                  <Can I="task.manage">
                    <form onSubmit={handleAddSubtask} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Add a new deliverable checklist item... (Press Enter)"
                        value={newSubtaskTitle}
                        onChange={(e) => setNewSubtaskTitle(e.target.value)}
                        className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                      />
                      <button
                        type="submit"
                        disabled={isAddingSubtask || !newSubtaskTitle.trim()}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 transition flex items-center gap-1.5"
                      >
                        {isAddingSubtask ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        Add Item
                      </button>
                    </form>
                  </Can>

                  {/* Subtasks List */}
                  <div className="space-y-2">
                    {task.subtasks && task.subtasks.length > 0 ? (
                      task.subtasks.map((sub, index) => (
                        <div
                          key={sub._id || index}
                          className={`flex items-center justify-between p-3.5 rounded-2xl border transition group ${
                            sub.isCompleted
                              ? 'bg-emerald-500/5 border-emerald-500/20 text-slate-400'
                              : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <div
                            onClick={() => handleToggleSubtask(sub._id, sub.isCompleted)}
                            className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={sub.isCompleted}
                              onChange={() => {}} // handled by parent div click
                              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20 cursor-pointer"
                            />
                            <div className="min-w-0 flex-1">
                              <span className={`text-xs font-medium block truncate ${sub.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}`}>
                                {sub.title}
                              </span>
                              {sub.assigneeId && (
                                <span className="text-[10px] text-slate-400 mt-0.5 block">
                                  Assigned to: {sub.assigneeId.name} ({sub.assigneeId.employeeCode})
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0 ml-3">
                            {sub.completedAt && (
                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                                {new Date(sub.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                            <Can I="task.manage">
                              <button
                                onClick={() => handleDeleteSubtask(index)}
                                className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 rounded transition"
                                title="Remove subtask"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </Can>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                        No subtasks or checklist items defined. Add items above to track step-by-step progress.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: DEPENDENCIES & MILESTONES */}
              {activeTab === 'dependencies' && (
                <div className="space-y-6">
                  {/* Milestone Card */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Flag className="h-3.5 w-3.5 text-blue-500" />
                      Associated Delivery Milestone
                    </h3>

                    {task.milestoneId ? (
                      <div className="p-4 rounded-2xl border border-blue-500/20 bg-blue-500/5 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                              {task.milestoneId.code}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                              {task.milestoneId.name}
                            </h4>
                          </div>
                          <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 px-2.5 py-1 rounded-full">
                            {task.milestoneId.progress || 0}% Achieved
                          </span>
                        </div>

                        <div className="h-2 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full transition-all duration-300"
                            style={{ width: `${task.milestoneId.progress || 0}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                          <span>Target Due Date: {task.milestoneId.dueDate ? new Date(task.milestoneId.dueDate).toLocaleDateString() : 'N/A'}</span>
                          <span className="capitalize">Status: {task.milestoneId.status}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                        This task is not linked to any project milestone roadmap.
                      </div>
                    )}
                  </div>

                  {/* Predecessor Blockers */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5" />
                      Predecessor Tasks (Must Complete First)
                    </h3>

                    {task.dependencies && task.dependencies.length > 0 ? (
                      <div className="space-y-2">
                        {task.dependencies.map((dep, idx) => {
                          const depTask = dep.taskId;
                          const isDone = depTask?.status === 'completed';
                          return (
                            <div
                              key={depTask?._id || idx}
                              className={`flex items-center justify-between p-3.5 rounded-2xl border ${
                                isDone
                                  ? 'bg-emerald-500/5 border-emerald-500/20'
                                  : 'bg-amber-500/5 border-amber-500/20'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                {isDone ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                ) : (
                                  <AlertCircle className="h-4 w-4 text-amber-500 shrink-0" />
                                )}
                                <div>
                                  <span className="font-mono text-[10px] text-slate-400">
                                    {depTask?.taskCode || 'TASK'}
                                  </span>
                                  <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                                    {depTask?.title || 'Unknown Task'}
                                  </h5>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                                  isDone ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
                                }`}>
                                  {depTask?.status?.replace('_', ' ') || 'Pending'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                        No prerequisite tasks blocking this work.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: TIMESHEET & WORK LOGS */}
              {activeTab === 'timesheets' && (
                <div className="space-y-6">
                  {/* Hours Rollup Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-400 text-xs block">Total Logged</span>
                      <span className="text-lg font-bold text-slate-900 dark:text-white mt-0.5 block">
                        {totalLoggedHours}h
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5">
                      <span className="text-emerald-600 dark:text-emerald-400 text-xs block">Approved Hours</span>
                      <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                        {task.timesheets?.approvedHours || 0}h
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-amber-500/20 bg-amber-500/5">
                      <span className="text-amber-600 dark:text-amber-400 text-xs block">Pending Approval</span>
                      <span className="text-lg font-bold text-amber-600 dark:text-amber-400 mt-0.5 block">
                        {task.timesheets?.pendingHours || 0}h
                      </span>
                    </div>

                    <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                      <span className="text-slate-400 text-xs block">Draft Work</span>
                      <span className="text-lg font-bold text-slate-600 dark:text-slate-300 mt-0.5 block">
                        {task.timesheets?.draftHours || 0}h
                      </span>
                    </div>
                  </div>

                  {/* Quick Time Log Action */}
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <Timer className="h-3.5 w-3.5" />
                      Daily Timesheet Logs
                    </h3>
                    <Can I="timesheet.log">
                      <button
                        onClick={() => setShowLogForm(!showLogForm)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition flex items-center gap-1.5 shadow-sm"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {showLogForm ? 'Close Form' : 'Log Hours on Task'}
                      </button>
                    </Can>
                  </div>

                  {/* Inline Work Log Form */}
                  {showLogForm && (
                    <form onSubmit={handleLogTime} className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                            Work Date
                          </label>
                          <input
                            type="date"
                            value={logDate}
                            onChange={(e) => setLogDate(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                            Hours Duration
                          </label>
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            max="24"
                            value={logHours}
                            onChange={(e) => setLogHours(e.target.value)}
                            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            required
                          />
                        </div>
                        <div className="flex items-center gap-2 pt-6">
                          <input
                            type="checkbox"
                            id="billableCheck"
                            checked={isBillable}
                            onChange={(e) => setIsBillable(e.target.checked)}
                            className="h-4 w-4 rounded text-emerald-600"
                          />
                          <label htmlFor="billableCheck" className="text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                            Billable Work Entry
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Work Description
                        </label>
                        <textarea
                          rows={2}
                          value={logDescription}
                          onChange={(e) => setLogDescription(e.target.value)}
                          placeholder="Briefly describe what was accomplished during this session..."
                          className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 resize-none"
                          required
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowLogForm(false)}
                          className="px-3.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isLoggingTime}
                          className="px-4 py-1.5 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {isLoggingTime ? 'Logging...' : 'Submit Entry'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Entries List */}
                  <div className="space-y-2">
                    {task.timesheets?.entries && task.timesheets.entries.length > 0 ? (
                      task.timesheets.entries.map((entry) => (
                        <div
                          key={entry._id}
                          className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60"
                        >
                          <div className="flex items-center gap-3">
                            <PersonAvatar name={entry.employeeId?.name} src={entry.employeeId?.avatar} size="xs" />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {entry.employeeId?.name || 'Staff Member'}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {new Date(entry.date).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                {entry.taskDescription}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs font-bold font-mono text-slate-900 dark:text-white">
                              {entry.hours} hrs
                            </span>
                            <span className={`text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full ${
                              entry.status === 'approved'
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : entry.status === 'submitted'
                                ? 'bg-amber-500/10 text-amber-600'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}>
                              {entry.status}
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                        No work logs have been submitted against this task yet.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: ATTACHMENTS */}
              {activeTab === 'attachments' && (
                <div className="pt-2">
                  <AttachmentList
                    entityType="Task"
                    entityId={task._id}
                    title="Task Attachments & Evidence"
                  />
                </div>
              )}

              {/* TAB 6: DISCUSSIONS */}
              {activeTab === 'discussions' && (
                <div className="pt-2">
                  <CommentThread
                    entityType="Task"
                    entityId={task._id}
                    title="Discussions & Collaboration"
                  />
                </div>
              )}

              {/* TAB 7: ACTIVITY & AUDIT TRAIL */}
              {activeTab === 'activities' && (
                <div className="pt-2">
                  <ActivityTimeline
                    targetType="task"
                    targetId={task._id}
                    title="Task Activity & Audit Trail"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-6 py-4 bg-slate-50/70 dark:bg-slate-900/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">{completedSubtasksCount}/{totalSubtasksCount}</span> Subtasks
            <span>·</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">{task?.assigneeIds?.length || 0}</span> Assignees
            <span>·</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">{totalLoggedHours}h</span> Logged
          </div>

          <div className="flex items-center gap-3">
            {task && (
              <Can I="task.manage">
                <button
                  onClick={() => {
                    onClose();
                    onEdit(task);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition shadow-sm"
                >
                  <Edit className="h-3.5 w-3.5" />
                  Edit Task
                </button>
              </Can>
            )}

            {task && task.status !== 'completed' && task.status !== 'in_review' && (
              <button
                onClick={handleSubmitForReview}
                disabled={isSubmitting}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Submit for Review
              </button>
            )}

            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Approval Modal */}
      {task && (
        <TaskApprovalModal
          isOpen={isApprovalModalOpen}
          onClose={() => setIsApprovalModalOpen(false)}
          task={task}
        />
      )}
    </div>
  );
};
