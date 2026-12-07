/**
 * @file ProjectModal.jsx
 * @description Create / edit a project on the kit Dialog: basics, client, department / manager /
 * team, initial members (create only), schedule, budget (hidden when the API withheld financials)
 * and attachments (create only, permission gated). Department is locked for department-scoped users.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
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
  Clock,
  Wallet,
  Paperclip
} from 'lucide-react';
import {
  useCreateProjectMutation,
  useUpdateProjectMutation,
  useGetClientsQuery
} from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetEmployeesQuery, useGetMyProfileQuery } from '../../employees/employeesApi.js';
import { useProjectAccess } from './projectParts.jsx';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useUploadAttachmentMutation } from '../attachmentsApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { extractArray, cn } from '../../../lib/utils.js';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { EmployeeOptionCard, getEmployeeRoleName, matchesEmployeeQuery } from './EmployeeOptionCard.jsx';
import { SUPPORTED_CURRENCIES, getCurrencyMeta } from '../currencyConfig.js';
import { toast } from 'sonner';
import { Select } from '../../../components/common/Select.jsx';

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

const sectionHead = 'flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#1A3125]';
const sectionTitle = 'flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white';
const linkBtn = 'text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer';
const emptyBox = 'rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400';
const errorBox = 'flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300';
const searchIcon = 'pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400';
const pickCard = (on) =>
  cn(
    'rounded-lg border p-3 text-left transition-colors cursor-pointer',
    on ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#1A3125] dark:bg-[#0A110D] dark:hover:border-[#24402F]'
  );
const inputDisabled = `${inputCls} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 dark:disabled:bg-[#0E1A14]`;

const PROJECT_STATUSES = [
  ['draft', 'Draft'],
  ['planning', 'Planning'],
  ['active', 'Active'],
  ['in_progress', 'In progress'],
  ['on_hold', 'On hold'],
  ['completed', 'Completed'],
  ['cancelled', 'Cancelled'],
  ['archived', 'Archived']
];

export const ProjectModal = ({ isOpen, onClose, project = null }) => {
  const isEditing = Boolean(project);
  // Members without project.manage get the project without budget/rates; never send zeros back
  const showFinancials = !isEditing || project.budgetPaisa !== undefined;
  const { can } = usePermission();
  const canUploadAttachments = can('attachment.upload');

  // Without a company-wide project.manage grant the backend only accepts the user's own department
  const isDeptScoped = !useProjectAccess().projectsCompanyWide;
  const { data: profileRes } = useGetMyProfileQuery(undefined, { skip: !isOpen || !isDeptScoped });
  const userDeptId = profileRes?.data?.departmentId?._id || profileRes?.data?.departmentId || '';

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
    // The discard confirm handles its own Escape; ignore the dialog's copy of it
    if (isSubmitting || isDiscardOpen) return;
    if (isDirty) {
      setIsDiscardOpen(true);
      return;
    }
    onClose();
  };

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
    e?.preventDefault();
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
    if (!showFinancials) {
      delete payload.billingType;
      delete payload.currency;
      delete payload.hourlyBillingRatePaisa;
      delete payload.budgetPaisa;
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

  const deptLocked = isDeptScoped && Boolean(userDeptId);
  const dirty = (setter) => (e) => {
    setter(e.target.value);
    setIsDirty(true);
  };

  return (
    <>
      <Dialog width="max-w-4xl" height="h-[85vh]"
        open={isOpen}
        onClose={handleRequestClose}
        busy={isSubmitting}
       
       
        icon={Briefcase}
        title={isEditing ? 'Edit project' : 'New project'}
        subtitle={isEditing ? project.code || project.name : 'Client, team, schedule and budget for a new project'}
        footer={
          <>
            <span className="me-auto hidden truncate text-xs text-slate-500 sm:inline dark:text-slate-400">
              {selectedClient ? selectedClient.companyName : 'No client'}
              {showFinancials && ` · ${currencyMeta.code}`}
              {!isEditing && ` · ${selectedMembers.length} member${selectedMembers.length === 1 ? '' : 's'}`}
            </span>
            <button type="button" onClick={handleRequestClose} disabled={isSubmitting} className={btn.quiet}>
              Cancel
            </button>
            <button type="submit" form="project-form" disabled={isSubmitting} className={btn.primary}>
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isUploadingFiles ? 'Uploading attachments…' : isEditing ? 'Save changes' : 'Create project'}
            </button>
          </>
        }
      >
        <form id="project-form" onSubmit={handleSubmit} className="space-y-7">
          {/* Basics */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>Basics</h3>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name" htmlFor="prj-name" error={errors.name}>
                <input
                  id="prj-name"
                  type="text"
                  placeholder="e.g. ERP cloud migration"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setIsDirty(true);
                    if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                  }}
                  className={inputCls}
                />
              </Field>
              <Field label="Code" optional={!isEditing} htmlFor="prj-code" hint={isEditing ? 'The code cannot be changed' : 'Generated if left empty'}>
                <div className="relative">
                  <Hash className={searchIcon} />
                  <input
                    id="prj-code"
                    type="text"
                    disabled={isEditing}
                    placeholder={isEditing ? 'PRJ-CODE' : 'Auto (e.g. PRJ-2026-001)'}
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setIsDirty(true);
                    }}
                    className={`${inputDisabled} pl-9 font-mono uppercase`}
                  />
                </div>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Status" htmlFor="prj-status">
                <Select id="prj-status" value={status} onChange={dirty(setStatus)} className={inputCls}>
                  {PROJECT_STATUSES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority" htmlFor="prj-priority">
                <Select id="prj-priority" value={priority} onChange={dirty(setPriority)} className={inputCls}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </Field>
              <Field label="Progress" htmlFor="prj-progress">
                <Select id="prj-progress" value={progressMode} onChange={dirty(setProgressMode)} className={inputCls}>
                  <option value="auto">Automatic, from tasks</option>
                  <option value="manual">Set manually</option>
                </Select>
              </Field>
            </div>
            <Field label="Description" optional htmlFor="prj-desc">
              <textarea
                id="prj-desc"
                rows={2}
                placeholder="Objectives, deliverables and scope"
                value={description}
                onChange={dirty(setDescription)}
                className={textareaCls}
              />
            </Field>
          </section>

          {/* Client */}
          <section className="space-y-3">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Building2 className="h-4 w-4 text-slate-400" /> Client
              </h3>
              {selectedClient && !isClientPickerOpen && (
                <button type="button" onClick={() => setIsClientPickerOpen(true)} className={linkBtn}>
                  Change client
                </button>
              )}
            </div>

            {selectedClient && (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-[#00C471]/30 dark:bg-[#00C471]/10">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{selectedClient.companyName}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:bg-[#0A110D] dark:text-emerald-300">
                      {selectedClient.currency || 'PKR'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    {selectedClient.name} · {selectedClient.email}
                    {selectedClient.phone ? ` · ${selectedClient.phone}` : ''}
                  </p>
                  {selectedClient.address && <p className="truncate text-xs text-slate-600 dark:text-slate-300">{selectedClient.address}</p>}
                </div>
                <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-label="Selected" />
              </div>
            )}

            {isClientPickerOpen && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className={searchIcon} />
                  <input
                    type="text"
                    aria-label="Search clients"
                    placeholder="Search by company, contact, email or currency"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    className={`${inputCls} pl-9`}
                  />
                </div>

                {isClientsLoading ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">Loading clients…</div>
                ) : isClientsError ? (
                  <div className={errorBox}>
                    <span className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4" /> Could not load clients.
                    </span>
                    <button type="button" onClick={refetchClients} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer">
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  </div>
                ) : filteredClients.length === 0 ? (
                  <div className={emptyBox}>No matching clients.</div>
                ) : (
                  <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredClients.map((cli) => (
                      <button key={cli._id} type="button" aria-pressed={cli._id === clientId} onClick={() => handleSelectClient(cli)} className={pickCard(cli._id === clientId)}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{cli.companyName}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:bg-white/5 dark:text-slate-300">
                            {cli.currency || 'PKR'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {cli.name} · {cli.email}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {errors.clientId && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {errors.clientId}
              </p>
            )}
          </section>

          {/* Ownership */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Users className="h-4 w-4 text-slate-400" /> Department and ownership
              </h3>
            </div>

            <Field
              label="Department"
              htmlFor="prj-dept"
              error={errors.departmentId}
              hint={deptLocked ? 'You can only create projects in your own department' : undefined}
            >
              <Select
                id="prj-dept"
                disabled={deptLocked}
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setTeamId('');
                  setIsDirty(true);
                  if (errors.departmentId) setErrors((p) => ({ ...p, departmentId: undefined }));
                }}
                className={inputDisabled}
              >
                <option value="">Choose a department</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name} {d.code ? `(${d.code})` : ''}
                  </option>
                ))}
              </Select>
            </Field>

            {/* Project manager */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Project manager</span>
                {selectedManagerEmp && !isManagerPickerOpen && (
                  <button type="button" onClick={() => setIsManagerPickerOpen(true)} className={linkBtn}>
                    Change manager
                  </button>
                )}
              </div>

              {selectedManagerEmp && (
                <EmployeeOptionCard
                  emp={selectedManagerEmp}
                  selected
                  isLeader
                  leaderLabel="Project manager"
                  rightSlot={<Check className="h-4 w-4 text-emerald-700 dark:text-emerald-300" aria-label="Selected" />}
                />
              )}

              {isManagerPickerOpen && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className={searchIcon} />
                    <input
                      type="text"
                      aria-label="Search managers"
                      placeholder="Search by name, employee ID, designation or department"
                      value={managerSearch}
                      onChange={(e) => setManagerSearch(e.target.value)}
                      className={`${inputCls} pl-9`}
                    />
                  </div>

                  {isEmployeesLoading ? (
                    <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">Loading employees…</div>
                  ) : isEmployeesError ? (
                    <div className={errorBox}>
                      <span className="flex items-center gap-2">
                        <AlertCircle className="h-4 w-4" /> Could not load employees.
                      </span>
                      <button type="button" onClick={refetchEmployees} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer">
                        <RefreshCw className="h-3 w-3" /> Retry
                      </button>
                    </div>
                  ) : filteredManagers.length === 0 ? (
                    <div className={emptyBox}>No employees with an active user account match.</div>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {filteredManagers.slice(0, 25).map((emp) => {
                        const isSelected = (emp.userId?._id || emp.userId) === managerId;
                        return (
                          <EmployeeOptionCard
                            key={emp._id}
                            emp={emp}
                            selected={isSelected}
                            onClick={() => handleSelectManager(emp)}
                            rightSlot={
                              <span
                                className={cn(
                                  'rounded-md px-2.5 py-1 text-[11px] font-semibold',
                                  isSelected ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'
                                )}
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
              {errors.managerId && (
                <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                  {errors.managerId}
                </p>
              )}
            </div>

            {/* Team */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Team <span className="font-normal text-slate-400">(optional)</span>
                </span>
                {selectedTeam && (
                  <button
                    type="button"
                    onClick={() => {
                      setTeamId('');
                      setIsDirty(true);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 cursor-pointer"
                  >
                    Clear team
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className={searchIcon} />
                <input
                  type="text"
                  aria-label="Search teams"
                  placeholder="Search by team name, code or leader"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  className={`${inputCls} pl-9`}
                />
              </div>

              {isTeamsLoading ? (
                <div className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">Loading teams…</div>
              ) : isTeamsError ? (
                <div className={errorBox}>
                  <span>Could not load teams.</span>
                  <button type="button" onClick={refetchTeams} className="inline-flex items-center gap-1 font-semibold underline cursor-pointer">
                    <RefreshCw className="h-3 w-3" /> Retry
                  </button>
                </div>
              ) : filteredTeams.length === 0 ? (
                <div className={emptyBox}>
                  No active teams{departmentId ? ' in this department' : ''}.{!isEditing && ' You can still add individual members below.'}
                </div>
              ) : (
                <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {filteredTeams.map((t) => {
                    const isSelected = t._id === teamId;
                    return (
                      <button
                        key={t._id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setTeamId(isSelected ? '' : t._id);
                          setIsDirty(true);
                        }}
                        className={pickCard(isSelected)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{t.name}</span>
                          <StatusBadge status={t.status || 'active'} />
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{t.code}</span>
                          {t.leaderId?.name && (
                            <span className="inline-flex items-center gap-1">
                              <Crown className="h-3 w-3 text-amber-500" /> {t.leaderId.name}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {t.members?.length || 0}
                          </span>
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Members (create only) */}
          {!isEditing && (
            <section className="space-y-3">
              <div className={sectionHead}>
                <h3 className={sectionTitle}>
                  Members <span className="text-xs font-normal text-slate-400">(optional)</span>
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">{selectedMembers.length} selected</span>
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
                          <div className="flex items-center gap-1.5">
                            <Select
                              value={m.projectRole}
                              onChange={(e) => handleMemberRoleChange(m.employeeId, e.target.value)}
                              aria-label={`Role for ${emp.name}`}
                              className={cn(inputCls, 'h-8 w-auto px-2 text-xs')}
                            >
                              {PROJECT_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </Select>
                            <button
                              type="button"
                              onClick={() => handleToggleMember(m.employeeId)}
                              aria-label={`Remove ${emp.name}`}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        }
                      />
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="relative sm:col-span-2">
                  <Search className={searchIcon} />
                  <input
                    type="text"
                    aria-label="Search employees"
                    placeholder="Search by name, employee ID, designation or department"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    className={`${inputCls} pl-9`}
                  />
                </div>
                <Select aria-label="Filter by role" value={memberRoleFilter} onChange={(e) => setMemberRoleFilter(e.target.value)} className={inputCls}>
                  <option value="">All roles</option>
                  {availableRoleFilters.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </Select>
              </div>

              {filteredMembers.length === 0 ? (
                <div className={emptyBox}>No matching employees.</div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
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
                            className={cn(
                              'flex h-5 w-5 items-center justify-center rounded-md border',
                              isSelected ? 'border-[#00C471] bg-[#00C471] text-white' : 'border-slate-300 dark:border-slate-600'
                            )}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                          </span>
                        }
                      />
                    );
                  })}
                  {filteredMembers.length > memberVisibleLimit && (
                    <button type="button" onClick={() => setMemberVisibleLimit((v) => v + 20)} className={cn(linkBtn, 'w-full py-2')}>
                      Show more ({filteredMembers.length - memberVisibleLimit} remaining)
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Schedule */}
          <section className="space-y-4">
            <div className={sectionHead}>
              <h3 className={sectionTitle}>
                <Calendar className="h-4 w-4 text-slate-400" /> Schedule
              </h3>
              {durationLabel && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3 w-3" /> {durationLabel}
                </span>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Start date" htmlFor="prj-start">
                <input
                  id="prj-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStartDate(val);
                    setIsDirty(true);
                    validateDates(val, endDate);
                  }}
                  className={inputCls}
                />
              </Field>
              <Field label="End date" htmlFor="prj-end" error={errors.endDate}>
                <input
                  id="prj-end"
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEndDate(val);
                    setIsDirty(true);
                    validateDates(startDate, val);
                  }}
                  className={inputCls}
                />
              </Field>
            </div>
          </section>

          {/* Budget (hidden, and not sent, when the API withheld financials) */}
          {showFinancials && (
            <section className="space-y-4">
              <div className={sectionHead}>
                <h3 className={sectionTitle}>
                  <Wallet className="h-4 w-4 text-slate-400" /> Billing and budget
                </h3>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {currencyMeta.code} ({currencyMeta.symbol})
                </span>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Billing" htmlFor="prj-billing">
                  <Select id="prj-billing" value={billingType} onChange={dirty(setBillingType)} className={inputCls}>
                    <option value="hourly">Hourly rate</option>
                    <option value="fixed">Fixed price</option>
                    <option value="non_billable">Internal, not billable</option>
                  </Select>
                </Field>
                <Field label="Currency" htmlFor="prj-currency">
                  <Select
                    id="prj-currency"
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
                  </Select>
                </Field>
                <Field
                  label={`Hourly rate (${currencyMeta.code} / hr)`}
                  htmlFor="prj-rate"
                  error={errors.hourlyRate}
                  hint={billingType === 'non_billable' ? 'Not used for internal projects' : undefined}
                >
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500">{currencyMeta.symbol}</span>
                    <input
                      id="prj-rate"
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
                      className={`${inputDisabled} pl-11 tabular-nums`}
                    />
                  </div>
                </Field>
                <Field label={`Budget (${currencyMeta.code})`} htmlFor="prj-budget" error={errors.budget}>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-slate-500">{currencyMeta.symbol}</span>
                    <input
                      id="prj-budget"
                      type="number"
                      min="0"
                      step="100"
                      value={budget}
                      onChange={(e) => {
                        setBudget(e.target.value);
                        setIsDirty(true);
                        if (errors.budget) setErrors((p) => ({ ...p, budget: undefined }));
                      }}
                      className={`${inputCls} pl-11 tabular-nums`}
                    />
                  </div>
                </Field>
              </div>
            </section>
          )}

          {/* Attachments (create only, permission gated) */}
          {!isEditing && canUploadAttachments && (
            <section className="space-y-3">
              <div className={sectionHead}>
                <h3 className={sectionTitle}>
                  <Paperclip className="h-4 w-4 text-slate-400" /> Attachments <span className="text-xs font-normal text-slate-400">(optional)</span>
                </h3>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleAddFiles(e.dataTransfer.files);
                }}
                className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-200 bg-white p-5 transition-colors hover:border-[#00C471] dark:border-[#1A3125] dark:bg-[#0A110D] cursor-pointer"
              >
                <UploadCloud className="mb-1.5 h-6 w-6 text-slate-400" />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Click or drop files: scope of work, contracts, briefs</span>
                <span className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">PDF, Office, images, CSV or ZIP, up to 25 MB each</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />

              {queuedFiles.length > 0 && (
                <ul className="space-y-1.5">
                  {queuedFiles.map((file, idx) => (
                    <li
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-[#1A3125] dark:bg-[#0A110D]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">{file.name}</span>
                        <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{formatFileSize(file.size)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label={`Remove ${file.name}`}
                        className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </form>
      </Dialog>

      <ConfirmDialog
        isOpen={isDiscardOpen}
        onClose={() => setIsDiscardOpen(false)}
        onConfirm={() => {
          setIsDiscardOpen(false);
          setIsDirty(false);
          onClose();
        }}
        title="Discard project changes?"
        message="Your unsaved changes to this project will be lost."
        confirmText="Discard"
        cancelText="Keep editing"
        isDestructive
      />
    </>
  );
};
