/**
 * @file AssetsPage.jsx
 * @description The asset register: what the company owns and what it is worth, how much is in use,
 * what needs attention (repairs, problems, cover ending), and every asset with filters, paging,
 * CSV export and the actions the viewer's permissions allow.
 * - asset.view (department or wider) opens the register; own-scope viewers are sent to My Assets
 * - asset.create adds assets; asset.assign hands over and takes back; asset.manage does the rest
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Archive, ChevronLeft, ChevronRight, Download, Plus, RotateCcw, Search } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Avatar, CountUp, StaggerList, StaggerItem, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { assetApi, useGetAssetsQuery, useGetAssetSummaryQuery, useRestoreAssetMutation, usePermanentDeleteAssetMutation } from '../assetApi.js';
import AssetDetailModal from '../components/AssetDetailModal.jsx';
import AssetArchiveDetailModal from '../components/AssetArchiveDetailModal.jsx';
import { useAssetFlows, useAssetPerms, AssetActions } from '../components/assetFlows.jsx';
import { TypeChart, RepairSpendChart, CountBars, Panel } from '../components/assetCharts.jsx';
import { AssetStatus, AssetTag, TypeIcon, CoverPill, STATUS, TYPES, typeLabel, day, pkr, personName } from '../components/assetParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const LIMIT = 20;
const selectCls = cn(inputCls, 'h-9 w-auto cursor-pointer pr-8 text-[13px]');

function toCsv(rows) {
  const cols = [
    ['Tag', (a) => a.assetTag],
    ['Name', (a) => a.name],
    ['Type', (a) => typeLabel(a.type)],
    ['Status', (a) => STATUS[a.status]?.label || a.status],
    ['Serial', (a) => a.serialNumber],
    ['Model', (a) => a.modelNumber],
    ['Held by', (a) => (a.assignedTo ? personName(a.assignedTo) : '')],
    ['Employee code', (a) => a.assignedTo?.employeeCode],
    ['Department', (a) => a.assignedTo?.departmentId?.name],
    ['Supplier', (a) => a.vendorName],
    ['Bought on', (a) => (a.purchaseDate ? day(a.purchaseDate) : '')],
    ['Cost (PKR)', (a) => (a.purchaseCostPaisa || 0) / 100],
    ['Worth today (PKR)', (a) => (a.bookValuePaisa || 0) / 100],
    ['Warranty ends', (a) => (a.warrantyExpiresAt ? day(a.warrantyExpiresAt) : '')],
    ['Licence ends', (a) => (a.licenseExpiresAt ? day(a.licenseExpiresAt) : '')],
    ['Open problem', (a) => (a.hasOpenIssue ? 'Yes' : '')]
  ];
  const esc = (v) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, get]) => esc(get(r))).join(','))].join('\n');
}

export default function AssetsPage() {
  const reduce = useReducedMotion();
  const { canScope } = usePermission();
  const perms = useAssetPerms();
  const flows = useAssetFlows();
  const [params, setParams] = useSearchParams();

  const [tab, setTab] = useState('active');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const expiringSoon = params.get('expiringSoon') === 'true';
  const openIssues = params.get('issues') === 'open';
  const [openId, setOpenId] = useState(null);
  const [archived, setArchived] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    ...(tab === 'archive' ? { archived: 'true' } : {}),
    ...(debounced ? { search: debounced } : {}),
    ...(type !== 'all' ? { type } : {}),
    ...(status !== 'all' && tab !== 'archive' ? { status } : {}),
    ...(expiringSoon ? { expiringSoon: 'true' } : {}),
    ...(openIssues ? { hasOpenIssue: 'true' } : {})
  };
  const listQ = useGetAssetsQuery({ page, limit: LIMIT, ...filters });
  const summaryQ = useGetAssetSummaryQuery(undefined, { skip: !perms.canManage });
  const [fetchAssets] = assetApi.endpoints.getAssets.useLazyQuery();
  const [restoreAsset, { isLoading: restoring }] = useRestoreAssetMutation();
  const [purgeAsset, { isLoading: purging }] = usePermanentDeleteAssetMutation();

  const rows = listQ.currentData?.data || [];
  const meta = listQ.currentData?.meta || {};
  const stats = meta.stats || {};
  const s = summaryQ.data?.data;

  const deptRows = useMemo(() => (s?.byDepartment || []).slice(0, 6).map((d) => ({ key: d.department, label: d.department, value: d.count, sub: pkr(d.bookValue) })), [s]);

  // Own-scope viewers (employees) have My Assets instead of the register
  if (!canScope('asset.view', 'department')) return <Navigate to="/assets/my" replace />;
  if (listQ.isLoading && !listQ.currentData) return <ScreenSkeleton variant="table" />;

  const setFlag = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = [];
      for (let p = 1; p <= 50; p++) {
        const res = await fetchAssets({ page: p, limit: 100, ...filters }).unwrap();
        all.push(...(res.data || []));
        if (p >= (res.meta?.pages || 1)) break;
      }
      const blob = new Blob([`﻿${toCsv(all)}`], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement('a'), { href: url, download: `asset_register_${new Date().toISOString().slice(0, 10)}.csv` }).click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('The register could not be exported. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const restore = async (a) => {
    try {
      await restoreAsset(a._id).unwrap();
      toast.success(`${a.name} is back in the store`);
      setArchived(null);
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be restored.');
    }
  };
  const purge = async (a) => {
    try {
      await purgeAsset(a._id).unwrap();
      toast.success(`${a.assetTag} deleted for good`);
      setArchived(null);
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be deleted.');
    }
  };

  const t = s?.totals;
  const kpis = t
    ? [
        { label: 'In service', value: t.inService, sub: `${s.byStatus.available} in the store, ${s.byStatus.under_repair} in repair` },
        { label: 'In use', value: t.utilisationPct, suffix: '%', sub: `${s.byStatus.assigned} with employees` },
        { label: 'Worth today', value: t.bookValuePaisa / 100, money: true, sub: `of ${pkr(t.purchaseCostPaisa)} paid, ${pkr(t.depreciatedPaisa)} written down` },
        { label: 'Open problems', value: t.openIssues, sub: t.openIssues ? 'reported by employees' : 'nothing reported', warn: t.openIssues > 0, onClick: () => setFlag('issues', openIssues ? '' : 'open') },
        { label: 'Cover ending', value: s.expiring.length, sub: `in 30 days; ${s.expired.warranty} warranties already ended`, warn: s.expiring.length > 0, onClick: () => setFlag('expiringSoon', expiringSoon ? '' : 'true') }
      ]
    : [
        { label: 'Assets', value: stats.total || 0, sub: 'in your view' },
        { label: 'In the store', value: stats.available || 0, sub: 'ready to hand over' },
        { label: 'With employees', value: stats.assigned || 0, sub: 'in use' },
        { label: 'Needs attention', value: stats.inRepair || 0, sub: 'in repair or with a problem' }
      ];

  const anyFilter = debounced || type !== 'all' || status !== 'all' || expiringSoon || openIssues;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset register"
        description="Every laptop, device and licence the company owns: who has it, what it is worth, and what needs attention."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton
              onRefresh={() => {
                listQ.refetch();
                if (perms.canManage) summaryQ.refetch();
              }}
              isFetching={listQ.isFetching || summaryQ.isFetching}
            />
            <button type="button" className={btn.quiet} onClick={exportCsv} disabled={exporting}>
              <Download className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            {perms.canCreate && (
              <button type="button" className={btn.primary} onClick={() => flows.open('new', null)}>
                <Plus className="h-4 w-4" /> Register an asset
              </button>
            )}
          </div>
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden', kpis.length === 5 ? 'md:grid-cols-3 xl:grid-cols-5' : 'lg:grid-cols-4')}>
        {kpis.map((k, i) => {
          const Body = k.onClick ? 'button' : 'div';
          return (
            <StaggerItem as="div" key={k.label} className={cn('border-slate-100 dark:border-[#1A3125]', i > 0 && 'border-l', i === 2 && 'max-md:border-l-0', i >= 2 && 'max-md:border-t', kpis.length === 5 && i >= 3 && 'md:max-xl:border-t', kpis.length === 5 && i === 3 && 'md:max-xl:border-l-0')}>
              <Body {...(k.onClick ? { type: 'button', onClick: k.onClick } : {})} className={cn('block w-full px-5 py-4 text-left', k.onClick && 'cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#13221B]')}>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{k.label}</dt>
                <dd className={cn('mt-1 text-xl font-bold tracking-tight', k.warn ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
                  {k.money && 'PKR '}
                  <CountUp value={k.value || 0} format={(v) => v.toLocaleString('en-PK')} />
                  {k.suffix}
                </dd>
                <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{k.sub}</dd>
              </Body>
            </StaggerItem>
          );
        })}
      </StaggerList>

      {s && (
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <TypeChart byType={s.byType} />
          <div className="grid gap-4">
            <RepairSpendChart months={s.repairsByMonth} />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <Panel title="Cover ending" subtitle="Warranties and licences, next 30 days">
                {s.expiring.length === 0 ? (
                  <p className="px-5 py-6 text-center text-sm text-slate-400">Nothing ends soon.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-[#1A3125]">
                    {s.expiring.slice(0, 5).map((x) => (
                      <li key={`${x._id}-${x.kind}`}>
                        <button type="button" onClick={() => setOpenId(x._id)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer">
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{x.name}</span>
                            <span className="block text-xs text-slate-500">
                              {x.assetTag}, {x.kind === 'license' ? 'licence' : 'warranty'}
                            </span>
                          </span>
                          <span className={cn('shrink-0 text-xs font-semibold tabular-nums', x.days <= 7 ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-300')}>{x.days} days</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title="Held by department" subtitle="Assets with employees">
                <CountBars rows={deptRows} empty="Nothing is handed out." />
              </Panel>
            </div>
          </div>
        </div>
      )}

      {/* The register */}
      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] xl:flex-row xl:items-end xl:justify-between">
          <div role="tablist" aria-label="Register" className="-mb-px flex gap-5">
            {[
              { key: 'active', label: 'Register', n: stats.total },
              ...(perms.canManage ? [{ key: 'archive', label: 'Archive', n: stats.archived }] : [])
            ].map((x) => {
              const on = tab === x.key;
              return (
                <button
                  key={x.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => {
                    setTab(x.key);
                    setPage(1);
                  }}
                  className={cn('relative flex items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {x.key === 'archive' && <Archive className="h-3.5 w-3.5" />}
                  {x.label}
                  {x.n !== undefined && <span className="min-w-[1.25rem] rounded-full bg-slate-100 px-1.5 text-center text-[11px] tabular-nums text-slate-500 dark:bg-white/5 dark:text-slate-400">{x.n}</span>}
                  {on && <motion.span layoutId="register-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input type="search" aria-label="Search the register" placeholder="Tag, name, serial or holder" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
            </div>
            <Select aria-label="Type" value={type} onChange={(e) => (setType(e.target.value), setPage(1))} className={selectCls}>
              <option value="all">All types</option>
              {Object.entries(TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
            {tab === 'active' && (
              <Select aria-label="Status" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className={selectCls}>
                <option value="all">All statuses</option>
                {Object.entries(STATUS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            )}
            {(expiringSoon || openIssues) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" /> {expiringSoon ? 'Cover ending in 30 days' : 'With an open problem'}
              </span>
            )}
            {anyFilter && (
              <button
                type="button"
                className={btn.ghost}
                onClick={() => {
                  setSearch('');
                  setType('all');
                  setStatus('all');
                  setParams({}, { replace: true });
                  setPage(1);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <caption className="sr-only">Asset register</caption>
            <thead className="bg-slate-50/70 text-xs text-slate-500 dark:bg-[#0E1A14] dark:text-slate-400">
              <tr>
                <th scope="col" className="px-5 py-2.5 text-left font-semibold">Asset</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">{tab === 'archive' ? 'Archived' : 'With'}</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Status</th>
                <th scope="col" className="px-3 py-2.5 text-left font-semibold">Cover</th>
                <th scope="col" className="px-3 py-2.5 text-right font-semibold">Worth today</th>
                <th scope="col" className="px-5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            {rows.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={6} className="px-5 py-14 text-center text-sm text-slate-500">
                    {listQ.isFetching ? 'Loading…' : anyFilter ? 'Nothing matches these filters.' : tab === 'archive' ? 'The archive is empty.' : 'Nothing registered yet.'}
                  </td>
                </tr>
              </tbody>
            ) : (
              <StaggerList as="tbody" key={`${tab}-${page}-${JSON.stringify(filters)}`} className={cn(listQ.isFetching && 'opacity-70')}>
                {rows.map((a) => (
                  <StaggerItem as="tr" key={a._id} className="border-t border-slate-100 hover:bg-slate-50/60 dark:border-[#1A3125] dark:hover:bg-[#13221B]/50">
                    <td className="px-5 py-3">
                      <button type="button" className="flex items-center gap-3 text-left cursor-pointer" onClick={() => (tab === 'archive' ? setArchived(a) : setOpenId(a._id))} aria-label={`Open ${a.assetTag}`}>
                        <TypeIcon type={a.type} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-slate-900 dark:text-white">{a.name}</span>
                          <span className="mt-0.5 flex items-center gap-1.5">
                            <AssetTag tag={a.assetTag} />
                            {a.hasOpenIssue && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-label="Open problem" />}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      {tab === 'archive' ? (
                        <span className="text-xs text-slate-500">{day(a.updatedAt)}</span>
                      ) : a.assignedTo ? (
                        <span className="flex items-center gap-2">
                          <Avatar name={personName(a.assignedTo)} src={a.assignedTo.avatar} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-slate-900 dark:text-white">{personName(a.assignedTo)}</span>
                            <span className="block truncate text-xs text-slate-500">{a.assignedTo.departmentId?.name || a.assignedTo.employeeCode}</span>
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">{a.status === 'available' ? 'Store' : '—'}</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <AssetStatus status={a.status} />
                    </td>
                    <td className="px-3 py-3">
                      <CoverPill date={a.type === 'software_license' ? a.licenseExpiresAt || a.warrantyExpiresAt : a.warrantyExpiresAt || a.licenseExpiresAt} />
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">
                      <span className="font-semibold text-slate-900 dark:text-white">{pkr(a.bookValuePaisa)}</span>
                      {a.purchaseCostPaisa ? <span className="block text-xs text-slate-400">of {pkr(a.purchaseCostPaisa)}</span> : null}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1">
                        {tab === 'archive' ? (
                          perms.canManage && (
                            <button type="button" className={btn.ghost} onClick={() => restore(a)} disabled={restoring}>
                              <RotateCcw className="h-3.5 w-3.5" /> Restore
                            </button>
                          )
                        ) : (
                          <AssetActions asset={a} open={flows.open} perms={{ ...perms, canManage: false }} compact />
                        )}
                        <button type="button" className={btn.ghost} onClick={() => (tab === 'archive' ? setArchived(a) : setOpenId(a._id))} aria-label={`Details of ${a.assetTag}`}>
                          Details <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </StaggerItem>
                ))}
              </StaggerList>
            )}
          </table>
        </div>

        {(meta.pages || 1) > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#1A3125]">
            <span>
              Page {meta.page} of {meta.pages}, {meta.total} assets
            </span>
            <div className="flex gap-2">
              <button type="button" className={btn.quiet} disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </button>
              <button type="button" className={btn.quiet} disabled={page >= meta.pages} onClick={() => setPage((x) => x + 1)}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      <AssetDetailModal assetId={openId} onClose={() => setOpenId(null)} open={flows.open} perms={perms} showPageLink />
      <AssetArchiveDetailModal isOpen={Boolean(archived)} onClose={() => setArchived(null)} asset={archived} onRevert={restore} onPermanentDelete={purge} busy={restoring || purging} />
      {flows.element}
    </div>
  );
}
