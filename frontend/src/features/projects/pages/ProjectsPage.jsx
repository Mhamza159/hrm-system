/**
 * @file ProjectsPage.jsx
 * @description Project portfolio: headline stats, one-row filters, grid or list of projects,
 * archived projects, clients, and a detail view (deep link: ?projectId=<id>).
 * Open to anyone with project.view; the backend scopes the list (employees see their own
 * projects) and strips budget/rates for people who do not manage projects.
 */

import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, Plus, Layers, Download, Upload, FolderKanban, Archive, Pencil, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useGetProjectsQuery, useGetClientsQuery, useDeleteClientMutation } from '../projectsApi.js';
import { ProjectModal } from '../components/ProjectModal.jsx';
import { ClientModal } from '../components/ClientModal.jsx';
import { ProjectMembersModal } from '../components/ProjectMembersModal.jsx';
import { ProjectTeamModal } from '../components/ProjectTeamModal.jsx';
import { ProjectArchiveModal } from '../components/ProjectArchiveModal.jsx';
import { ProjectRestoreModal } from '../components/ProjectRestoreModal.jsx';
import { SaveAsTemplateModal } from '../components/SaveAsTemplateModal.jsx';
import { ProjectExportModal } from '../components/ProjectExportModal.jsx';
import { ProjectImportModal } from '../components/ProjectImportModal.jsx';
import { ProjectFilterToolbar } from '../components/ProjectFilterToolbar.jsx';
import { GlobalSearchModal } from '../components/GlobalSearchModal.jsx';
import { useProjectAccess } from '../components/projectParts.jsx';
import { ProjectCard, ProjectRow, StatTile, projectHealth, hasFinancials } from '../components/portfolioParts.jsx';
import { ProjectDetailDialog } from '../components/portfolioDetail.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Dialog, StaggerList, StaggerItem, btn, cardCls, compact, inputCls } from '../../../components/common/kit.jsx';

const VIEW_KEY = 'projects.portfolio.view';
const readView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
};

const TAB_CLS = (on) =>
  `h-9 inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
    on ? 'bg-slate-900 text-white dark:bg-[#00C471] dark:text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#13221B]'
  }`;

