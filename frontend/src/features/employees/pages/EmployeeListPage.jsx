/**
 * @file EmployeeListPage.jsx
 * @description Enterprise Scoped Employee Directory & Faceted Management.
 * 
 * SPECIFICATION & INTEGRITY:
 * - Module: M3 Employee Management (BUILD-GUIDE Section 8 · Rows 3.4, 3.8, 3.14)
 * - Layer: Frontend Page Component (DataTable, Card Grid, Faceted Filters, Status Badges)
 * - Dual View: Table View & Card Grid View with localStorage persistence
 * - Triple Status Buckets: Active Workforce, Inactive / Suspended, Archive Bucket
 * - Permissions: Guarded by CASL <Can> for Add, Edit, Delete, Export, and Status Change.
 */

import React, { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  UserPlus,
  Users,
  Search,
  Eye,
  Edit,
  Trash2,
  FileSpreadsheet,
  Building2,
  UploadCloud,
  KeyRound,
  RefreshCw,
  X,
  RotateCcw,
  Archive,
  AlertTriangle,
  LayoutList,
  LayoutGrid,
  UserX,
  ShieldAlert,
  CreditCard
} from 'lucide-react';

import {
  useGetEmployeesQuery,
  useDeleteEmployeeMutation,
  useRestoreEmployeeMutation,
  usePermanentDeleteEmployeeMutation
} from '../employeesApi.js';
import { useAdminResetPasswordMutation } from '../../auth/authApi.js';
import { useGetDepartmentsQuery, useGetDesignationsQuery } from '../../departments/departmentsApi.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { DataTable } from '../../../components/common/DataTable.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { RoleBadge } from '../../../components/common/RoleBadge.jsx';
import { DesignationBadge } from '../../../components/common/DesignationBadge.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { EmployeeCard } from '../components/EmployeeCard.jsx';
import { EmployeeDetailModal } from '../components/EmployeeDetailModal.jsx';
import { StatusChangeModal } from '../components/StatusChangeModal.jsx';
import { EmployeeIdCardModal } from '../components/EmployeeIdCardModal.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

