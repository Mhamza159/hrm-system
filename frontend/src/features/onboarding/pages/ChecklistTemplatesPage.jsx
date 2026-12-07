/**
 * @file ChecklistTemplatesPage.jsx
 * @description Checklist templates for onboarding and offboarding: headline numbers, department
 * coverage (own template, company-wide fallback or built-in defaults), filters and a card per
 * template with its category mix, due span, usage and actions.
 *
 * SPECIFICATION:
 * - Module: M18 Onboarding & Offboarding (BUILD-GUIDE Section 21 · Row 18.1)
 * - Permissions: route gated by onboard.manage; actions wrapped in <Can perform="onboard.manage">
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { Building2, CheckCircle2, ClipboardList, Copy, Eye, Layers, ListChecks, LogIn, LogOut, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  useGetChecklistTemplatesQuery,
  useUpdateChecklistTemplateMutation,
  useDuplicateChecklistTemplateMutation,
  useDeleteChecklistTemplateMutation
} from '../onboardingApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { ChecklistTemplateModal } from '../components/ChecklistTemplateModal.jsx';
import { ChecklistTemplateDetailModal } from '../components/ChecklistTemplateDetailModal.jsx';
import { CategoryMixBar, TypeChip, spanLabel } from '../components/templateParts.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { Explainer, KpiGrid, KpiTile, Section } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { springs, staggerItem, staggerList } from '../../../lib/motion.js';
import { Select } from '../../../components/common/Select.jsx';

const TYPE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'onboarding', label: 'Onboarding' },
  { key: 'offboarding', label: 'Offboarding' }
];
const deptKey = (t) => t.departmentId?._id || t.departmentId || 'company';

/** Which template a new checklist would use for this department and type (mirrors the backend pick) */
function resolveCoverage(templates, departments) {
  const newest = {};
  for (const t of templates) {
    if (!t.isActive) continue;
    const k = `${t.type}:${deptKey(t)}`;
    if (!newest[k] || new Date(t.updatedAt) > new Date(newest[k].updatedAt)) newest[k] = t;
  }
  const cell = (type, id) => {
    const own = newest[`${type}:${id}`];
    if (own) return { kind: 'own', name: own.name };
    if (id !== 'company' && newest[`${type}:company`]) return { kind: 'company', name: newest[`${type}:company`].name };
    return { kind: 'default' };
  };
  const rows = [{ id: 'company', name: 'Company-wide' }, ...departments.map((d) => ({ id: d._id, name: d.name }))].map((r) => ({
    ...r,
    onboarding: cell('onboarding', r.id),
    offboarding: cell('offboarding', r.id)
  }));
  const ownCount = (type) => rows.filter((r) => r.id !== 'company' && r[type].kind === 'own').length;
  return { rows, ownOnboarding: ownCount('onboarding'), ownOffboarding: ownCount('offboarding') };
}

const COVER_META = {
  own: { tone: 'emerald', label: 'Own template' },
  company: { tone: 'blue', label: 'Company-wide' },
  default: { tone: 'amber', label: 'Built-in defaults' }
};
function CoverageCell({ c }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Chip meta={COVER_META[c.kind]} className="w-fit" />
      {c.name && <span className="truncate text-xs text-slate-500 dark:text-slate-400">{c.name}</span>}
    </div>
  );
}

function ActiveSwitch({ on, busy, onToggle, name }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name}: ${on ? 'active' : 'inactive'}`}
      disabled={busy}
      onClick={onToggle}
      className="inline-flex items-center gap-2 rounded-full text-xs font-medium text-slate-600 cursor-pointer disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 dark:text-slate-300"
    >
      <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-slate-600'}`} aria-hidden="true">
        <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
      {on ? 'Active' : 'Inactive'}
    </button>
  );
}