export const ProjectsPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const access = useProjectAccess();
  const { canManageProjects } = access;

  const [activeTab, setActiveTab] = useState('projects'); // 'projects' | 'archived' | 'clients'
  const [filters, setFilters] = useState({ search: '', status: '', priority: '', overdue: false });
  const [view, setViewState] = useState(readView);
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* per-viewer convenience only */
    }
  };

  // One modal slot: { kind, project?, client? }
  const [modal, setModal] = useState(null);
  const openModal = (kind, extra = {}) => setModal({ kind, ...extra });
  const closeModal = () => setModal(null);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [clientToDelete, setClientToDelete] = useState(null);

  // The URL is the source of truth for the detail view so search and dashboards can link here
  const detailId = searchParams.get('projectId');
  const openDetail = (p) => setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('projectId', p._id); return n; });
  const closeDetail = () => setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('projectId'); return n; });

  const isArchivedTab = activeTab === 'archived';
  const { data: projectsRes, isLoading, isFetching, refetch } = useGetProjectsQuery({
    search: filters.search.trim() || undefined,
    status: isArchivedTab ? 'archived' : filters.status || undefined,
    priority: filters.priority || undefined,
    overdue: filters.overdue || undefined,
    limit: 100
  });
  const { data: clientsRes, isLoading: isClientsLoading, isFetching: isClientsFetching, refetch: refetchClients } = useGetClientsQuery({
    search: activeTab === 'clients' ? filters.search.trim() || undefined : undefined,
    limit: 100
  });
  const [deleteClient, { isLoading: isDeletingClient }] = useDeleteClientMutation();

  const allProjects = useMemo(() => projectsRes?.data || [], [projectsRes]);
  const projects = useMemo(
    () => (isArchivedTab ? allProjects.filter((p) => p.status === 'archived') : allProjects.filter((p) => p.status !== 'archived')),
    [allProjects, isArchivedTab]
  );
  const clients = clientsRes?.data || [];

  // Headline stats ignore filters and tabs; same args as the unfiltered list, so RTK shares the cache
  const { data: portfolioRes } = useGetProjectsQuery({ limit: 100 });
  const stats = useMemo(() => {
    const open = (portfolioRes?.data || []).filter((p) => p.status !== 'archived');
    const healthOf = open.map((p) => projectHealth(p)?.key);
    const withMoney = open.filter(hasFinancials);
    const pkr = withMoney.filter((p) => (p.currency || 'PKR') === 'PKR');
    return {
      active: open.filter((p) => p.status === 'active' || p.status === 'in_progress').length,
      risky: healthOf.filter((k) => k === 'overdue' || k === 'at_risk').length,
      overdue: healthOf.filter((k) => k === 'overdue').length,
      onHold: open.filter((p) => p.status === 'on_hold').length,
      completed: open.filter((p) => p.status === 'completed').length,
      showBudget: withMoney.length > 0,
      budgetPaisa: pkr.reduce((s, p) => s + (p.budgetPaisa || 0), 0),
      otherCurrency: withMoney.length - pkr.length
    };
  }, [portfolioRes]);

  const fallback = allProjects.find((p) => p._id === detailId);

  const handleAction = (kind, project) => openModal(kind, { project });

  const handleDeleteClient = async () => {
    try {
      await deleteClient(clientToDelete._id).unwrap();
      toast.success(`${clientToDelete.companyName} deleted`);
      setClientToDelete(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the client. Try again.');
    }
  };

  if (isLoading && !projectsRes) {
    return <ScreenSkeleton variant="table" />;
  }

  const filtered = Boolean(filters.search || filters.status || filters.priority || filters.overdue);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <FolderKanban className="h-5 w-5 text-[#00C471]" aria-hidden="true" />
            Projects
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {canManageProjects ? 'Every project you run: schedule health, teams, milestones and clients.' : 'The projects you work on, their milestones, files and discussion.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={() => { refetch(); refetchClients(); }} isFetching={isFetching || isClientsFetching} />
          <button type="button" className={btn.quiet} onClick={() => navigate('/projects/templates', { state: { from: 'projects' } })}>
            <Layers className="h-4 w-4" />Templates
          </button>
          {canManageProjects && (
            <button type="button" className={btn.quiet} onClick={() => openModal('export')}>
              <Download className="h-4 w-4" />Export
            </button>
          )}
          {(access.canImportProjects || access.canImportTasks) && (
            <button type="button" className={btn.quiet} onClick={() => openModal('import')}>
              <Upload className="h-4 w-4" />Import
            </button>
          )}
          {canManageProjects && (
            <>
              <button type="button" className={btn.quiet} onClick={() => openModal('client', { client: null })}>
                <Building2 className="h-4 w-4" />New client
              </button>
              <button type="button" className={btn.primary} onClick={() => openModal('edit', { project: null })}>
                <Plus className="h-4 w-4" />New project
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className={`grid grid-cols-2 gap-3 ${stats.showBudget ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        <StatTile label="Active" value={stats.active} tone="emerald" hint="Active or in progress" />
        <StatTile label="At risk or overdue" value={stats.risky} tone={stats.risky ? 'rose' : 'slate'} hint={stats.overdue ? `${stats.overdue} past the deadline` : 'Nothing past its deadline'} />
        <StatTile label="On hold" value={stats.onHold} tone={stats.onHold ? 'amber' : 'slate'} />
        <StatTile label="Completed" value={stats.completed} tone="blue" />
        {stats.showBudget && (
          <StatTile
            label="Total budget (PKR)"
            value={stats.budgetPaisa}
            format={(v) => compact(v)}
            hint={stats.otherCurrency ? `${stats.otherCurrency} project(s) in other currencies not included` : 'Across open projects'}
          />
        )}
      </div>

      {/* Tabs + filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Portfolio">
          <button type="button" role="tab" aria-selected={activeTab === 'projects'} className={TAB_CLS(activeTab === 'projects')} onClick={() => setActiveTab('projects')}>
            Projects
          </button>
          <button type="button" role="tab" aria-selected={isArchivedTab} className={TAB_CLS(isArchivedTab)} onClick={() => setActiveTab('archived')}>
            <Archive className="h-3.5 w-3.5" />Archived
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'clients'} className={TAB_CLS(activeTab === 'clients')} onClick={() => setActiveTab('clients')}>
            <Building2 className="h-3.5 w-3.5" />Clients
            <span className="opacity-60">{clients.length}</span>
          </button>
        </div>
        {activeTab === 'clients' ? (
          <input
            type="search"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search company, contact or email"
            aria-label="Search clients"
            className={`${inputCls} h-9 max-w-sm text-xs`}
          />
        ) : (
          <ProjectFilterToolbar
            filters={filters}
            onChange={setFilters}
            onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
            view={view}
            onViewChange={setView}
            hideStatus={isArchivedTab}
          />
        )}
      </div>

      {/* Projects */}
      {activeTab !== 'clients' &&
        (projects.length === 0 ? (
          <div className={`${cardCls} px-6 py-14 text-center`}>
            <FolderKanban className="mx-auto mb-3 h-9 w-9 text-slate-300 dark:text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              {filtered ? 'No projects match these filters' : isArchivedTab ? 'No archived projects' : canManageProjects ? 'No projects yet' : 'You are not on any project yet'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
              {filtered
                ? 'Clear a filter or try another search.'
                : isArchivedTab
                  ? 'Projects you archive show up here and can be restored.'
                  : canManageProjects
                    ? 'Create the first project, or start from a template.'
                    : 'Projects appear here once a manager adds you as a member.'}
            </p>
            {!filtered && !isArchivedTab && canManageProjects && (
              <button type="button" className={`${btn.primary} mt-4`} onClick={() => openModal('edit', { project: null })}>
                <Plus className="h-4 w-4" />New project
              </button>
            )}
          </div>
        ) : view === 'grid' ? (
          <StaggerList key={activeTab} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((p) => (
              <StaggerItem key={p._id}>
                <ProjectCard p={p} onOpen={openDetail} onEdit={canManageProjects && !isArchivedTab ? (proj) => openModal('edit', { project: proj }) : undefined} />
              </StaggerItem>
            ))}
          </StaggerList>
        ) : (
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Progress</th>
                  <th className="px-4 py-2.5">Deadline</th>
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-4 py-2.5">Members</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {projects.map((p) => <ProjectRow key={p._id} p={p} onOpen={openDetail} />)}
              </tbody>
            </table>
          </div>
        ))}

      {/* Clients */}
      {activeTab === 'clients' && (
        <div className={`${cardCls} overflow-x-auto`}>
          {isClientsLoading ? (
            <div className="grid h-32 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
          ) : clients.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Building2 className="mx-auto mb-3 h-9 w-9 text-slate-300 dark:text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">No clients yet</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{canManageProjects ? 'Add a client so projects can be billed to it.' : 'Clients appear here once a manager adds them.'}</p>
            </div>
          ) : (
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Company</th>
                  <th className="px-4 py-2.5">Contact</th>
                  <th className="px-4 py-2.5">Email and phone</th>
                  <th className="px-4 py-2.5">Currency</th>
                  <th className="px-4 py-2.5">Address</th>
                  {canManageProjects && <th className="px-4 py-2.5 text-right"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {clients.map((c) => (
                  <tr key={c._id} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{c.companyName}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{c.name || '—'}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className="block text-slate-700 dark:text-slate-200">{c.email || '—'}</span>
                      <span className="block text-slate-400">{c.phone || '—'}</span>
                    </td>
                    <td className="px-4 py-3"><span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs dark:bg-[#0A110D] dark:text-slate-200">{c.currency || 'PKR'}</span></td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{c.address || '—'}</td>
                    {canManageProjects && (
                      <td className="px-4 py-3 text-right">
                        <button type="button" className={btn.ghost} onClick={() => openModal('client', { client: c })} aria-label={`Edit ${c.companyName}`}><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className={`${btn.ghost} text-rose-600 dark:text-rose-400`} onClick={() => setClientToDelete(c)} aria-label={`Delete ${c.companyName}`}><Trash2 className="h-3.5 w-3.5" /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Detail view first so action modals opened from it stack on top */}
      <ProjectDetailDialog projectId={detailId} fallback={fallback} onClose={closeDetail} onAction={handleAction} />

      {canManageProjects && (
        <>
          <ProjectModal isOpen={modal?.kind === 'edit'} onClose={closeModal} project={modal?.project || null} />
          <ClientModal isOpen={modal?.kind === 'client'} onClose={closeModal} client={modal?.client || null} />
          <ProjectMembersModal isOpen={modal?.kind === 'members'} onClose={closeModal} project={modal?.project} />
          <ProjectTeamModal isOpen={modal?.kind === 'team'} onClose={closeModal} project={modal?.project} />
          <ProjectArchiveModal isOpen={modal?.kind === 'archive'} onClose={closeModal} project={modal?.project} />
          <ProjectRestoreModal isOpen={modal?.kind === 'restore'} onClose={closeModal} project={modal?.project} />
          <SaveAsTemplateModal
            isOpen={modal?.kind === 'template'}
            onClose={closeModal}
            targetType="project"
            targetId={modal?.project?._id}
            defaultName={modal?.project?.name}
          />
          <ProjectExportModal isOpen={modal?.kind === 'export'} onClose={closeModal} />
        </>
      )}
      <ProjectImportModal
        isOpen={modal?.kind === 'import'}
        onClose={closeModal}
        canImportProjects={access.canImportProjects}
        canImportTasks={access.canImportTasks}
      />
      <GlobalSearchModal isOpen={isGlobalSearchOpen} onClose={() => setIsGlobalSearchOpen(false)} />

      <Dialog
        open={Boolean(clientToDelete)}
        onClose={() => setClientToDelete(null)}
        busy={isDeletingClient}
        icon={Trash2}
        title="Delete client"
        subtitle={clientToDelete?.companyName}
        width="max-w-md"
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setClientToDelete(null)} disabled={isDeletingClient}>Cancel</button>
            <button type="button" className={btn.danger} onClick={handleDeleteClient} disabled={isDeletingClient}>
              {isDeletingClient && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete client
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">The client is removed from the client list. Clients with projects may be refused by the server.</p>
      </Dialog>
    </div>
  );
};