export default function EmployeeListPage() {
  const navigate = useNavigate();

  // Dual View Mode ('table' | 'grid') with persistent storage
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('hrm_employee_view_mode') || 'table';
    } catch {
      return 'table';
    }
  });

  const handleViewModeToggle = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('hrm_employee_view_mode', mode);
    } catch {
      // Storage unavailable fallback
    }
  };

  // Bucket (tab) and page live in the URL (?tab=archived&page=2) so Back from a profile
  // returns to the same tab and page instead of resetting to Active / page 1
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab = ['active', 'inactive', 'archived'].includes(tabParam) ? tabParam : 'active';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const setActiveTab = (tab) =>
    setSearchParams((p) => {
      p.set('tab', tab);
      p.delete('page');
      return p;
    }, { replace: true });
  const setPage = (value) =>
    setSearchParams((p) => {
      const current = Math.max(1, parseInt(p.get('page') || '1', 10) || 1);
      const next = typeof value === 'function' ? value(current) : value;
      if (next > 1) p.set('page', String(next));
      else p.delete('page');
      return p;
    }, { replace: true });

  // Filters & Search state
  const [search, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedDesig, setSelectedDesig] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const limit = 12;

  // Detail Modal & Action States
  const [selectedDetailEmployee, setSelectedDetailEmployee] = useState(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState(null);
  const [resetTargetEmployee, setResetTargetEmployee] = useState(null);
  const [idCardTargetEmployee, setIdCardTargetEmployee] = useState(null);

  const { token, isSuperAdmin } = useAuth();
  const [isExporting, setIsExporting] = useState(false);

  // Queries
  const { data: deptData } = useGetDepartmentsQuery({ limit: 100 });
  const { data: desigData } = useGetDesignationsQuery({ limit: 100 });

  // Compute query status filter based on active bucket
  const queryStatus = useMemo(() => {
    if (selectedStatus) return selectedStatus;
    if (activeTab === 'active') return '(Active|Probation|Notice)';
    if (activeTab === 'inactive') return '(Suspended|Terminated|Resigned)';
    return undefined;
  }, [activeTab, selectedStatus]);

  const { data: empData, isLoading, isFetching, refetch } = useGetEmployeesQuery({
    page,
    limit,
    search: search.trim() || undefined,
    departmentId: selectedDept || undefined,
    designationId: selectedDesig || undefined,
    status: queryStatus,
    archived: activeTab === 'archived' ? 'true' : undefined
  });

  // Live Counter Queries for Triple Buckets
  const { data: activeCountData } = useGetEmployeesQuery({
    limit: 1,
    archived: 'false',
    status: '(Active|Probation|Notice)'
  });
  const { data: inactiveCountData } = useGetEmployeesQuery({
    limit: 1,
    archived: 'false',
    status: '(Suspended|Terminated|Resigned)'
  });
  const { data: archivedCountData } = useGetEmployeesQuery({
    limit: 1,
    archived: 'true'
  });

  const activeCount = activeCountData?.data?.total ?? (activeTab === 'active' ? empData?.data?.total || 0 : 0);
  const inactiveCount = inactiveCountData?.data?.total ?? (activeTab === 'inactive' ? empData?.data?.total || 0 : 0);
  const archivedCount = archivedCountData?.data?.total ?? (activeTab === 'archived' ? empData?.data?.total || 0 : 0);

  const hasActiveFilters = Boolean(search || selectedDept || selectedDesig || selectedStatus);

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setSelectedStatus('');
  };

  const handleSearchChange = (val) => {
    setSearchTerm(val);
    setPage(1);
  };

  const handleStatusChange = (val) => {
    setSelectedStatus(val);
    setPage(1);
  };

  const handleDeptChange = (val) => {
    setSelectedDept(val);
    setPage(1);
  };

  const handleDesigChange = (val) => {
    setSelectedDesig(val);
    setPage(1);
  };

  // Manual data reload handler
  const handleRefresh = async () => {
    try {
      const res = await refetch();
      if (res?.error) {
        toast.error('Failed to reload employees');
      } else {
        toast.success(
          activeTab === 'archived'
            ? 'Archive bucket reloaded successfully'
            : activeTab === 'inactive'
            ? 'Inactive records reloaded successfully'
            : 'Employee directory reloaded successfully'
        );
      }
    } catch {
      toast.error('Network error while reloading');
    }
  };

  const gradeStyles = {
    Executive: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300/80 dark:border-amber-500/30',
    Lead: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-300/80 dark:border-purple-500/30',
    Senior: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-300/80 dark:border-blue-500/30',
    Mid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-500/30',
    Junior: 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-300/80 dark:border-slate-700'
  };

  const [deleteEmployee, { isLoading: isDeleting }] = useDeleteEmployeeMutation();
  const [restoreEmployee, { isLoading: isRestoring }] = useRestoreEmployeeMutation();
  const [permanentDeleteEmployee, { isLoading: isPermanentDeleting }] = usePermanentDeleteEmployeeMutation();
  const [adminResetPassword, { isLoading: isResettingPassword }] = useAdminResetPasswordMutation();

  const departments = deptData?.data || [];
  const designations = desigData?.data || [];

  // The API already excludes the Super Admin record; filtering here again made the page show
  // fewer rows than "total" and hardcoded personal emails in the bundle
  const employees = empData?.data?.items || [];
  const total = empData?.data?.total || 0;
  const totalPages = empData?.data?.totalPages || 1;

  const handleExport = async () => {
    try {
      setIsExporting(true);
      const queryParams = new URLSearchParams();
      // Export exactly what the current tab + filters show
      if (selectedDept) queryParams.append('departmentId', selectedDept);
      if (selectedDesig) queryParams.append('designationId', selectedDesig);
      if (queryStatus) queryParams.append('status', queryStatus);
      if (activeTab === 'archived') queryParams.append('archived', 'true');

      const response = await fetch(`/api/v1/employees/export?${queryParams.toString()}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to export employee directory');
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `employees-directory-${new Date().toISOString().split('T')[0]}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(downloadUrl);

      toast.success('Employee directory exported successfully');
    } catch (err) {
      toast.error(err.message || 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const handleArchive = async () => {
    if (!deleteId) return;
    try {
      await deleteEmployee(deleteId).unwrap();
      toast.success('Employee moved to archive bucket successfully');
      setDeleteId(null);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to archive employee');
    }
  };

  const handleRestore = async (employee) => {
    try {
      await restoreEmployee(employee._id).unwrap();
      toast.success(`Employee '${employee.name}' restored to active workforce successfully.`);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to restore employee from archive');
    }
  };

  const handlePermanentDelete = async () => {
    if (!permanentDeleteTarget) return;
    try {
      await permanentDeleteEmployee(permanentDeleteTarget._id).unwrap();
      toast.success(`Employee '${permanentDeleteTarget.name}' permanently deleted.`);
      setPermanentDeleteTarget(null);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to permanently delete employee');
    }
  };

  const handleListAdminReset = async () => {
    if (!resetTargetEmployee) return;
    const targetUserId =
      resetTargetEmployee.userId?._id ||
      (typeof resetTargetEmployee.userId === 'string'
        ? resetTargetEmployee.userId
        : null);

    if (!targetUserId) {
      toast.error('No linked user account found for this employee.');
      setResetTargetEmployee(null);
      return;
    }

    try {
      const response = await adminResetPassword(targetUserId).unwrap();
      toast.success(
        response?.message || 'Temporary password generated and emailed to employee successfully.'
      );
    } catch (err) {
      toast.error(
        err?.data?.message || err?.error || 'Failed to trigger emergency password reset.'
      );
    } finally {
      setResetTargetEmployee(null);
    }
  };

  // DataTable Column Definitions
  const columns = [
    {
      key: 'employeeCode',
      header: 'Employee Code',
      width: 130,
      className: 'whitespace-nowrap',
      render: (row) => (
        <span className="inline-block font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#0A110D] px-2 py-0.5 rounded-md border border-slate-200 dark:border-[#1A3125]">
          {row.employeeCode || '—'}
        </span>
      )
    },
    {
      key: 'name',
      header: 'Employee',
      render: (row) => (
        <div className="flex items-center gap-3 max-w-[280px]">
          <PersonAvatar name={row.name} src={row.avatar} size="md" />
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100 truncate" title={row.name}>
              {row.name}
            </span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate" title={row.email || ''}>
              {row.email || '—'}
            </span>
          </div>
        </div>
      )
    },
    {
      key: 'departmentId',
      header: 'Department',
      width: 180,
      render: (row) => (
        <span className="block max-w-[180px] truncate text-xs text-slate-700 dark:text-slate-300" title={row.departmentId?.name || ''}>
          {row.departmentId?.name || <span className="text-slate-400 italic">Unassigned</span>}
        </span>
      )
    },
    {
      key: 'designationId',
      header: 'Designation & Role',
      width: 220,
      render: (row) => {
        const role = (row.userId?.roles || [])[0] || null;
        return (
          <div className="flex flex-col items-start gap-1 max-w-[220px]">
            <DesignationBadge designation={row.designationId} />
            <div className="flex items-center gap-1.5">
              {role && <RoleBadge role={role} size="sm" />}
              {row.designationId?.grade && (
                <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ${gradeStyles[row.designationId.grade] || gradeStyles.Mid}`}>
                  {row.designationId.grade}
                </span>
              )}
            </div>
          </div>
        );
      }
    },
    {
      key: 'shiftId',
      header: 'Shift',
      width: 150,
      className: 'whitespace-nowrap',
      render: (row) =>
        row.shiftId ? (
          <div className="leading-tight">
            <span className="block text-xs text-slate-700 dark:text-slate-300 truncate max-w-[150px]" title={row.shiftId.name}>
              {row.shiftId.name}
            </span>
            <span className="block font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {row.shiftId.startTime}–{row.shiftId.endTime}
            </span>
          </div>
        ) : (
          // No shift on record: say so instead of implying a "General Shift" assignment
          <span className="text-xs text-slate-400 italic">Not assigned</span>
        )
    },
    {
      key: 'status',
      header: 'Status',
      width: 120,
      className: 'whitespace-nowrap',
      render: (row) => <StatusBadge status={row.status} />
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      width: 200,
      className: 'whitespace-nowrap',
      render: (row) => {
        const isRowSuperAdmin = row.employeeCode === 'EMP-000';
        if (isRowSuperAdmin && !isSuperAdmin) {
          return null;
        }

        if (activeTab === 'archived') {
          return (
            <div className="flex items-center gap-1.5 justify-end" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setSelectedDetailEmployee(row)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#15241C] transition-colors cursor-pointer"
                title="View Archived Inspection Sheet"
              >
                <Eye className="w-4 h-4" />
              </button>

              <Can I="employee.delete" a="Employee">
                <button
                  type="button"
                  onClick={() => handleRestore(row)}
                  disabled={isRestoring}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-200 dark:border-emerald-800 transition-all cursor-pointer shadow-2xs"
                  title="Revert employee from archive back to active workforce"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Revert</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPermanentDeleteTarget(row)}
                  disabled={isPermanentDeleting}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/40 border border-rose-200 dark:border-rose-800 transition-all cursor-pointer shadow-2xs"
                  title="Permanently Delete Employee"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </Can>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-1 justify-end" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setSelectedDetailEmployee(row)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#15241C] transition-colors cursor-pointer"
              title="View Quick Inspection Sheet"
            >
              <Eye className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIdCardTargetEmployee(row)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#00C471] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
              title="View & Print Official Credential ID Card"
            >
              <CreditCard className="w-4 h-4" />
            </button>

            <Can I="employee.edit" a="Employee">
              <button
                type="button"
                onClick={() => setStatusChangeTarget(row)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                title="Change Lifecycle Status"
              >
                <ShieldAlert className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => navigate(`/employees/${row._id}/edit`)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                title="Edit Profile"
              >
                <Edit className="w-4 h-4" />
              </button>
            </Can>

            <Can I="user.manage" a="User">
              {row.userId && !isRowSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setResetTargetEmployee(row)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                  title="Reset Employee Password"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
              )}
            </Can>

            <Can I="employee.delete" a="Employee">
              {!isRowSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setDeleteId(row._id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="Archive Employee"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </Can>
          </div>
        );
      }
    }
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        description="Manage personnel profiles, organizational assignments, and workforce records."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {/* View Switcher Controls */}
            <div className="inline-flex p-1 bg-slate-100 dark:bg-[#0A110D] rounded-xl border border-slate-200 dark:border-[#1A3125]">
              <button
                type="button"
                onClick={() => handleViewModeToggle('table')}
                className={cn(
                  'p-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold',
                  viewMode === 'table'
                    ? 'bg-white dark:bg-[#111D17] text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                )}
                title="Table View"
              >
                <LayoutList className="w-4 h-4" />
                <span className="hidden sm:inline">Table</span>
              </button>
              <button
                type="button"
                onClick={() => handleViewModeToggle('grid')}
                className={cn(
                  'p-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 text-xs font-semibold',
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-[#111D17] text-emerald-600 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
                )}
                title="Card Grid View"
              >
                <LayoutGrid className="w-4 h-4" />
                <span className="hidden sm:inline">Cards</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isFetching}
              title="Reload employee directory from database"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#15241C] shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-[#00C471]' : 'text-slate-400'}`} />
              <span className="hidden md:inline">{isFetching ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            <Can I="report.export" a="Report">
              <button
                type="button"
                onClick={handleExport}
                disabled={isExporting}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] hover:bg-slate-50 dark:hover:bg-[#15241C] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">{isExporting ? 'Exporting...' : 'Export'}</span>
              </button>
            </Can>

            <Can I="employee.create" a="Employee">
              <button
                type="button"
                onClick={() => navigate('/employees/import')}
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] hover:bg-slate-50 dark:hover:bg-[#15241C] text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <UploadCloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Bulk Ingest</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/employees/new')}
                className="px-4 py-2.5 rounded-xl bg-[#00C471] hover:bg-[#00ad64] text-white text-xs font-semibold flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Onboard Employee</span>
              </button>
            </Can>
          </div>
        }
      />

      {/* Triple Bucket View Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-[#1A3125] pb-3 overflow-x-auto">
        <button
          type="button"
          onClick={() => handleTabChange('active')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
            activeTab === 'active'
              ? 'bg-[#00C471] text-white shadow-[0_2px_10px_rgba(0,196,113,0.25)]'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
          )}
        >
          <Users className="w-4 h-4" />
          <span>Active Workforce</span>
          <span
            className={cn(
              'ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono',
              activeTab === 'active' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            )}
          >
            {activeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('inactive')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
            activeTab === 'inactive'
              ? 'bg-rose-600 text-white shadow-[0_2px_10px_rgba(225,29,72,0.3)]'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
          )}
        >
          <UserX className="w-4 h-4" />
          <span>Inactive / Suspended</span>
          <span
            className={cn(
              'ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono',
              activeTab === 'inactive' ? 'bg-white/20 text-white' : 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30'
            )}
          >
            {inactiveCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('archived')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
            activeTab === 'archived'
              ? 'bg-amber-600 text-white shadow-[0_2px_10px_rgba(217,119,6,0.3)]'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
          )}
        >
          <Archive className="w-4 h-4" />
          <span>Archive Bucket</span>
          <span
            className={cn(
              'ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono',
              activeTab === 'archived' ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
            )}
          >
            {archivedCount}
          </span>
        </button>
      </div>

      {/* Archive Bucket Notice */}
      {activeTab === 'archived' && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-900 dark:text-white">Employee Archive Bucket</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              These employee accounts are currently soft-deleted and their system logins deactivated. You can revert an employee to restore them to the active workforce, or permanently delete them with complete record removal.
            </p>
          </div>
        </div>
      )}

      {/* Inactive Bucket Notice */}
      {activeTab === 'inactive' && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3 text-xs text-rose-800 dark:text-rose-200">
          <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-slate-900 dark:text-white">Inactive, Terminated & Suspended Workforce</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Personnel in this bucket are in non-operational states (Suspended, Terminated, or Resigned). To transition them back to active service, use the lifecycle status updater.
            </p>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-3 bg-white dark:bg-[#111D17] p-3.5 rounded-2xl border border-slate-200 dark:border-[#1A3125] shadow-xs">
        <div className="relative w-full xl:w-72 xl:shrink-0">
          <Search className="pointer-events-none w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by code, name, email..."
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="w-full h-9 text-xs pl-9 pr-8 rounded-xl bg-slate-50 dark:bg-[#0A110D] border border-slate-200 dark:border-[#1A3125] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/25 focus:border-[#00C471] transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:flex-1 xl:justify-end">
          {/* Quick Status Filter Pills (Context Aware) */}
          <div className="inline-flex items-center h-9 p-1 shrink-0 bg-slate-100 dark:bg-[#0A110D] rounded-xl border border-slate-200 dark:border-[#1A3125]">
            <button
              type="button"
              onClick={() => handleStatusChange('')}
              className={cn(
                'h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
                selectedStatus === ''
                  ? 'bg-[#00C471] text-white shadow-sm font-semibold'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              )}
            >
              All in Bucket
            </button>
            {activeTab === 'active' && (
              <>
                {['Active', 'Probation', 'Notice'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleStatusChange(st)}
                    className={cn(
                      'h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
                      selectedStatus === st
                        ? 'bg-[#00C471] text-white shadow-sm font-semibold'
                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    )}
                  >
                    {st}
                  </button>
                ))}
              </>
            )}
            {activeTab === 'inactive' && (
              <>
                {['Suspended', 'Terminated', 'Resigned'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleStatusChange(st)}
                    className={cn(
                      'h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer',
                      selectedStatus === st
                        ? 'bg-[#00C471] text-white shadow-sm font-semibold'
                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    )}
                  >
                    {st}
                  </button>
                ))}
              </>
            )}
          </div>

          {/* Department Filter Dropdown */}
          <div className="relative">
            <Select
              value={selectedDept}
              onChange={(e) => handleDeptChange(e.target.value)}
              className="h-9 w-44 truncate text-xs pl-3 pr-8 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-slate-50 dark:bg-[#0A110D] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00C471]/25 focus:border-[#00C471] cursor-pointer transition-all"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept._id} value={dept._id}>
                  {dept.name} {typeof dept.headcount === 'number' ? `(${dept.headcount})` : ''}
                </option>
              ))}
            </Select>
          </div>

          {/* Designation Filter Dropdown */}
          <div className="relative">
            <Select
              value={selectedDesig}
              onChange={(e) => handleDesigChange(e.target.value)}
              className="h-9 w-44 truncate text-xs pl-3 pr-8 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-slate-50 dark:bg-[#0A110D] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00C471]/25 focus:border-[#00C471] cursor-pointer transition-all"
            >
              <option value="">All Designations</option>
              {designations.map((desig) => (
                <option key={desig._id} value={desig._id}>
                  {desig.title} {desig.grade ? `(${desig.grade})` : ''}
                </option>
              ))}
            </Select>
          </div>

          {/* Always occupies its slot (hidden when unused) so applying a filter never shifts the toolbar */}
          <button
            type="button"
            onClick={() => {
              handleSearchChange('');
              handleDeptChange('');
              handleDesigChange('');
              handleStatusChange('');
            }}
            disabled={!hasActiveFilters}
            aria-hidden={!hasActiveFilters}
            tabIndex={hasActiveFilters ? 0 : -1}
            className={cn(
              'h-9 px-3 shrink-0 flex items-center gap-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer',
              !hasActiveFilters && 'invisible'
            )}
            title="Reset all filters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Dual View Rendering: Data Table or Card Grid */}
      {viewMode === 'table' ? (
        <DataTable
          columns={columns}
          minWidth={1080}
          data={employees}
          isLoading={isLoading}
          showSearch={false}
          onRowClick={(row) => setSelectedDetailEmployee(row)}
          emptyIcon={Users}
          emptyTitle={
            activeTab === 'archived'
              ? 'Archive Bucket Is Empty'
              : activeTab === 'inactive'
              ? 'No Inactive or Suspended Personnel Found'
              : selectedStatus
              ? `No ${selectedStatus} Employees Found`
              : selectedDept
              ? 'No Employees in Selected Department'
              : selectedDesig
              ? 'No Employees with Selected Designation'
              : search
              ? `No Employees Matching "${search}"`
              : 'No Employees Found'
          }
          emptyDescription={
            activeTab === 'archived'
              ? 'There are currently no soft-deleted or archived employees in the system.'
              : activeTab === 'inactive'
              ? 'All workforce members are currently in good operational standing.'
              : (selectedStatus || selectedDept || selectedDesig || search)
              ? 'Try adjusting your filters or search terms.'
              : 'Get started by onboarding your first team member to the organization.'
          }
          emptyAction={
            (selectedStatus || selectedDept || selectedDesig || search) ? {
              label: 'Clear All Filters',
              icon: RotateCcw,
              onClick: () => {
                handleSearchChange('');
                handleDeptChange('');
                handleDesigChange('');
                handleStatusChange('');
              }
            } : undefined
          }
          pagination={{
            page,
            limit,
            totalPages,
            totalDocs: total,
            onPageChange: (newPage) => setPage(newPage),
            searchControlled: true
          }}
        />
      ) : (
        <div className="space-y-6">
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[...Array(8)].map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 rounded-2xl bg-slate-100 dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125] animate-pulse"
                />
              ))}
            </div>
          ) : employees.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-white dark:bg-[#111D17] border border-slate-200 dark:border-[#1A3125]">
              <Users className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {activeTab === 'archived'
                  ? 'Archive Bucket Is Empty'
                  : activeTab === 'inactive'
                  ? 'No Inactive Records Found'
                  : 'No Employees Match the Selected Criteria'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Try clearing or relaxing your active search and filter parameters.
              </p>
              {(search || selectedDept || selectedDesig || selectedStatus) && (
                <button
                  type="button"
                  onClick={() => {
                    handleSearchChange('');
                    handleDeptChange('');
                    handleDesigChange('');
                    handleStatusChange('');
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Clear Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {employees.map((emp) => (
                <EmployeeCard
                  key={emp._id}
                  employee={emp}
                  isArchived={activeTab === 'archived'}
                  isSuperAdmin={isSuperAdmin}
                  onViewDetails={() => setSelectedDetailEmployee(emp)}
                  onEdit={() => navigate(`/employees/${emp._id}/edit`)}
                  onArchive={() => setDeleteId(emp._id)}
                  onRestore={() => handleRestore(emp)}
                  onPermanentDelete={() => setPermanentDeleteTarget(emp)}
                  onResetPassword={() => setResetTargetEmployee(emp)}
                />
              ))}
            </div>
          )}

          {/* Grid View Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-[#1A3125]">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Showing <span className="font-semibold text-slate-700 dark:text-slate-200">{employees.length}</span> of{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">{total}</span> employees
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#15241C]"
                >
                  Previous
                </button>
                <span className="text-xs font-mono font-medium text-slate-600 dark:text-slate-400 px-2">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#15241C]"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 10-Section Employee Quick Inspection Modal */}
      <EmployeeDetailModal
        key={selectedDetailEmployee?._id || 'none'}
        isOpen={Boolean(selectedDetailEmployee)}
        employee={selectedDetailEmployee}
        onClose={() => setSelectedDetailEmployee(null)}
        isArchived={activeTab === 'archived'}
        onEdit={(emp) => {
          setSelectedDetailEmployee(null);
          navigate(`/employees/${emp._id}/edit`);
        }}
        onChangeStatus={(emp) => {
          setSelectedDetailEmployee(null);
          setStatusChangeTarget(emp);
        }}
        onResetPassword={(emp) => {
          setSelectedDetailEmployee(null);
          setResetTargetEmployee(emp);
        }}
        onArchive={(id) => {
          setSelectedDetailEmployee(null);
          setDeleteId(id);
        }}
        onRestore={(emp) => {
          setSelectedDetailEmployee(null);
          handleRestore(emp);
        }}
      />

      {/* Employee Lifecycle Status Transition Modal */}
      <StatusChangeModal
        isOpen={Boolean(statusChangeTarget)}
        employeeId={statusChangeTarget?._id}
        currentStatus={statusChangeTarget?.status}
        onClose={() => {
          setStatusChangeTarget(null);
          refetch();
        }}
      />

      {/* Confirmation Dialog for Archiving Employee */}
      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="Archive Employee Record"
        message="Are you sure you want to archive this employee? Their login account will be deactivated and they will be moved to the archive bucket. Historical payroll and attendance records will remain preserved."
        confirmText="Archive Employee"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleArchive}
        onClose={() => setDeleteId(null)}
      />

      {/* Confirmation Dialog for Permanently Deleting Employee from Archive Bucket */}
      <ConfirmDialog
        isOpen={Boolean(permanentDeleteTarget)}
        title="Permanently Delete Employee"
        message={`Are you sure you want to PERMANENTLY delete ${permanentDeleteTarget?.name} (${permanentDeleteTarget?.employeeCode})? This action cannot be undone and will permanently erase all their profile and identity records.`}
        confirmText="Permanently Delete"
        confirmVariant="danger"
        isLoading={isPermanentDeleting}
        onConfirm={handlePermanentDelete}
        onClose={() => setPermanentDeleteTarget(null)}
      />

      {/* Confirmation Dialog for Emergency Password Reset */}
      <ConfirmDialog
        isOpen={Boolean(resetTargetEmployee)}
        title="Emergency Password Reset"
        message={`Are you sure you want to trigger an emergency password reset for ${resetTargetEmployee?.name} (${resetTargetEmployee?.email})? A secure temporary password will be automatically generated and emailed to them, requiring a password change upon next login.`}
        confirmText="Generate & Email Temp Password"
        confirmVariant="primary"
        isLoading={isResettingPassword}
        onConfirm={handleListAdminReset}
        onClose={() => setResetTargetEmployee(null)}
      />

      {/* Official Employee ID Card Modal (Phase 36) */}
      <EmployeeIdCardModal
        employeeId={idCardTargetEmployee?._id}
        isOpen={Boolean(idCardTargetEmployee)}
        onClose={() => setIdCardTargetEmployee(null)}
      />
    </div>
  );
}