export const ChecklistTemplatesPage = () => {
  const reduce = useReducedMotion();
  const [typeTab, setTypeTab] = useState('all');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ open: false, template: null });
  const [detailId, setDetailId] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  // Load every template once and filter on the client so the numbers and coverage stay whole
  const { data: res, isLoading, isFetching, refetch, error } = useGetChecklistTemplatesQuery({});
  const templates = useMemo(() => (Array.isArray(res?.data) ? res.data : []), [res]);
  const { data: deptData } = useGetDepartmentsQuery();
  const departments = useMemo(() => (Array.isArray(deptData?.data) ? deptData.data : []), [deptData]);

  const [updateTemplate] = useUpdateChecklistTemplateMutation();
  const [duplicateTemplate, { isLoading: duplicating }] = useDuplicateChecklistTemplateMutation();
  const [deleteTemplate, { isLoading: deleting }] = useDeleteChecklistTemplateMutation();

  const kpi = useMemo(
    () => ({
      total: templates.length,
      active: templates.filter((t) => t.isActive).length,
      onboarding: templates.filter((t) => t.type === 'onboarding').length,
      offboarding: templates.filter((t) => t.type === 'offboarding').length,
      used: templates.reduce((s, t) => s + (t.usageCount || 0), 0),
      open: templates.reduce((s, t) => s + (t.activeUsage || 0), 0)
    }),
    [templates]
  );
  const coverage = useMemo(() => resolveCoverage(templates, departments), [templates, departments]);

  const q = search.trim().toLowerCase();
  const filtered = templates.filter(
    (t) =>
      (!deptFilter || deptKey(t) === deptFilter) &&
      (!statusFilter || (statusFilter === 'active') === !!t.isActive) &&
      (!q || t.name.toLowerCase().includes(q))
  );
  const tabCount = (k) => (k === 'all' ? filtered.length : filtered.filter((t) => t.type === k).length);
  const shown = typeTab === 'all' ? filtered : filtered.filter((t) => t.type === typeTab);
  const detail = templates.find((t) => t._id === detailId) || null;

  const toggleActive = async (t) => {
    setTogglingId(t._id);
    try {
      const r = await updateTemplate({ id: t._id, isActive: !t.isActive }).unwrap();
      toast.success(r?.message || (t.isActive ? 'Template switched off' : 'Template switched on'));
    } catch (e) {
      toast.error(e?.data?.message || 'Could not change the status');
    } finally {
      setTogglingId(null);
    }
  };

  const duplicate = async (t) => {
    try {
      await duplicateTemplate(t._id).unwrap();
      toast.success(`Copy created as inactive: "${t.name} (copy)"`, { description: 'Edit it, then switch it on when it is ready.' });
    } catch (e) {
      toast.error(e?.data?.message || 'Could not duplicate the template');
    }
  };

  const confirmDelete = async () => {
    try {
      const r = await deleteTemplate(toDelete._id).unwrap();
      toast.success(r?.message || 'Template deleted');
      if (detailId === toDelete._id) setDetailId(null);
      setToDelete(null);
    } catch (e) {
      toast.error(e?.data?.message || 'Could not delete the template');
    }
  };

  if (isLoading && !res) return <ScreenSkeleton variant="cards" />;
  if (error && !res) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;

  const deptCount = departments.length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <ListChecks className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> Checklist templates
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">The task lists new onboarding and exit clearance checklists start from, per department.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
          <Can perform="onboard.manage">
            <button type="button" className={btn.primary} onClick={() => setForm({ open: true, template: null })}>
              <Plus className="h-4 w-4" /> New template
            </button>
          </Can>
        </div>
      </header>

      <KpiGrid cols="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiTile icon={Layers} label="Templates" value={kpi.total} hint="Every template, active or not." />
        <KpiTile icon={CheckCircle2} label="Active" value={kpi.active} hint={`${kpi.total - kpi.active} inactive; only active ones are picked for new checklists.`} />
        <KpiTile icon={LogIn} tone="emerald" label="Onboarding" value={kpi.onboarding} hint="Used when a new joiner's checklist is created." />
        <KpiTile icon={LogOut} tone="violet" label="Offboarding" value={kpi.offboarding} hint="Used when a resignation is accepted and clearance opens." />
        <KpiTile icon={ClipboardList} tone="blue" label="Checklists from templates" value={kpi.used} hint={`${kpi.open} of them are still open.`} />
      </KpiGrid>

      <Section
        title="Department coverage"
        subtitle={
          deptCount
            ? `${coverage.ownOnboarding} of ${deptCount} departments have their own onboarding template and ${coverage.ownOffboarding} their own offboarding template.`
            : 'Which template each department gets.'
        }
      >
        <div className={`${cardCls} overflow-hidden`}>
          <div className="max-h-80 overflow-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 z-[1] bg-slate-50 text-left text-xs text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2 font-medium">Department</th>
                  <th className="px-4 py-2 font-medium">Onboarding uses</th>
                  <th className="px-4 py-2 font-medium">Offboarding uses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {coverage.rows.map((r) => (
                  <tr key={r.id} className={`align-top transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B] ${r.id === 'company' ? 'bg-emerald-50/40 dark:bg-[#00C471]/5' : ''}`}>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                      <span className="flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        {r.name}
                      </span>
                      {r.id === 'company' && <span className="block pl-5 text-xs font-normal text-slate-500 dark:text-slate-400">Fallback for departments without their own</span>}
                    </td>
                    <td className="px-4 py-2.5">
                      <CoverageCell c={r.onboarding} />
                    </td>
                    <td className="px-4 py-2.5">
                      <CoverageCell c={r.offboarding} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className={tabBarCls} role="tablist" aria-label="Template type">
          {TYPE_TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={typeTab === t.key} className={tabCls(typeTab === t.key)} onClick={() => setTypeTab(t.key)}>
              {t.label}
              <span className="tabular-nums opacity-80">{tabCount(t.key)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative block sm:w-56">
            <span className="sr-only">Search templates</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" className={`${inputCls} h-9 pl-9`} placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className="sr-only" htmlFor="tpl-dept-filter">
            Department
          </label>
          <Select id="tpl-dept-filter" className={`${inputCls} h-9 sm:w-48`} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
            <option value="">All departments</option>
            <option value="company">Company-wide only</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </Select>
          <label className="sr-only" htmlFor="tpl-status-filter">
            Status
          </label>
          <Select id="tpl-status-filter" className={`${inputCls} h-9 sm:w-36`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
      </div>

      {shown.length === 0 ? (
        <div className={`${cardCls} border-dashed px-6 py-14 text-center`}>
          <ListChecks className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{templates.length ? 'No templates match these filters' : 'No checklist templates yet'}</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {templates.length
              ? 'Try another type, department, status or search.'
              : 'Until you add one, new checklists use the built-in default tasks. Create a template to set your own tasks, owners and due days.'}
          </p>
          {!templates.length && (
            <Can perform="onboard.manage">
              <button type="button" className={`${btn.primary} mt-4`} onClick={() => setForm({ open: true, template: null })}>
                <Plus className="h-4 w-4" /> New template
              </button>
            </Can>
          )}
        </div>
      ) : (
        <motion.ul variants={staggerList} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((t) => {
            const tasks = t.tasks || [];
            return (
              <motion.li
                key={t._id}
                variants={staggerItem(reduce)}
                whileHover={reduce ? undefined : { y: -2 }}
                transition={springs.snappy}
                className={`${cardCls} flex flex-col gap-4 p-5 transition-shadow hover:shadow-md ${t.isActive ? '' : 'bg-slate-50/60 dark:bg-[#0A110D]'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setDetailId(t._id)}
                      className="text-left text-base font-semibold text-slate-900 hover:text-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 dark:text-white dark:hover:text-emerald-300 cursor-pointer"
                    >
                      {t.name}
                    </button>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t.departmentId?.name || 'Company-wide'}</span>
                    </p>
                  </div>
                  <TypeChip type={t.type} />
                </div>

                <div className="rounded-lg bg-slate-50 p-3 dark:bg-[#0A110D]">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      <span className="tabular-nums text-slate-900 dark:text-white">{tasks.length}</span> task{tasks.length === 1 ? '' : 's'}
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">{spanLabel(tasks)}</span>
                  </div>
                  <CategoryMixBar tasks={tasks} />
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Used by <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{t.usageCount || 0}</span> checklist{t.usageCount === 1 ? '' : 's'},{' '}
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{t.activeUsage || 0}</span> open
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-[#1A3125]">
                  <Can perform="onboard.manage" fallback={<Chip meta={t.isActive ? { label: 'Active', tone: 'emerald' } : { label: 'Inactive', tone: 'zinc' }} />}>
                    <ActiveSwitch on={!!t.isActive} busy={togglingId === t._id} name={t.name} onToggle={() => toggleActive(t)} />
                  </Can>
                  <div className="ms-auto flex flex-wrap items-center gap-1.5">
                    <button type="button" className={btn.ghost} onClick={() => setDetailId(t._id)} aria-label={`View ${t.name}`}>
                      <Eye className="h-3.5 w-3.5" /> View
                    </button>
                    <Can perform="onboard.manage">
                      <button type="button" className={tintBtn.slate} onClick={() => setForm({ open: true, template: t })} aria-label={`Edit ${t.name}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className={tintBtn.sky} onClick={() => duplicate(t)} disabled={duplicating} aria-label={`Duplicate ${t.name}`}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className={tintBtn.rose} onClick={() => setToDelete(t)} aria-label={`Delete ${t.name}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </Can>
                  </div>
                </div>
              </motion.li>
            );
          })}
        </motion.ul>
      )}

      <Explainer title="How templates are chosen">
        <p>When a checklist is created, the newest active template for the employee's department and the checklist type is used.</p>
        <p>If the department has none, the active company-wide template is used; if there is no company-wide one either, the built-in default tasks are used.</p>
        <p>Onboarding due days count from the joining date. Offboarding due days count from the last working day, so a negative number means before it.</p>
        <p>A checklist copies the template's tasks when it is created. Editing, switching off or deleting a template later does not change checklists that already exist.</p>
        <p>Duplicating makes an inactive copy, so you can try changes without affecting anyone until you switch it on.</p>
      </Explainer>

      <ChecklistTemplateModal isOpen={form.open} onClose={() => setForm({ open: false, template: null })} template={form.template} />

      <ChecklistTemplateDetailModal
        isOpen={!!detail}
        onClose={() => setDetailId(null)}
        template={detail}
        onEdit={(t) => setForm({ open: true, template: t })}
        onDuplicate={duplicate}
      />

      <ConfirmDialog
        isOpen={!!toDelete}
        title="Delete this template?"
        message={
          toDelete
            ? `"${toDelete.name}" will no longer be used for new checklists.${
                toDelete.activeUsage > 0
                  ? ` ${toDelete.activeUsage} open checklist${toDelete.activeUsage === 1 ? '' : 's'} created from it keep their tasks and carry on as normal.`
                  : ''
              }`
            : ''
        }
        confirmText="Delete template"
        confirmVariant="danger"
        isLoading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
};
