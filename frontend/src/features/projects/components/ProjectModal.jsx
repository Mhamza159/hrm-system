/**
 * @file ProjectModal.jsx
 * @description Enterprise Create / Edit Project Modal matching DESIGN.md & docs/UI-REFERENCE.md.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.1, Plan 42-16)
 * - Features: Searchable Client/Manager/Team/Member pickers, Currency & Symbol sync,
 *   UTC-safe Date Range validation + Planned Duration, Permission-gated Attachments,
 *   PBAC department-scope enforcement, and Unsaved Changes confirmation.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Briefcase,
  Hash,
  Calendar,
  Building2,
  Users,
  Search,
  Check,
  AlertCircle,
  RefreshCw,
  UploadCloud,
  FileText,
  Trash2,
  Crown,
  Loader2,
  Clock
} from 'lucide-react';
import {
  useCreateProjectMutation,
  useUpdateProjectMutation,
  useGetClientsQuery
} from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useUploadAttachmentMutation } from '../attachmentsApi.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { extractArray } from '../../../lib/utils.js';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { EmployeeOptionCard, getEmployeeRoleName, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { SUPPORTED_CURRENCIES, getCurrencyMeta } from '../currencyConfig.js';
import { toast } from 'sonner';

const PROJECT_ROLES = ['Developer', 'Lead', 'QA', 'Designer', 'DevOps', 'Consultant'];

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/x-7z-compressed'
]);

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const toInputDate = (val) => {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
    return val.slice(0, 10);
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
};

const toUtcIsoMidnight = (dateStr) => {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0)).toISOString();
};

const getPlannedDurationLabel = (startStr, endStr) => {
  if (!startStr || !endStr) return null;
  const s = new Date(`${startStr}T00:00:00Z`);
  const e = new Date(`${endStr}T00:00:00Z`);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return null;
  const days = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  if (days < 7) return `${days} day${days === 1 ? '' : 's'}`;
  const weeks = Math.floor(days / 7);
  const rem = days % 7;
  return rem ? `${days} days (${weeks}w ${rem}d)` : `${days} days (${weeks}w)`;
};

const formatFileSize = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const inputCls =
  'w-full px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#0A110D] focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition disabled:opacity-60';

export const ProjectModal = ({ isOpen, onClose, project = null }) => {
  const isEditing = Boolean(project);
  const { user } = useAuth();
  const { can } = usePermission();
  const canUploadAttachments = can('attachment.upload');

  const userDeptId = user?.employeeId?.departmentId?._id || user?.employeeId?.departmentId || '';
  const isDeptScoped = useMemo(() => {
    const roles = (user?.roles || []).map((r) => (typeof r === 'string' ? r : r?.name));
    return roles.includes('Department Manager') && !roles.includes('Super Admin') && !roles.includes('HR Manager');
  }, [user]);

  const [createProject, { isLoading: isCreating }] = useCreateProjectMutation();
  const [updateProject, { isLoading: isUpdating }] = useUpdateProjectMutation();
  const [uploadAttachment] = useUploadAttachmentMutation();
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const isSubmitting = isCreating || isUpdating || isUploadingFiles;

  // Queries
  const {
    data: clientsRes,
    isLoading: isClientsLoading,
    isError: isClientsError,
    refetch: refetchClients
  } = useGetClientsQuery({ limit: 100 }, { skip: !isOpen });

  const { data: departmentsRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !isOpen });

  const {
    data: employeesRes,
    isLoading: isEmployeesLoading,
    isError: isEmployeesError,
    refetch: refetchEmployees
  } = useGetEmployeesQuery(
    {
      departmentId: isDeptScoped && userDeptId ? userDeptId : undefined,
      status: 'Active',
      limit: 200
    },
    { skip: !isOpen }
  );

  // Form State
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [clientId, setClientId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('active');
  const [progressMode, setProgressMode] = useState('auto');
  const [billingType, setBillingType] = useState('hourly');
  const [currency, setCurrency] = useState('PKR');
  const [currencyManuallySet, setCurrencyManuallySet] = useState(false);
  const [hourlyRate, setHourlyRate] = useState('2500');
  const [budget, setBudget] = useState('500000');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]); // [{ employeeId, projectRole }]
  const [queuedFiles, setQueuedFiles] = useState([]);

  // Picker UI States
  const [clientSearch, setClientSearch] = useState('');
  const [isClientPickerOpen, setIsClientPickerOpen] = useState(true);
  const [managerSearch, setManagerSearch] = useState('');
  const [isManagerPickerOpen, setIsManagerPickerOpen] = useState(true);
  const [teamSearch, setTeamSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState('');
  const [memberVisibleLimit, setMemberVisibleLimit] = useState(20);
  const [currencySearch, setCurrencySearch] = useState('');
  const [errors, setErrors] = useState({});
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const fileInputRef = useRef(null);

  const {
    data: teamsRes,
    isLoading: isTeamsLoading,
    isError: isTeamsError,
    refetch: refetchTeams
  } = useGetTeamsQuery(
    { departmentId: departmentId || undefined, status: 'active', limit: 100 },
    { skip: !isOpen }
  );

  const clients = useMemo(() => extractArray(clientsRes), [clientsRes]);
  const departments = useMemo(() => extractArray(departmentsRes), [departmentsRes]);
  const employees = useMemo(() => extractArray(employeesRes), [employeesRes]);
  const teams = useMemo(() => extractArray(teamsRes), [teamsRes]);

  // Only employees linked to an active User account can be Project Manager
  const managerEligibleEmployees = useMemo(
    () => employees.filter((emp) => Boolean(emp.userId?._id || emp.userId)),
    [employees]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrors({});
    setIsDirty(false);
    setClientSearch('');
    setManagerSearch('');
    setTeamSearch('');
    setMemberSearch('');
    setMemberRoleFilter('');
    setCurrencySearch('');
    setMemberVisibleLimit(20);
    setQueuedFiles([]);

    if (project) {
      setName(project.name || '');
      setCode(project.code || '');
      setDescription(project.description || '');
      setClientId(project.clientId?._id || project.clientId || '');
      setDepartmentId(project.departmentId?._id || project.departmentId || '');
      setTeamId(project.teamId?._id || project.teamId || '');
      setManagerId(project.managerId?._id || project.managerId || '');
      setPriority(project.priority || 'medium');
      setStatus(project.status || 'active');
      setProgressMode(project.progressMode || 'auto');
      setBillingType(project.billingType || 'hourly');
      setCurrency(project.currency || project.clientId?.currency || 'PKR');
      setCurrencyManuallySet(true);
      setHourlyRate(project.hourlyBillingRatePaisa ? String(project.hourlyBillingRatePaisa / 100) : '0');
      setBudget(project.budgetPaisa ? String(project.budgetPaisa / 100) : '0');
      setStartDate(toInputDate(project.startDate));
      setEndDate(toInputDate(project.endDate));
      setSelectedMembers(
        (project.members || []).map((m) => ({
          employeeId: m.employeeId?._id || m.employeeId,
          projectRole: m.projectRole || 'Developer'
        }))
      );
      setIsClientPickerOpen(!project.clientId);
      setIsManagerPickerOpen(!project.managerId);
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const ninetyDays = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      setName('');
      setCode('');
      setDescription('');
      setClientId('');
      setDepartmentId(isDeptScoped && userDeptId ? userDeptId : '');
      setTeamId('');
      setManagerId('');
      setPriority('medium');
      setStatus('active');
      setProgressMode('auto');
      setBillingType('hourly');
      setCurrency('PKR');
      setCurrencyManuallySet(false);
      setHourlyRate('2500');
      setBudget('500000');
      setStartDate(today);
      setEndDate(ninetyDays);
      setSelectedMembers([]);
      setIsClientPickerOpen(true);
      setIsManagerPickerOpen(true);
    }
  }, [isOpen, project, isDeptScoped, userDeptId]);

  const handleRequestClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setIsDiscardOpen(true);
      return;
    }
    onClose();
  };

  useModalDismiss(isOpen && !isDiscardOpen, handleRequestClose);

  // Derived selections
  const selectedClient = useMemo(
    () => clients.find((c) => c._id === clientId) || (project?.clientId?._id === clientId ? project.clientId : null),
    [clients, clientId, project]
  );

  const selectedManagerEmp = useMemo(
    () => managerEligibleEmployees.find((e) => (e.userId?._id || e.userId) === managerId) || null,
    [managerEligibleEmployees, managerId]
  );

  const selectedTeam = useMemo(
    () => teams.find((t) => t._id === teamId) || (project?.teamId?._id === teamId ? project.teamId : null),
    [teams, teamId, project]
  );

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.companyName, c.name, c.email, c.currency].some((f) => String(f || '').toLowerCase().includes(q))
    );
  }, [clients, clientSearch]);

  const filteredManagers = useMemo(
    () => managerEligibleEmployees.filter((emp) => matchesEmployeeQuery(emp, managerSearch)),
    [managerEligibleEmployees, managerSearch]
  );

  const filteredTeams = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter((t) =>
      [t.name, t.code, t.leaderId?.name, t.departmentId?.name].some((f) => String(f || '').toLowerCase().includes(q))
    );
  }, [teams, teamSearch]);

  const availableRoleFilters = useMemo(() => {
    const set = new Set();
    employees.forEach((e) => set.add(getEmployeeRoleName(e)));
    return Array.from(set).sort();
  }, [employees]);

  const filteredMembers = useMemo(() => {
    return employees.filter((emp) => {
      if (memberRoleFilter && getEmployeeRoleName(emp) !== memberRoleFilter) return false;
      return matchesEmployeeQuery(emp, memberSearch);
    });
  }, [employees, memberSearch, memberRoleFilter]);

  const filteredCurrencies = useMemo(() => {
    const q = currencySearch.trim().toLowerCase();
    if (!q) return SUPPORTED_CURRENCIES;
    return SUPPORTED_CURRENCIES.filter((c) =>
      [c.code, c.name, c.symbol].some((f) => f.toLowerCase().includes(q))
    );
  }, [currencySearch]);

  const selectedMemberSet = useMemo(
    () => new Set(selectedMembers.map((m) => m.employeeId)),
    [selectedMembers]
  );

  const currencyMeta = getCurrencyMeta(currency);
  const durationLabel = getPlannedDurationLabel(startDate, endDate);

  // Handlers
  const handleSelectClient = (cli) => {
    setClientId(cli._id);
    setIsClientPickerOpen(false);
    setIsDirty(true);
    setErrors((prev) => ({ ...prev, clientId: undefined }));
    if (!isEditing && !currencyManuallySet && cli.currency) {
      setCurrency(cli.currency);
    }
  };

  const handleSelectManager = (emp) => {
    const uid = emp.userId?._id || emp.userId;
    if (!uid) return;
    setManagerId(uid);
    setIsManagerPickerOpen(false);
    setIsDirty(true);
    setErrors((prev) => ({ ...prev, managerId: undefined }));
  };

  const handleToggleMember = (empId) => {
    setIsDirty(true);
    setSelectedMembers((prev) => {
      if (prev.some((m) => m.employeeId === empId)) {
        return prev.filter((m) => m.employeeId !== empId);
      }
      return [...prev, { employeeId: empId, projectRole: 'Developer' }];
    });
  };

  const handleMemberRoleChange = (empId, role) => {
    setIsDirty(true);
    setSelectedMembers((prev) =>
      prev.map((m) => (m.employeeId === empId ? { ...m, projectRole: role } : m))
    );
  };

  const validateDates = (nextStart, nextEnd) => {
    if (nextStart && nextEnd && nextEnd < nextStart) {
      setErrors((prev) => ({ ...prev, endDate: 'End date cannot be earlier than start date' }));
      return false;
    }
    setErrors((prev) => ({ ...prev, endDate: undefined }));
    return true;
  };

  const handleAddFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    const valid = [];
    for (const file of incoming) {
      if (!ALLOWED_ATTACHMENT_MIMES.has(file.type)) {
        toast.error(`Unsupported file type: ${file.name}`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(`"${file.name}" exceeds the 25 MB size limit`);
        continue;
      }
      if (queuedFiles.some((f) => f.name === file.name && f.size === file.size)) {
        continue;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      setIsDirty(true);
      setQueuedFiles((prev) => [...prev, ...valid]);
    }
  };

  const validateForm = () => {
    const nextErrors = {};
    if (!name.trim() || name.trim().length < 2) {
      nextErrors.name = 'Project name must be at least 2 characters';
    }
    if (!clientId) {
      nextErrors.clientId = 'Please select a client';
    }
    if (!departmentId) {
      nextErrors.departmentId = 'Please select a department';
    }
    if (!managerId) {
      nextErrors.managerId = 'Please select a Project Manager';
    }
    if (Number(hourlyRate) < 0) {
      nextErrors.hourlyRate = 'Hourly rate cannot be negative';
    }
    if (Number(budget) < 0) {
      nextErrors.budget = 'Budget cannot be negative';
    }
    if (startDate && endDate && endDate < startDate) {
      nextErrors.endDate = 'End date cannot be earlier than start date';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) {
      toast.error('Please fix the highlighted validation errors');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      clientId,
      departmentId,
      teamId: teamId || null,
      managerId,
      priority,
      progressMode,
      billingType,
      currency,
      hourlyBillingRatePaisa: billingType === 'non_billable' ? 0 : Math.round(Number(hourlyRate || 0) * 100),
      budgetPaisa: Math.round(Number(budget || 0) * 100),
      status,
      startDate: toUtcIsoMidnight(startDate),
      endDate: toUtcIsoMidnight(endDate)
    };

    if (code.trim()) {
      payload.code = code.trim().toUpperCase();
    }

    if (!isEditing && selectedMembers.length > 0) {
      payload.members = selectedMembers.map((m) => ({
        employeeId: m.employeeId,
        projectRole: m.projectRole,
        customHourlyRatePaisa: 0
      }));
    }

    try {
      if (isEditing) {
        await updateProject({ id: project._id, ...payload }).unwrap();
        toast.success(`Project "${payload.name}" updated successfully`);
      } else {
        const res = await createProject(payload).unwrap();
        const createdId = res?.data?._id;
        toast.success(`Project "${payload.name}" created successfully`);

        if (createdId && queuedFiles.length > 0 && canUploadAttachments) {
          setIsUploadingFiles(true);
          let failedCount = 0;
          for (const file of queuedFiles) {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('entityType', 'Project');
            fd.append('entityId', createdId);
            fd.append('category', 'General');
            try {
              await uploadAttachment(fd).unwrap();
            } catch {
              failedCount += 1;
            }
          }
          setIsUploadingFiles(false);
          if (failedCount > 0) {
            toast.warning(`Project created, but ${failedCount} attachment(s) failed to upload.`);
          } else {
            toast.success(`${queuedFiles.length} attachment(s) uploaded.`);
          }
        }
      }
      setIsDirty(false);
      onClose();
    } catch (err) {
      setIsUploadingFiles(false);
      toast.error(err?.data?.message || 'Failed to save project charter');
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm animate-in fade-in duration-200">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
          className="w-full max-w-4xl rounded-2xl bg-white dark:bg-[#111D17] border border-[#EAECF0] dark:border-[#1A3125] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        >
          {/* Sticky Header */}
          <div className="flex items-center justify-between border-b border-[#EAECF0] dark:border-[#1A3125] px-6 py-4 bg-white dark:bg-[#111D17] shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#00C471]/15 text-[#00C471]">
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <h2 id="project-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                  {isEditing ? 'Edit Project Charter' : 'Create New Project'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEditing
                    ? 'Update project configuration, currency, timeline, and squad link'
                    : 'Configure project details, client, manager, squad, currency, timeline, and attachments'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close dialog"
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* SECTION 1: BASIC INFORMATION */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  1. Project Basic Information
                </h3>
                <span className="text-[11px] text-slate-400">Required fields marked *</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Project Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. ERP Cloud Transformation"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setIsDirty(true);
                      if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                    }}
                    className={inputCls}
                  />
                  {errors.name && <p className="text-xs text-rose-500 mt-1">{errors.name}</p>}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between mb-1.5">
                    <span>Project Code {!isEditing && <span className="font-normal text-slate-400">(Auto-generated if empty)</span>}</span>
                  </label>
                  <div className="relative">
                    <Hash className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      disabled={isEditing}
                      placeholder={isEditing ? 'PRJ-CODE' : 'Auto (e.g. PRJ-2026-001)'}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        setIsDirty(true);
                      }}
                      className={`${inputCls} pl-9 uppercase font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="draft">Draft</option>
                    <option value="planning">Planning</option>
                    <option value="active">Active</option>
                    <option value="in_progress">In Progress</option>
                    <option value="on_hold">On Hold</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => {
                      setPriority(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Progress Calculation
                  </label>
                  <select
                    value={progressMode}
                    onChange={(e) => {
                      setProgressMode(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="auto">Automatic (From Tasks)</option>
                    <option value="manual">Manual Override</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Project Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Objectives, deliverables, and high-level scope..."
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setIsDirty(true);
                  }}
                  className={inputCls}
                />
              </div>
            </section>

            {/* SECTION 2: CLIENT / CUSTOMER */}
            <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  2. Client / Customer <span className="text-rose-500">*</span>
                </h3>
                {selectedClient && !isClientPickerOpen && (
                  <button
                    type="button"
                    onClick={() => setIsClientPickerOpen(true)}
                    className="text-xs font-semibold text-[#00C471] hover:underline"
                  >
                    Change Client
                  </button>
                )}
              </div>

              {selectedClient && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {selectedClient.companyName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        {selectedClient.currency || 'PKR'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Contact: <span className="font-semibold">{selectedClient.name}</span> · {selectedClient.email}
                      {selectedClient.phone ? ` · ${selectedClient.phone}` : ''}
                    </p>
                    {selectedClient.address && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {selectedClient.address}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <Check className="w-3.5 h-3.5" /> Selected
                  </span>
                </div>
              )}

              {isClientPickerOpen && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Search client by company, contact name, email, or currency..."
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      className={`${inputCls} pl-9`}
                    />
                  </div>

                  {isClientsLoading ? (
                    <div className="py-6 text-center text-xs text-slate-500">Loading clients...</div>
                  ) : isClientsError ? (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-xs text-rose-600">
                      <span className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4" /> Failed to load clients.
                      </span>
                      <button type="button" onClick={refetchClients} className="inline-flex items-center gap-1 font-semibold underline">
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    </div>
                  ) : filteredClients.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      No matching clients found.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                      {filteredClients.map((cli) => {
                        const isSelected = cli._id === clientId;
                        return (
                          <button
                            key={cli._id}
                            type="button"
                            onClick={() => handleSelectClient(cli)}
                            className={`text-left p-3 rounded-xl border transition ${
                              isSelected
                                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400'
                                : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {cli.companyName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                {cli.currency || 'PKR'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {cli.name} · {cli.email}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {errors.clientId && <p className="text-xs text-rose-500">{errors.clientId}</p>}
            </section>

            {/* SECTION 3: DEPARTMENT, MANAGER & TEAM */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                3. Department, Project Manager & Squad
              </h3>

              {/* Department */}
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                  Department <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <select
                    disabled={isDeptScoped && Boolean(userDeptId)}
                    value={departmentId}
                    onChange={(e) => {
                      setDepartmentId(e.target.value);
                      setTeamId('');
                      setIsDirty(true);
                      if (errors.departmentId) setErrors((p) => ({ ...p, departmentId: undefined }));
                    }}
                    className={`${inputCls} pl-9`}
                  >
                    <option value="">Select Department</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name} {d.code ? `(${d.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {errors.departmentId && <p className="text-xs text-rose-500 mt-1">{errors.departmentId}</p>}
              </div>

              {/* Project Manager */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Project Manager <span className="text-rose-500">*</span>
                  </label>
                  {selectedManagerEmp && !isManagerPickerOpen && (
                    <button
                      type="button"
                      onClick={() => setIsManagerPickerOpen(true)}
                      className="text-xs font-semibold text-[#00C471] hover:underline"
                    >
                      Change Manager
                    </button>
                  )}
                </div>

                {selectedManagerEmp && (
                  <EmployeeOptionCard
                    emp={selectedManagerEmp}
                    selected
                    isLeader
                    leaderLabel="Project Manager"
                    rightSlot={
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3.5 h-3.5" /> Selected
                      </span>
                    }
                  />
                )}

                {isManagerPickerOpen && (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        placeholder="Search manager by name, EMP-ID, designation, or department..."
                        value={managerSearch}
                        onChange={(e) => setManagerSearch(e.target.value)}
                        className={`${inputCls} pl-9`}
                      />
                    </div>

                    {isEmployeesLoading ? (
                      <div className="py-6 text-center text-xs text-slate-500">Loading eligible employees...</div>
                    ) : isEmployeesError ? (
                      <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-xs text-rose-600">
                        <span className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4" /> Failed to load employees.
                        </span>
                        <button type="button" onClick={refetchEmployees} className="inline-flex items-center gap-1 font-semibold underline">
                          <RefreshCw className="w-3 h-3" /> Retry
                        </button>
                      </div>
                    ) : filteredManagers.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        No eligible employees found with an active user account.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {filteredManagers.slice(0, 25).map((emp) => {
                          const uid = emp.userId?._id || emp.userId;
                          const isSelected = uid === managerId;
                          return (
                            <EmployeeOptionCard
                              key={emp._id}
                              emp={emp}
                              selected={isSelected}
                              onClick={() => handleSelectManager(emp)}
                              rightSlot={
                                <span
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                                    isSelected
                                      ? 'bg-[#00C471] text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : 'Select'}
                                </span>
                              }
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
                {errors.managerId && <p className="text-xs text-rose-500">{errors.managerId}</p>}
              </div>

              {/* Assigned Squad / Team */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-[#1A3125]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Assigned Team / Squad <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  {selectedTeam && (
                    <button
                      type="button"
                      onClick={() => {
                        setTeamId('');
                        setIsDirty(true);
                      }}
                      className="text-xs font-semibold text-slate-500 hover:text-rose-500"
                    >
                      Clear Squad
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="Search squad by name, code, or leader..."
                    value={teamSearch}
                    onChange={(e) => setTeamSearch(e.target.value)}
                    className={`${inputCls} pl-9`}
                  />
                </div>

                {isTeamsLoading ? (
                  <div className="py-4 text-center text-xs text-slate-500">Loading teams...</div>
                ) : isTeamsError ? (
                  <div className="flex items-center justify-between p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-xs text-rose-600">
                    <span>Failed to load teams.</span>
                    <button type="button" onClick={refetchTeams} className="underline font-semibold">
                      Retry
                    </button>
                  </div>
                ) : filteredTeams.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No active teams found{departmentId ? ' in selected department' : ''}. You can still assign individual members below.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                    {filteredTeams.map((t) => {
                      const isSelected = t._id === teamId;
                      return (
                        <button
                          key={t._id}
                          type="button"
                          onClick={() => {
                            setTeamId(isSelected ? '' : t._id);
                            setIsDirty(true);
                          }}
                          className={`text-left p-3 rounded-xl border transition ${
                            isSelected
                              ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400'
                              : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {t.name}
                            </span>
                            <StatusBadge status={t.status || 'active'} />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                            <span className="font-mono">{t.code}</span>
                            {t.leaderId?.name && (
                              <span className="inline-flex items-center gap-1">
                                <Crown className="w-3 h-3 text-amber-500" /> {t.leaderId.name}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" /> {t.members?.length || 0}
                            </span>
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* SECTION 4: ADDITIONAL PROJECT MEMBERS (CREATE MODE) */}
            {!isEditing && (
              <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    4. Additional Project Members ({selectedMembers.length} selected)
                  </h3>
                  <span className="text-[11px] text-slate-400">Optional initial roster</span>
                </div>

                {selectedMembers.length > 0 && (
                  <div className="space-y-2">
                    {selectedMembers.map((m) => {
                      const emp = employees.find((e) => e._id === m.employeeId);
                      if (!emp) return null;
                      return (
                        <EmployeeOptionCard
                          key={m.employeeId}
                          emp={emp}
                          selected
                          rightSlot={
                            <div className="flex items-center gap-2">
                              <select
                                value={m.projectRole}
                                onChange={(e) => handleMemberRoleChange(m.employeeId, e.target.value)}
                                aria-label={`Role for ${emp.name}`}
                                className="px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                              >
                                {PROJECT_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleToggleMember(m.employeeId)}
                                aria-label={`Remove ${emp.name}`}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          }
                        />
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="relative sm:col-span-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Search employees by name, EMP-ID, designation, or department..."
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  <select
                    value={memberRoleFilter}
                    onChange={(e) => setMemberRoleFilter(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">All Roles</option>
                    {availableRoleFilters.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                {filteredMembers.length === 0 ? (
                  <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No matching employees found.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {filteredMembers.slice(0, memberVisibleLimit).map((emp) => {
                      const isSelected = selectedMemberSet.has(emp._id);
                      return (
                        <EmployeeOptionCard
                          key={emp._id}
                          emp={emp}
                          selected={isSelected}
                          onClick={() => handleToggleMember(emp._id)}
                          rightSlot={
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                                isSelected
                                  ? 'bg-[#00C471] border-[#00C471] text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5" />}
                            </span>
                          }
                        />
                      );
                    })}
                    {filteredMembers.length > memberVisibleLimit && (
                      <button
                        type="button"
                        onClick={() => setMemberVisibleLimit((v) => v + 20)}
                        className="w-full py-2 text-xs font-semibold text-[#00C471] hover:underline"
                      >
                        Show more ({filteredMembers.length - memberVisibleLimit} remaining)
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* SECTION 5: TIMELINE & DATES */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {isEditing ? '4.' : '5.'} Timeline & Dates
                </h3>
                {durationLabel && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60">
                    <Clock className="w-3 h-3" /> Planned Duration: {durationLabel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Start Date
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStartDate(val);
                        setIsDirty(true);
                        validateDates(val, endDate);
                      }}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    End Date / Deadline
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      min={startDate || undefined}
                      value={endDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEndDate(val);
                        setIsDirty(true);
                        validateDates(startDate, val);
                      }}
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                  {errors.endDate && <p className="text-xs text-rose-500 mt-1">{errors.endDate}</p>}
                </div>
              </div>
            </section>

            {/* SECTION 6: BUDGET & CURRENCY */}
            <section className="space-y-4 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {isEditing ? '5.' : '6.'} Budget & Currency Configuration
                </h3>
                <span className="text-[11px] text-slate-500">
                  Active Currency: <strong className="font-mono">{currencyMeta.code} ({currencyMeta.symbol})</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Billing Model
                  </label>
                  <select
                    value={billingType}
                    onChange={(e) => {
                      setBillingType(e.target.value);
                      setIsDirty(true);
                    }}
                    className={inputCls}
                  >
                    <option value="hourly">Hourly Rate</option>
                    <option value="fixed">Fixed Price</option>
                    <option value="non_billable">Internal / Non-Billable</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Currency
                  </label>
                  <div className="space-y-1.5">
                    <select
                      value={currency}
                      onChange={(e) => {
                        setCurrency(e.target.value);
                        setCurrencyManuallySet(true);
                        setIsDirty(true);
                      }}
                      className={inputCls}
                    >
                      {filteredCurrencies.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} ({c.symbol}) — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Hourly Billing Rate ({currencyMeta.code} / hr)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-mono font-bold text-slate-500">
                      {currencyMeta.symbol}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      disabled={billingType === 'non_billable'}
                      value={hourlyRate}
                      onChange={(e) => {
                        setHourlyRate(e.target.value);
                        setIsDirty(true);
                        if (errors.hourlyRate) setErrors((p) => ({ ...p, hourlyRate: undefined }));
                      }}
                      className={`${inputCls} pl-11 font-mono tabular-nums`}
                    />
                  </div>
                  {errors.hourlyRate && <p className="text-xs text-rose-500 mt-1">{errors.hourlyRate}</p>}
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    Project Budget ({currencyMeta.code})
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-mono font-bold text-slate-500">
                      {currencyMeta.symbol}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={budget}
                      onChange={(e) => {
                        setBudget(e.target.value);
                        setIsDirty(true);
                        if (errors.budget) setErrors((p) => ({ ...p, budget: undefined }));
                      }}
                      className={`${inputCls} pl-11 font-mono tabular-nums`}
                    />
                  </div>
                  {errors.budget && <p className="text-xs text-rose-500 mt-1">{errors.budget}</p>}
                </div>
              </div>
            </section>

            {/* SECTION 7: ATTACHMENTS (CREATE MODE, PERMISSION GATED) */}
            {!isEditing && canUploadAttachments && (
              <section className="space-y-3 rounded-2xl border border-[#EAECF0] dark:border-[#1A3125] p-4 bg-slate-50/50 dark:bg-[#0A110D]/40">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  7. Project Documents & Attachments
                </h3>

                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleAddFiles(e.dataTransfer.files);
                  }}
                  className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-200 dark:border-[#1A3125] hover:border-[#00C471] rounded-2xl cursor-pointer bg-white dark:bg-[#111D17] transition"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={(e) => handleAddFiles(e.target.files)}
                    className="hidden"
                  />
                  <UploadCloud className="w-7 h-7 text-slate-400 mb-1.5" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    Click or drag & drop Scope of Work, Contracts, or Briefs
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    PDF, Office docs, Images, CSV, ZIP (Max 25 MB per file)
                  </p>
                </div>

                {queuedFiles.length > 0 && (
                  <div className="space-y-1.5">
                    {queuedFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#00C471] shrink-0" />
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {file.name}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0">
                            ({formatFileSize(file.size)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Sticky Footer */}
            <div className="sticky bottom-0 flex items-center justify-between gap-3 pt-4 pb-1 border-t border-[#EAECF0] dark:border-[#1A3125] bg-white dark:bg-[#111D17]">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {selectedClient ? selectedClient.companyName : 'No client'} · {currencyMeta.code}
                {!isEditing && ` · ${selectedMembers.length} member(s)`}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRequestClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#00C471] hover:bg-[#049856] text-white shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isUploadingFiles
                    ? 'Uploading Attachments...'
                    : isEditing
                      ? 'Update Project'
                      : 'Create Project'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={isDiscardOpen}
        onClose={() => setIsDiscardOpen(false)}
        onConfirm={() => {
          setIsDiscardOpen(false);
          setIsDirty(false);
          onClose();
        }}
        title="Discard Unsaved Project Changes?"
        message="You have unsaved project configuration changes. Closing now will discard your edits."
        confirmText="Discard Changes"
        cancelText="Keep Editing"
        isDestructive
      />
    </>
  );
};
