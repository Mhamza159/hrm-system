/**
 * @file KpiTemplatesPage.jsx
 * @description KPI templates: headline numbers, designation coverage (who gets KPIs at the next
 * cycle launch) and the template list with view / edit / duplicate / activate / delete.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Target, Plus, Search, Eye, Pencil, Copy, Trash2, Power, CheckCircle2, Layers, Users, ListChecks, FileCheck2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetKpiTemplatesQuery,
  useGetTemplateCoverageQuery,
  useDeleteKpiTemplateMutation,
  useDuplicateKpiTemplateMutation,
  useUpdateKpiTemplateMutation
} from '../performanceApi.js';
import { useGetDesignationsQuery } from '../../departments/departmentsApi.js';
import { KpiTemplateModal } from '../components/KpiTemplateModal.jsx';
import { KpiTemplateDetailModal } from '../components/KpiTemplateDetailModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { btn, inputCls, cardCls } from '../../../components/common/kit.jsx';
import { useSafeMotion, springs } from '../../../lib/motion.js';
import { KpiGrid, KpiTile, ChartCard, Section, Explainer, StatusPill, RadialGauge, ChartEmpty, fmtPct, timeAgo } from '../../projects/components/reportKit.jsx';
import { tintBtn } from '../../projects/components/projectParts.jsx';
import { WeightBar, LayoutToggle } from '../components/templateKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const COVERAGE_FILTERS = [
  ['all', 'All'],
  ['covered', 'Covered'],
  ['missing', 'Missing']
];

const chipCls = (on) =>
  `cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${
    on ? 'bg-[#00C471] text-white shadow-sm' : 'text-slate-600 hover:bg-white hover:text-[#049856] dark:text-slate-300 dark:hover:bg-[#111D17] dark:hover:text-emerald-300'
  }`;

const iconBtn = 'grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 dark:text-slate-400 dark:hover:bg-[#13221B] dark:hover:text-white';

export const KpiTemplatesPage = () => {
  const enter = useSafeMotion();
  const reduce = useReducedMotion();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selectedDesignation, setSelectedDesignation] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [layout, setLayout] = useState('cards');
  const [coverageFilter, setCoverageFilter] = useState('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [prefillDesignation, setPrefillDesignation] = useState('');
  const [detailTemplate, setDetailTemplate] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // Unfiltered list feeds the headline numbers; the filtered one feeds the list
  const all = useGetKpiTemplatesQuery({});
  const list = useGetKpiTemplatesQuery({
    search: debounced || undefined,
    designationId: selectedDesignation || undefined,
    isActive: statusFilter === 'all' ? undefined : statusFilter === 'active'
  });
  const coverage = useGetTemplateCoverageQuery();
  const { data: desigData } = useGetDesignationsQuery();
  const designations = desigData?.data || [];

  const [deleteTemplate, { isLoading: isDeleting }] = useDeleteKpiTemplateMutation();
  const [duplicateTemplate] = useDuplicateKpiTemplateMutation();
  const [updateTemplate] = useUpdateKpiTemplateMutation();

  const allTemplates = useMemo(() => all.data?.data || [], [all.data]);
  const templates = list.data?.data || [];
  const cov = coverage.data?.data;

  const stats = useMemo(() => {
    const total = allTemplates.length;
    const kpiTotal = allTemplates.reduce((s, t) => s + (t.kpis?.length || 0), 0);
    return {
      total,
      active: allTemplates.filter((t) => t.isActive).length,
      avgKpis: total ? kpiTotal / total : 0,
      usage: allTemplates.reduce((s, t) => s + (t.usageCount || 0), 0)
    };
  }, [allTemplates]);

  const coverageRows = useMemo(() => {
    const rows = [...(cov?.rows || [])].sort((a, b) => Number(Boolean(a.template)) - Number(Boolean(b.template)) || b.employeeCount - a.employeeCount);
    if (coverageFilter === 'covered') return rows.filter((r) => r.template);
    if (coverageFilter === 'missing') return rows.filter((r) => !r.template);
    return rows;
  }, [cov, coverageFilter]);

  if (all.isLoading && !all.data) {
    return (
      <div className="mx-auto max-w-7xl space-y-6 p-6">
        <ScreenSkeleton variant="cards" />
      </div>
    );
  }

  const refetchAll = () => {
    all.refetch();
    list.refetch();
    coverage.refetch();
  };

  const openCreate = (designationId = '') => {
    setEditingTemplate(null);
    setPrefillDesignation(designationId);
    setIsModalOpen(true);
  };
  const openEdit = (tpl) => {
    setEditingTemplate(tpl);
    setPrefillDesignation('');
    setIsModalOpen(true);
  };

  const run = async (tpl, fn, ok) => {
    setBusyId(tpl._id);
    try {
      await fn().unwrap();
      toast.success(ok);
    } catch (err) {
      toast.error(err?.data?.message || 'Something went wrong. Try again.');
    } finally {
      setBusyId(null);
    }
  };
  const handleDuplicate = (tpl) => run(tpl, () => duplicateTemplate(tpl._id), 'Copy created as inactive');
  const handleToggle = (tpl) =>
    run(tpl, () => updateTemplate({ id: tpl._id, isActive: !tpl.isActive }), tpl.isActive ? `"${tpl.name}" deactivated` : `"${tpl.name}" activated`);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTemplate(deleteTarget._id).unwrap();
      toast.success(`Template "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not delete the template');
    }
  };

  const filtersOn = search || selectedDesignation || statusFilter !== 'all';
  const empCovPct = cov?.employeesTotal ? (cov.employeesCovered / cov.employeesTotal) * 100 : null;
  const missingEmployees = cov ? cov.employeesTotal - cov.employeesCovered : 0;
  const desigStatus = !cov ? undefined : cov.coveredDesignations === cov.totalDesignations ? 'good' : 'warning';

  const actions = (tpl) => (
    <div className="flex items-center gap-0.5">
      <button type="button" onClick={() => setDetailTemplate(tpl)} className={iconBtn} aria-label={`View ${tpl.name}`} title="View">
        <Eye className="h-4 w-4" />
      </button>
      <Can perform="performance.template.manage">
        <button type="button" onClick={() => openEdit(tpl)} className={iconBtn} aria-label={`Edit ${tpl.name}`} title="Edit">
          <Pencil className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => handleDuplicate(tpl)} disabled={busyId === tpl._id} className={iconBtn} aria-label={`Duplicate ${tpl.name}`} title="Duplicate">
          <Copy className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => handleToggle(tpl)} disabled={busyId === tpl._id} className={iconBtn} aria-label={tpl.isActive ? `Deactivate ${tpl.name}` : `Activate ${tpl.name}`} title={tpl.isActive ? 'Deactivate' : 'Activate'}>
          <Power className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => setDeleteTarget(tpl)} className={`${iconBtn} hover:text-rose-600 dark:hover:text-rose-400`} aria-label={`Delete ${tpl.name}`} title="Delete">
          <Trash2 className="h-4 w-4" />
        </button>
      </Can>
    </div>
  );

  const desigLabel = (tpl) => (
    <>
      {tpl.designationId?.title || 'No designation'}
      {tpl.designationId?.departmentId?.name ? <span className="text-slate-400 dark:text-slate-500"> · {tpl.designationId.departmentId.name}</span> : null}
    </>
  );

  return (
    <motion.div className="mx-auto max-w-7xl space-y-6 p-6" initial={enter.initial} animate={enter.animate} transition={enter.transition}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            <Target className="h-5 w-5 text-[#00C471]" aria-hidden="true" /> KPI templates
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">The KPIs each designation is reviewed on, and how much each one counts.</p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={refetchAll} isFetching={all.isFetching || list.isFetching || coverage.isFetching} />
          <Can perform="performance.template.manage">
            <button type="button" onClick={() => openCreate()} className={btn.primary}>
              <Plus className="h-4 w-4" aria-hidden="true" /> New template
            </button>
          </Can>
        </div>
      </header>

      <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-3">
        <KpiTile icon={Target} label="Templates" value={stats.total} hint="Every template, active or not." />
        <KpiTile icon={CheckCircle2} label="Active templates" value={stats.active} hint="Only these are used when a cycle launches." />
        <KpiTile
          icon={Layers}
          tone="blue"
          label="Designations covered"
          value={cov ? `${cov.coveredDesignations} of ${cov.totalDesignations}` : '—'}
          status={desigStatus}
          statusText={cov ? (desigStatus === 'good' ? 'All covered' : `${cov.totalDesignations - cov.coveredDesignations} without a template`) : undefined}
          hint="Designations with at least one active template."
        />
        <KpiTile
          icon={Users}
          tone="violet"
          label="Employees covered"
          value={cov ? `${cov.employeesCovered.toLocaleString()} / ${cov.employeesTotal.toLocaleString()}` : '—'}
          status={cov ? (missingEmployees === 0 ? 'good' : 'warning') : undefined}
          statusText={cov ? (missingEmployees === 0 ? 'Everyone gets KPIs' : `${fmtPct(empCovPct)} covered`) : undefined}
          hint="Employees whose designation has an active template."
        />
        <KpiTile icon={ListChecks} tone="amber" label="Average KPIs per template" value={stats.avgKpis} format={(v) => v.toFixed(1)} hint="How many things a typical review rates." />
        <KpiTile icon={FileCheck2} tone="slate" label="Reviews created from templates" value={stats.usage} hint="Reviews that copied their KPIs from a template." />
      </KpiGrid>

      <Explainer title="How KPI templates work">
        <p>A template is the list of KPIs people in one designation are reviewed on, with a weight for each KPI that decides how much it counts toward the score.</p>
        <p>The weights in a template must add up to exactly 100%.</p>
        <p>When a review cycle launches, each employee gets the newest active template for their designation. Employees whose designation has no active template get a review with no KPIs.</p>
        <p>Each review keeps its own copy of the KPIs, so editing or deleting a template does not change reviews that were already created.</p>
      </Explainer>

      {/* Coverage */}
      <Section title="Coverage" subtitle="Which designations will get KPIs at the next cycle launch.">
        {coverage.isLoading ? (
          <div className={`${cardCls} h-64 animate-pulse`} />
        ) : coverage.error ? (
          <div className={`${cardCls} p-6 text-sm text-slate-600 dark:text-slate-300`}>{coverage.error?.data?.message || 'Could not load coverage. Refresh to try again.'}</div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
            <ChartCard title="Employees covered" subtitle="Share of employees whose designation has an active template.">
              {cov?.employeesTotal ? (
                <div className="space-y-2 pb-2">
                  <RadialGauge value={empCovPct} label="Employees covered" bands={{ good: 100, warning: 80 }} caption={missingEmployees === 0 ? 'Everyone covered' : `${missingEmployees} without KPIs`} />
                  <p className="px-2 text-center text-xs text-slate-500 dark:text-slate-400">
                    {cov.employeesCovered.toLocaleString()} of {cov.employeesTotal.toLocaleString()} employees
                  </p>
                </div>
              ) : (
                <ChartEmpty>No employees are assigned to an active designation yet.</ChartEmpty>
              )}
            </ChartCard>

            <ChartCard
              title="Designations"
              subtitle="Missing designations are listed first."
              bodyClass="pb-2"
              actions={
                <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#0A110D]" role="group" aria-label="Coverage filter">
                  {COVERAGE_FILTERS.map(([k, l]) => (
                    <button key={k} type="button" aria-pressed={coverageFilter === k} onClick={() => setCoverageFilter(k)} className={chipCls(coverageFilter === k)}>
                      {l}
                    </button>
                  ))}
                </div>
              }
            >
              {coverageRows.length === 0 ? (
                <ChartEmpty>{coverageFilter === 'missing' ? 'Every designation has an active template.' : 'No designations to show.'}</ChartEmpty>
              ) : (
                <div className="max-h-[360px] overflow-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="sticky top-0 bg-white dark:bg-[#111D17]">
                      <tr className="border-b border-slate-100 text-left text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                        <th className="px-5 py-2 font-medium">Designation</th>
                        <th className="px-3 py-2 font-medium">Department</th>
                        <th className="px-3 py-2 text-right font-medium">Employees</th>
                        <th className="px-3 py-2 font-medium">Template used</th>
                        <th className="px-5 py-2" aria-label="Actions" />
                      </tr>
                    </thead>
                    <tbody>
                      {coverageRows.map((r) => (
                        <tr key={r.designationId} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-[#1A3125] dark:hover:bg-[#13221B]">
                          <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-white">{r.title}</td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{r.department || '—'}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-slate-900 dark:text-white">{r.employeeCount}</td>
                          <td className="px-3 py-2.5">
                            {r.template ? (
                              <span className="text-slate-700 dark:text-slate-200">
                                {r.template.name} <span className="text-xs text-slate-500 dark:text-slate-400">· {r.template.kpiCount} KPIs</span>
                              </span>
                            ) : (
                              <span className="flex flex-col gap-1">
                                <StatusPill status={r.employeeCount ? 'warning' : 'neutral'} icon={AlertTriangle}>
                                  No template
                                </StatusPill>
                                {r.employeeCount > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">These employees get a review with no KPIs</span>}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            {!r.template && (
                              <Can perform="performance.template.manage">
                                <button type="button" onClick={() => openCreate(r.designationId)} className={tintBtn.emerald}>
                                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Create template
                                </button>
                              </Can>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ChartCard>
          </div>
        )}
      </Section>

      {/* Template list */}
      <Section title="Templates" subtitle={`${templates.length} shown${filtersOn ? ' with the current filters' : ''}.`} actions={<LayoutToggle value={layout} onChange={setLayout} />}>
        <div className={`${cardCls} flex flex-col gap-2 p-3 md:flex-row md:items-center`}>
          <label className="relative flex-1">
            <span className="sr-only">Search templates</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by template name" className={`${inputCls} pl-9`} />
          </label>
          <label className="md:w-56">
            <span className="sr-only">Designation</span>
            <Select value={selectedDesignation} onChange={(e) => setSelectedDesignation(e.target.value)} className={inputCls}>
              <option value="">All designations</option>
              {designations.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.title}
                </option>
              ))}
            </Select>
          </label>
          <label className="md:w-40">
            <span className="sr-only">Status</span>
            <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={inputCls}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </label>
          {filtersOn && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedDesignation('');
                setStatusFilter('all');
              }}
              className={btn.ghost}
            >
              Clear
            </button>
          )}
        </div>

        {list.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className={`${cardCls} h-56 animate-pulse`} />
            ))}
          </div>
        ) : list.error ? (
          <div className={`${cardCls} p-6 text-sm text-slate-600 dark:text-slate-300`}>{list.error?.data?.message || 'Could not load templates. Refresh to try again.'}</div>
        ) : templates.length === 0 ? (
          <div className={`${cardCls} border-dashed p-10 text-center`}>
            <Target className="mx-auto h-8 w-8 text-[#00C471]" aria-hidden="true" />
            <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-white">{filtersOn ? 'No templates match these filters' : 'No KPI templates yet'}</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {filtersOn ? 'Try a different search or clear the filters.' : 'Create a template for each designation so people get KPIs when a review cycle launches.'}
            </p>
            {!filtersOn && (
              <Can perform="performance.template.manage">
                <button type="button" onClick={() => openCreate()} className={`${btn.primary} mt-4`}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Create first template
                </button>
              </Can>
            )}
          </div>
        ) : layout === 'cards' ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((tpl) => (
              <motion.article key={tpl._id} whileHover={reduce ? undefined : { y: -2 }} transition={springs.snappy} className={`${cardCls} flex flex-col gap-4 p-5 transition-shadow hover:shadow-md`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" onClick={() => setDetailTemplate(tpl)} className="block max-w-full cursor-pointer truncate text-left text-base font-semibold text-slate-900 hover:text-[#049856] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 dark:text-white dark:hover:text-emerald-300" title={tpl.name}>
                      {tpl.name}
                    </button>
                    <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">{desigLabel(tpl)}</p>
                  </div>
                  <StatusPill status={tpl.isActive ? 'good' : 'neutral'}>{tpl.isActive ? 'Active' : 'Inactive'}</StatusPill>
                </div>
                {tpl.description && <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{tpl.description}</p>}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tpl.kpis?.length || 0} KPI{tpl.kpis?.length === 1 ? '' : 's'} · weight split
                  </p>
                  <WeightBar kpis={tpl.kpis} />
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#1A3125]">
                  <div className="min-w-0 text-xs text-slate-500 dark:text-slate-400">
                    <p>
                      Used in <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{tpl.usageCount || 0}</span> review{tpl.usageCount === 1 ? '' : 's'}
                    </p>
                    <p className="truncate">
                      {tpl.createdBy?.name || 'Unknown'} · {timeAgo(tpl.createdAt)}
                    </p>
                  </div>
                  {actions(tpl)}
                </div>
              </motion.article>
            ))}
          </div>
        ) : (
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Template</th>
                  <th className="px-3 py-2.5 font-medium">Designation</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 text-right font-medium">KPIs</th>
                  <th className="w-48 px-3 py-2.5 font-medium">Weight split</th>
                  <th className="px-3 py-2.5 text-right font-medium">Reviews</th>
                  <th className="px-3 py-2.5 font-medium">Created</th>
                  <th className="px-5 py-2.5" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {templates.map((tpl) => (
                  <tr key={tpl._id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-[#1A3125] dark:hover:bg-[#13221B]">
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{tpl.name}</td>
                    <td className="px-3 py-3 text-slate-700 dark:text-slate-300">{desigLabel(tpl)}</td>
                    <td className="px-3 py-3">
                      <StatusPill status={tpl.isActive ? 'good' : 'neutral'}>{tpl.isActive ? 'Active' : 'Inactive'}</StatusPill>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-900 dark:text-white">{tpl.kpis?.length || 0}</td>
                    <td className="px-3 py-3">
                      <WeightBar kpis={tpl.kpis} legend={0} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-900 dark:text-white">{tpl.usageCount || 0}</td>
                    <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {tpl.createdBy?.name || 'Unknown'}
                      <span className="block text-slate-500 dark:text-slate-400">{timeAgo(tpl.createdAt)}</span>
                    </td>
                    <td className="px-5 py-3">{actions(tpl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <KpiTemplateDetailModal isOpen={Boolean(detailTemplate)} onClose={() => setDetailTemplate(null)} template={detailTemplate} onEdit={openEdit} />

      <KpiTemplateModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} template={editingTemplate} defaultDesignationId={prefillDesignation} />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete this template?"
        message={
          deleteTarget?.usageCount > 0
            ? `"${deleteTarget.name}" was used to create ${deleteTarget.usageCount} review${deleteTarget.usageCount === 1 ? '' : 's'}. Those reviews keep their KPIs; only future cycles stop using this template.`
            : `"${deleteTarget?.name}" has not been used in any review yet. Future cycles will no longer use it.`
        }
        confirmText="Delete template"
        isDestructive
        isLoading={isDeleting}
      />
    </motion.div>
  );
};
