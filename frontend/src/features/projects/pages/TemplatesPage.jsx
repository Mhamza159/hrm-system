/**
 * @file TemplatesPage.jsx
 * @description Template library: reusable project templates (milestones and tasks) and task templates
 * (checklists). Browse, preview, start a project from one, or add a task template to an open project.
 */

import React, { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { CheckSquare, Clock, Copy, FolderKanban, Layers, ListPlus, Pencil, Play, Plus, Repeat, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, StaggerItem, StaggerList, btn, inputCls, CountUp } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { Empty, Stat, Tabs } from '../../recruitment/components/recruitmentParts.jsx';
import { useCreateTemplateMutation, useDeleteTemplateMutation, useGetTemplatesQuery } from '../templatesApi.js';
import { TemplateModal } from '../components/TemplateModal.jsx';
import { InstantiateProjectModal } from '../components/InstantiateProjectModal.jsx';
import { useProjectAccess, hrs } from '../components/projectParts.jsx';
import { AddTemplateToProjectModal, TemplatePreview, fmtDate, templateFacts } from '../components/templateParts.jsx';

const idOf = (v) => (v && typeof v === 'object' ? v._id : v) || null;
const SCOPE_LABEL = { global: 'Everyone', department: 'Department', team: 'Team' };

export const TemplatesPage = () => {
  const fromProjects = useLocation().state?.from === 'projects';
  const { canManageProjects, canManageTasks } = useProjectAccess();
  const { data, isLoading, isError, refetch } = useGetTemplatesQuery({});
  const [deleteTemplate, { isLoading: deleting }] = useDeleteTemplateMutation();
  const [createTemplate] = useCreateTemplateMutation();
  const all = useMemo(() => data?.data || [], [data]);

  const [type, setType] = useState('all');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(undefined); // undefined closed, null new, object edit
  const [previewing, setPreviewing] = useState(null);
  const [using, setUsing] = useState(null);
  const [adding, setAdding] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const stats = useMemo(() => ({
    total: all.length,
    project: all.filter((t) => t.type === 'project').length,
    task: all.filter((t) => t.type === 'task').length,
    uses: all.reduce((s, t) => s + (t.usageCount || 0), 0)
  }), [all]);
  const categories = useMemo(() => ['All', ...[...new Set(all.map((t) => t.category || 'General'))].sort()], [all]);

  const templates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((t) =>
      (type === 'all' || t.type === type) &&
      (category === 'All' || (t.category || 'General') === category) &&
      (!q || [t.name, t.code, t.description, ...(t.tags || [])].some((v) => String(v || '').toLowerCase().includes(q))));
  }, [all, type, category, search]);

  const openPreviewAction = (fn) => (tpl) => { setPreviewing(null); fn(tpl); };

  const duplicate = async (tpl) => {
    try {
      await createTemplate({
        name: `${tpl.name} (copy)`.slice(0, 150),
        description: tpl.description || '',
        type: tpl.type,
        category: tpl.category || 'General',
        scope: tpl.scope || 'global',
        departmentId: idOf(tpl.departmentId),
        teamId: idOf(tpl.teamId),
        projectData: tpl.type === 'project' ? tpl.projectData : undefined,
        taskData: tpl.type === 'task' ? tpl.taskData : undefined,
        tags: tpl.tags || []
      }).unwrap();
      toast.success(`Copied "${tpl.name}"`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not copy the template. Try again.');
    }
  };

  const remove = async () => {
    try {
      await deleteTemplate(confirmDelete._id).unwrap();
      toast.success('Template deleted');
      setConfirmDelete(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the template. Try again.');
    }
  };

  const filtered = search || type !== 'all' || category !== 'All';

  return (
    <div className="space-y-6">
      {fromProjects && <BackButton fallback="/projects" />}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Layers className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Templates
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Start projects with their milestones and tasks already planned, or drop a ready checklist into a project.</p>
        </div>
        {canManageProjects && (
          <button type="button" className={btn.primary} onClick={() => setEditing(null)}>
            <Plus className="h-4 w-4" /> New template
          </button>
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Templates" value={<CountUp value={stats.total} />} icon={Layers} tone="emerald" />
        <Stat label="Project templates" value={<CountUp value={stats.project} />} icon={FolderKanban} tone="blue" />
        <Stat label="Task templates" value={<CountUp value={stats.task} />} icon={CheckSquare} tone="slate" />
        <Stat label="Times used" value={<CountUp value={stats.uses} />} icon={Repeat} tone="amber" hint="Projects and tasks created from them" />
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          label="Template type"
          value={type}
          onChange={setType}
          tabs={[
            { value: 'all', label: 'All', count: stats.total },
            { value: 'project', label: 'Projects', icon: FolderKanban, count: stats.project },
            { value: 'task', label: 'Tasks', icon: CheckSquare, count: stats.task }
          ]}
        />
        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="search" aria-label="Search templates" className={cn(inputCls, 'pl-9')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code or tag" />
        </div>
      </div>

      {categories.length > 2 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Category">
          {categories.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
              className={cn('h-7 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer',
                category === c ? 'border-[#00C471] bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-[#1A3125] dark:text-slate-300 dark:hover:border-[#24402F]')}>
              {c}
            </button>
          ))}
        </div>
      )}

      {isLoading ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => <li key={i} className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-slate-50 dark:border-[#1A3125] dark:bg-[#111D17]" />)}
        </ul>
      ) : isError ? (
        <Empty icon={Layers} title="Templates did not load" action={<button type="button" className={btn.quiet} onClick={refetch}>Try again</button>}>
          Check your connection and try again.
        </Empty>
      ) : templates.length === 0 ? (
        <Empty icon={Layers} title={filtered ? 'No templates match' : 'No templates yet'}
          action={filtered ? <button type="button" className={btn.quiet} onClick={() => { setSearch(''); setType('all'); setCategory('All'); }}>Clear filters</button>
            : canManageProjects && <button type="button" className={btn.primary} onClick={() => setEditing(null)}><Plus className="h-4 w-4" /> New template</button>}>
          {filtered ? 'Try another search, type or category.' : canManageProjects ? 'Save the milestones and tasks your projects always start with, so the next one is set up in a minute.' : 'Templates your managers create appear here.'}
        </Empty>
      ) : (
        <StaggerList className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((tpl) => {
            const f = templateFacts(tpl);
            const isProject = tpl.type === 'project';
            return (
              <StaggerItem key={tpl._id} className="flex flex-col rounded-2xl border border-slate-200 bg-white transition-[border-color,box-shadow] hover:border-[#00C471]/50 hover:shadow-md dark:border-[#1A3125] dark:bg-[#111D17]">
                <button type="button" onClick={() => setPreviewing(tpl)} className="flex-1 space-y-3 rounded-t-2xl p-5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40" aria-label={`Preview ${tpl.name}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      isProject ? 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300')}>
                      {isProject ? <FolderKanban className="h-3 w-3" /> : <CheckSquare className="h-3 w-3" />} {isProject ? 'Project' : 'Task'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{tpl.code}</span>
                  </div>
                  <div>
                    <h3 className="text-[15px] font-bold leading-snug text-slate-900 dark:text-white">{tpl.name}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{tpl.description || 'No description'}</p>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    {(isProject
                      ? [['Milestones', f.milestones.length], ['Tasks', f.tasks.length], ['Estimated', hrs(f.hours)]]
                      : [['Checklist', f.checklist.length], ['Due after', '7 days'], ['Estimated', hrs(f.hours)]]
                    ).map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-[#0A110D]">
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">{k}</dt>
                        <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="rounded-md border border-slate-200 px-1.5 py-0.5 dark:border-[#1A3125]">{tpl.category || 'General'}</span>
                    <span>{SCOPE_LABEL[tpl.scope] || 'Everyone'}{tpl.departmentId?.name ? `: ${tpl.departmentId.name}` : ''}{tpl.teamId?.name ? ` / ${tpl.teamId.name}` : ''}</span>
                    {isProject && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden="true" />{f.days} days</span>}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {tpl.usageCount ? `Used ${tpl.usageCount} ${tpl.usageCount === 1 ? 'time' : 'times'}` : 'Not used yet'}{tpl.lastUsedAt ? ` · last used ${fmtDate(tpl.lastUsedAt)}` : ''}
                  </p>
                </button>
                {(canManageProjects || (!isProject && canManageTasks)) && (
                  <div className="flex items-center gap-1 border-t border-slate-100 px-3 py-2 dark:border-[#1A3125]">
                    {canManageProjects && (
                      <>
                        <button type="button" className={btn.ghost} onClick={() => setEditing(tpl)} aria-label={`Edit ${tpl.name}`} title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className={btn.ghost} onClick={() => duplicate(tpl)} aria-label={`Copy ${tpl.name}`} title="Make a copy"><Copy className="h-3.5 w-3.5" /></button>
                        <button type="button" className={cn(btn.ghost, 'hover:text-rose-600 dark:hover:text-rose-400')} onClick={() => setConfirmDelete(tpl)} aria-label={`Delete ${tpl.name}`} title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                      </>
                    )}
                    {isProject && canManageProjects && (
                      <button type="button" className={cn(btn.primary, 'ms-auto h-8')} onClick={() => setUsing(tpl)}><Play className="h-3.5 w-3.5" /> Use template</button>
                    )}
                    {!isProject && canManageTasks && (
                      <button type="button" className={cn(btn.primary, 'ms-auto h-8')} onClick={() => setAdding(tpl)}><ListPlus className="h-3.5 w-3.5" /> Add to a project</button>
                    )}
                  </div>
                )}
              </StaggerItem>
            );
          })}
        </StaggerList>
      )}

      <TemplatePreview template={previewing} onClose={() => setPreviewing(null)}
        onUse={openPreviewAction(setUsing)} onAddToProject={openPreviewAction(setAdding)} onEdit={openPreviewAction(setEditing)} />
      {canManageProjects && <TemplateModal isOpen={editing !== undefined} onClose={() => setEditing(undefined)} template={editing || null} />}
      {canManageProjects && <InstantiateProjectModal isOpen={!!using} onClose={() => setUsing(null)} template={using} />}
      {canManageTasks && <AddTemplateToProjectModal template={adding} onClose={() => setAdding(null)} />}
      <Dialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)} busy={deleting} title="Delete template?" icon={Trash2}
        footer={
          <>
            <button type="button" className={btn.quiet} onClick={() => setConfirmDelete(null)} disabled={deleting}>Cancel</button>
            <button type="button" className={btn.danger} onClick={remove} disabled={deleting}>Delete template</button>
          </>
        }>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          “{confirmDelete?.name}” leaves the library. Projects and tasks already created from it stay as they are.
        </p>
      </Dialog>
    </div>
  );
};

export default TemplatesPage;
