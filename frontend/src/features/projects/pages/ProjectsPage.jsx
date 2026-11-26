/**
 * @file ProjectsPage.jsx
 * @description Main Projects & Clients portfolio management page with full Squad integration and lifecycle.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-03)
 * - Layer: Feature Page Component
 * - Capabilities: Active & Archive tabs, Squad attribution, Progress engine, Priority badges, Zero UI leakage.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Plus,
  Search,
  Filter,
  Users,
  Calendar,
  DollarSign,
  Edit,
  Trash2,
  UserPlus,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FolderKanban,
  Archive,
  RotateCcw,
  Shield,
  Layers,
  Flag,
  BookmarkPlus
} from 'lucide-react';
import {
  useGetProjectsQuery,
  useGetClientsQuery,
  useDeleteProjectMutation,
  useDeleteClientMutation
} from '../projectsApi.js';
import { ProjectModal } from '../components/ProjectModal.jsx';
import { ClientModal } from '../components/ClientModal.jsx';
import { ProjectMembersModal } from '../components/ProjectMembersModal.jsx';
import { ProjectTeamModal } from '../components/ProjectTeamModal.jsx';
import { ProjectArchiveModal } from '../components/ProjectArchiveModal.jsx';
import { ProjectRestoreModal } from '../components/ProjectRestoreModal.jsx';
import { ProjectMilestonesModal } from '../components/ProjectMilestonesModal.jsx';
import { SaveAsTemplateModal } from '../components/SaveAsTemplateModal.jsx';
import { ProjectFilterToolbar } from '../components/ProjectFilterToolbar.jsx';
import { GlobalSearchModal } from '../components/GlobalSearchModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { toast } from 'sonner';

export const ProjectsPage = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('projects'); // 'projects' | 'archived' | 'clients'
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', overdue: false });
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);

  // Modals state
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [isMilestonesModalOpen, setIsMilestonesModalOpen] = useState(false);
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);

  // Queries & Mutations
  const { data: projectsRes, isLoading: isProjectsLoading, isFetching: isProjectsFetching, refetch: refetchProjects } = useGetProjectsQuery({
    search: filters.search.trim() || undefined,
    status: activeTab === 'archived' ? 'archived' : (filters.status || undefined),
    priority: filters.priority || undefined,
    overdue: filters.overdue || undefined,
    limit: 100
  });

  const { data: clientsRes, isLoading: isClientsLoading, isFetching: isClientsFetching, refetch: refetchClients } = useGetClientsQuery({
    search: filters.search.trim() || undefined,
    limit: 100
  });

  const [deleteProject] = useDeleteProjectMutation();
  const [deleteClient] = useDeleteClientMutation();

  const allProjects = projectsRes?.data || [];
  // Split into active and archived if no explicit status filter
  const activeProjects = allProjects.filter((p) => p.status !== 'archived');
  const archivedProjects = allProjects.filter((p) => p.status === 'archived');
  const displayedProjects = activeTab === 'archived' ? archivedProjects : (filters.status ? allProjects : activeProjects);

  const clients = clientsRes?.data || [];

  if ((isProjectsLoading || isClientsLoading) && !projectsRes) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <ScreenSkeleton variant="table" />
      </div>
    );
  }

  const activeDeliveriesCount = activeProjects.filter((p) => p.status === 'active' || p.status === 'in_progress').length;
  const totalAllocatedMembers = activeProjects.reduce((sum, p) => sum + (p.members?.length || 0), 0);

  const handleDeleteProject = async (proj) => {
    if (!window.confirm(`Are you sure you want to delete project "${proj.name}" (${proj.code})?`)) return;
    try {
      await deleteProject(proj._id).unwrap();
      toast.success(`Project "${proj.name}" deleted successfully`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete project');
    }
  };

  const handleDeleteClient = async (cli) => {
    if (!window.confirm(`Are you sure you want to delete client "${cli.companyName}"?`)) return;
    try {
      await deleteClient(cli._id).unwrap();
      toast.success(`Client "${cli.companyName}" deleted successfully`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete client');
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
      case 'active':
      case 'in_progress':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 capitalize">{status.replace('_', ' ')}</span>;
      case 'planning':
      case 'draft':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 capitalize">{status}</span>;
      case 'on_hold':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 capitalize">On Hold</span>;
      case 'completed':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 capitalize">Completed</span>;
      case 'cancelled':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 capitalize">Cancelled</span>;
      case 'archived':
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border border-zinc-500/20 capitalize">Archived</span>;
      default:
        return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground capitalize">{status}</span>;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <FolderKanban className="h-7 w-7 text-primary" />
            Projects & Client Portfolio
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage corporate accounts, project charters, squad assignments, budgets, and automated progress.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={() => { refetchProjects(); refetchClients(); }} isFetching={isProjectsFetching || isClientsFetching} />
          <button
            onClick={() => navigate('/projects/templates')}
            className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-input bg-background hover:bg-muted transition"
            title="Standard Project & Task Templates"
          >
            <Layers className="h-4 w-4 text-emerald-500" />
            Templates
          </button>
          <Can I="project.manage">
            <button
              onClick={() => {
                setSelectedClient(null);
                setIsClientModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border border-input bg-background hover:bg-muted transition"
            >
              <Building2 className="h-4 w-4 text-muted-foreground" />
              New Client
            </button>
            <button
              onClick={() => {
                setSelectedProject(null);
                setIsProjectModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition"
            >
              <Plus className="h-4 w-4" />
              New Project
            </button>
          </Can>
        </div>
      </div>

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Briefcase className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Active Charters</p>
            <p className="text-xl font-bold text-foreground">{activeProjects.length}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Active Deliveries</p>
            <p className="text-xl font-bold text-foreground">{activeDeliveriesCount}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Corporate Clients</p>
            <p className="text-xl font-bold text-foreground">{clients.length}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-border bg-card shadow-sm flex items-center gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-purple-500/10 text-purple-600">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium">Allocated Roster</p>
            <p className="text-xl font-bold text-foreground">{totalAllocatedMembers}</p>
          </div>
        </div>
      </div>

      {/* Project Multi-Criteria Filter Toolbar */}
      {activeTab === 'projects' && (
        <ProjectFilterToolbar
          filters={filters}
          onChange={setFilters}
          onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
        />
      )}

      {/* Main Container with Tab Switcher & Search */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        {/* Navigation Tabs & Filters */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-border p-4 gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('projects')}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'projects'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              Active Projects ({activeProjects.length})
            </button>
            <button
              onClick={() => setActiveTab('archived')}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'archived'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              <Archive className="h-4 w-4" />
              Archived ({archivedProjects.length})
            </button>
            <button
              onClick={() => setActiveTab('clients')}
              className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                activeTab === 'clients'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
            >
              Clients ({clients.length})
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder={activeTab === 'clients' ? 'Search company, email...' : 'Search project name, code...'}
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                className="w-56 md:w-64 pl-9 pr-3 py-1.5 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition"
              />
            </div>

            {activeTab === 'projects' && (
              <select
                value={filters.status}
                onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
                className="px-3 py-1.5 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="in_progress">In Progress</option>
                <option value="planning">Planning</option>
                <option value="draft">Draft</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            )}
          </div>
        </div>

        {/* Tab 1 & Tab 2: Projects Table (Active or Archived) */}
        {(activeTab === 'projects' || activeTab === 'archived') && (
          <div className="overflow-x-auto">
            {isProjectsLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading projects portfolio...</div>
            ) : displayedProjects.length === 0 ? (
              <div className="p-12 text-center">
                <Briefcase className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
                <h3 className="text-sm font-medium text-foreground">
                  {activeTab === 'archived' ? 'No archived projects found' : 'No active projects found'}
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {activeTab === 'archived' ? 'Archived project records will appear here.' : 'Get started by creating a new project charter.'}
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-5 py-3">Project & Code</th>
                    <th className="px-5 py-3">Client</th>
                    <th className="px-5 py-3">Squad / Team</th>
                    <th className="px-5 py-3">Priority</th>
                    <th className="px-5 py-3">Progress</th>
                    <th className="px-5 py-3">Budget & Billing</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayedProjects.map((proj) => (
                    <tr key={proj._id} className="hover:bg-muted/40 transition-colors">
                      {/* Name & Code */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-foreground">{proj.name}</div>
                        <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">{proj.code}</div>
                      </td>

                      {/* Client & Dept */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-foreground">{proj.clientId?.companyName || 'N/A'}</div>
                        <div className="text-xs text-muted-foreground">{proj.departmentId?.name || 'Unassigned'}</div>
                      </td>

                      {/* Squad / Team */}
                      <td className="px-5 py-4">
                        {proj.teamId ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              <Shield className="h-3 w-3 text-emerald-500" />
                              {proj.teamId.name} ({proj.teamId.code})
                            </span>
                            {proj.teamId.leaderId && (
                              <div className="text-[11px] text-muted-foreground">
                                Lead: <span className="text-foreground">{proj.teamId.leaderId.name}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">None (Individual roster)</span>
                        )}
                      </td>

                      {/* Priority */}
                      <td className="px-5 py-4">
                        {getPriorityBadge(proj.priority)}
                      </td>

                      {/* Progress */}
                      <td className="px-5 py-4 min-w-[130px]">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">{proj.progress || 0}%</span>
                            <span className="text-[10px] text-muted-foreground uppercase">{proj.progressMode || 'auto'}</span>
                          </div>
                          <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(0, proj.progress || 0))}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Budget & Billing */}
                      <td className="px-5 py-4">
                        <div className="font-medium text-foreground capitalize text-xs">
                          {proj.billingType === 'hourly'
                            ? `PKR ${(proj.hourlyBillingRatePaisa / 100).toLocaleString()}/hr`
                            : proj.billingType === 'fixed'
                            ? 'Fixed Price'
                            : 'Internal Non-Billable'}
                        </div>
                        {proj.budgetPaisa > 0 && (
                          <div className="text-[11px] text-muted-foreground">
                            Budget: PKR {(proj.budgetPaisa / 100).toLocaleString()}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        {getStatusBadge(proj.status)}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Can I="project.manage">
                            {/* Project Milestones */}
                            <button
                              title="Project Milestones Roadmap"
                              onClick={() => {
                                setSelectedProject(proj);
                                setIsMilestonesModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-500 rounded-lg transition"
                            >
                              <Flag className="h-4 w-4 text-emerald-500" />
                            </button>

                            {/* Save as Template */}
                            <button
                              title="Save as Reusable Template"
                              onClick={() => {
                                setSelectedProject(proj);
                                setIsSaveTemplateOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-500 rounded-lg transition"
                            >
                              <BookmarkPlus className="h-4 w-4 text-emerald-400" />
                            </button>

                            {/* Assign Squad / Team */}
                            <button
                              title="Assign Squad / Functional Team"
                              onClick={() => {
                                setSelectedProject(proj);
                                setIsTeamModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-500 rounded-lg transition"
                            >
                              <Users className="h-4 w-4" />
                            </button>

                            {/* Assign Individual Members */}
                            <button
                              title="Assign Project Members"
                              onClick={() => {
                                setSelectedProject(proj);
                                setIsMembersModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg transition"
                            >
                              <UserPlus className="h-4 w-4 text-primary" />
                            </button>

                            {/* Edit Project */}
                            <button
                              title="Edit Project Charter"
                              onClick={() => {
                                setSelectedProject(proj);
                                setIsProjectModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg transition"
                            >
                              <Edit className="h-4 w-4" />
                            </button>

                            {/* Archive (for active) or Restore (for archived) */}
                            {proj.status === 'archived' ? (
                              <button
                                title="Restore Project"
                                onClick={() => {
                                  setSelectedProject(proj);
                                  setIsRestoreModalOpen(true);
                                }}
                                className="p-1.5 text-muted-foreground hover:bg-emerald-500/10 hover:text-emerald-500 rounded-lg transition"
                              >
                                <RotateCcw className="h-4 w-4" />
                              </button>
                            ) : (
                              <button
                                title="Archive Project"
                                onClick={() => {
                                  setSelectedProject(proj);
                                  setIsArchiveModalOpen(true);
                                }}
                                className="p-1.5 text-muted-foreground hover:bg-amber-500/10 hover:text-amber-500 rounded-lg transition"
                              >
                                <Archive className="h-4 w-4" />
                              </button>
                            )}

                            {/* Delete (Soft) */}
                            <button
                              title="Delete Project"
                              onClick={() => handleDeleteProject(proj)}
                              className="p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive rounded-lg transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </Can>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: Clients Table */}
        {activeTab === 'clients' && (
          <div className="overflow-x-auto">
            {isClientsLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading corporate clients...</div>
            ) : clients.length === 0 ? (
              <div className="p-12 text-center">
                <Building2 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
                <h3 className="text-sm font-medium text-foreground">No clients registered</h3>
                <p className="text-xs text-muted-foreground mt-1">Add client accounts to sponsor projects.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-6 py-3">Company Name</th>
                    <th className="px-6 py-3">Contact Person</th>
                    <th className="px-6 py-3">Email & Phone</th>
                    <th className="px-6 py-3">Billing Currency</th>
                    <th className="px-6 py-3">Address</th>
                    <th className="px-6 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {clients.map((cli) => (
                    <tr key={cli._id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-6 py-4 font-medium text-foreground">
                        {cli.companyName}
                      </td>
                      <td className="px-6 py-4 text-foreground">{cli.name}</td>
                      <td className="px-6 py-4">
                        <div className="text-foreground">{cli.email}</div>
                        <div className="text-xs text-muted-foreground">{cli.phone || '—'}</div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-muted text-foreground">
                          {cli.currency || 'PKR'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground text-xs">
                        {cli.address || '—'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Can I="project.manage">
                            <button
                              title="Edit Client"
                              onClick={() => {
                                setSelectedClient(cli);
                                setIsClientModalOpen(true);
                              }}
                              className="p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-lg transition"
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                            <button
                              title="Delete Client"
                              onClick={() => handleDeleteClient(cli)}
                              className="p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive rounded-lg transition"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </Can>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      <ProjectModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        project={selectedProject}
      />
      <ClientModal
        isOpen={isClientModalOpen}
        onClose={() => setIsClientModalOpen(false)}
        client={selectedClient}
      />
      <ProjectMembersModal
        isOpen={isMembersModalOpen}
        onClose={() => setIsMembersModalOpen(false)}
        project={selectedProject}
      />
      <ProjectTeamModal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        project={selectedProject}
      />
      <ProjectArchiveModal
        isOpen={isArchiveModalOpen}
        onClose={() => setIsArchiveModalOpen(false)}
        project={selectedProject}
      />
      <ProjectRestoreModal
        isOpen={isRestoreModalOpen}
        onClose={() => setIsRestoreModalOpen(false)}
        project={selectedProject}
      />
      <ProjectMilestonesModal
        isOpen={isMilestonesModalOpen}
        onClose={() => setIsMilestonesModalOpen(false)}
        project={selectedProject}
      />
      <SaveAsTemplateModal
        isOpen={isSaveTemplateOpen}
        onClose={() => setIsSaveTemplateOpen(false)}
        targetType="project"
        targetId={selectedProject?._id}
        defaultName={selectedProject?.name}
      />
      <GlobalSearchModal
        isOpen={isGlobalSearchOpen}
        onClose={() => setIsGlobalSearchOpen(false)}
      />
    </div>
  );
};
