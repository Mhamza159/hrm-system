/**
 * @file MyAssetsPage.jsx
 * @description An employee's own equipment: what they hold and what it is worth, warranty cover,
 * problems they reported and where those stand, and the equipment they have asked for.
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { toast } from 'sonner';
import { AlertTriangle, ChevronRight, PackageOpen, Plus, Search } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { CountUp, StaggerList, StaggerItem, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { useGetMyAssetsQuery, useGetAssetRequestsQuery, useCancelAssetRequestMutation } from '../assetApi.js';
import AssetDetailModal from '../components/AssetDetailModal.jsx';
import AssetRequestModal from '../components/AssetRequestModal.jsx';
import { useAssetFlows } from '../components/assetFlows.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { AssetStatus, AssetTag, TypeIcon, Pill, CoverPill, RequestStatus, ISSUE_STATUS, ISSUE_TYPES, CONDITION, specLine, typeLabel, day, pkr, coverState } from '../components/assetParts.jsx';

const FILTERS = [
  { key: 'all', label: 'All', test: () => true },
  { key: 'hardware', label: 'Devices', test: (a) => a.type !== 'software_license' },
  { key: 'licences', label: 'Licences', test: (a) => a.type === 'software_license' },
  { key: 'attention', label: 'Needs attention', test: (a) => a.status === 'under_repair' || a.hasOpenIssue || ['red', 'amber'].includes(coverState(a.warrantyExpiresAt || a.licenseExpiresAt)?.tone) }
];

export default function MyAssetsPage() {
  const reduce = useReducedMotion();
  const { can } = usePermission();
  const { user } = useAuth();
  const flows = useAssetFlows();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [requesting, setRequesting] = useState(false);

  const { data, isLoading, isFetching, error, refetch } = useGetMyAssetsQuery();
  const canRequest = can('asset.request', 'AssetRequest');
  const reqQ = useGetAssetRequestsQuery(undefined, { skip: !canRequest });
  const [cancelRequest, { isLoading: cancelling }] = useCancelAssetRequestMutation();
  const assets = useMemo(() => data?.data || [], [data]);

  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter) || FILTERS[0];
    const term = q.trim().toLowerCase();
    return assets.filter((a) => f.test(a) && (!term || [a.assetTag, a.name, a.serialNumber, a.modelNumber].some((v) => (v || '').toLowerCase().includes(term))));
  }, [assets, filter, q]);

  if (isLoading && !data) return <ScreenSkeleton variant="table" />;

  const value = assets.reduce((s, a) => s + (a.bookValuePaisa || 0), 0);
  const issues = assets.flatMap((a) => (a.myIssues || []).map((i) => ({ ...i, asset: a }))).sort((x, y) => new Date(y.reportedAt) - new Date(x.reportedAt));
  const openIssues = issues.filter((i) => i.status !== 'resolved').length;
  const nextCover = assets
    .map((a) => ({ a, d: a.warrantyExpiresAt || a.licenseExpiresAt }))
    .filter((x) => x.d && new Date(x.d) >= new Date())
    .sort((x, y) => new Date(x.d) - new Date(y.d))[0];
  const myRequests = (reqQ.data?.data || []).filter((r) => r.status === 'pending' || Date.now() - new Date(r.updatedAt) < 30 * 86400000);
  const holder = openId ? assets.find((a) => a._id === openId) : null;

  const stats = [
    { label: 'In your care', value: assets.length, sub: `${assets.filter((a) => a.type !== 'software_license').length} devices, ${assets.filter((a) => a.type === 'software_license').length} licences` },
    { label: 'Worth today', value: value / 100, money: true, sub: 'what the company values them at' },
    { label: 'Open problems', value: openIssues, sub: openIssues ? 'HR is on it' : 'nothing reported', warn: openIssues > 0 },
    { label: 'Next cover ending', text: nextCover ? day(nextCover.d) : 'None soon', sub: nextCover ? nextCover.a.name : 'warranties and licences are fine' }
  ];

  const withdraw = async (r) => {
    try {
      await cancelRequest({ id: r._id }).unwrap();
      toast.success('Request withdrawn');
    } catch (err) {
      toast.error(err?.data?.message || 'The request could not be withdrawn.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My equipment"
        description="Company equipment and licences you hold. Report a problem here and HR will pick it up."
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton
              onRefresh={() => {
                refetch();
                if (canRequest) reqQ.refetch();
              }}
              isFetching={isFetching || reqQ.isFetching}
            />
            <Can I="asset.request" a="AssetRequest">
              <button type="button" className={btn.primary} onClick={() => setRequesting(true)}>
                <Plus className="h-4 w-4" /> Request equipment
              </button>
            </Can>
          </div>
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden lg:grid-cols-4')}>
        {stats.map((s, i) => (
          <StaggerItem as="div" key={s.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{s.label}</dt>
            <dd className={cn('mt-1 text-xl font-bold tracking-tight', s.warn ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
              {s.text ?? (
                <>
                  {s.money && 'PKR '}
                  <CountUp value={s.value} format={(v) => v.toLocaleString('en-PK')} />
                </>
              )}
            </dd>
            <dd className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{s.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Filter equipment" className="-mb-px flex gap-5 overflow-x-auto">
            {FILTERS.map((f) => {
              const on = f.key === filter;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f.key)}
                  className={cn('relative flex shrink-0 items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {f.label}
                  <span className="min-w-[1.25rem] rounded-full bg-slate-100 px-1.5 text-center text-[11px] tabular-nums text-slate-500 dark:bg-white/5 dark:text-slate-400">{assets.filter(f.test).length}</span>
                  {on && <motion.span layoutId="my-assets-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search my equipment" placeholder="Tag, name or serial" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {error ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Your equipment could not be loaded</p>
            <button type="button" onClick={refetch} className={cn(btn.quiet, 'mt-3')}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
              <PackageOpen className="h-6 w-6" />
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">{assets.length ? 'Nothing here' : 'You do not hold any company equipment'}</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{assets.length ? 'Try another tab or search.' : 'When HR hands you a laptop, phone or licence it shows up here.'}</p>
          </div>
        ) : (
          <StaggerList key={filter} className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((a) => {
              const problem = a.myIssues?.find((i) => i.status !== 'resolved');
              const canReport = a.status === 'assigned' && !a.hasReportedIssueInCycle;
              return (
                <StaggerItem key={a._id} className="flex flex-col rounded-xl border border-slate-200 p-4 transition-colors hover:border-[#00C471]/50 dark:border-[#1A3125]">
                  <button type="button" onClick={() => setOpenId(a._id)} className="flex-1 text-left cursor-pointer" aria-label={`Open ${a.name}`}>
                    <div className="flex items-start gap-3">
                      <TypeIcon type={a.type} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{a.name}</p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">{specLine(a.specifications) || typeLabel(a.type)}</p>
                      </div>
                      <AssetStatus status={a.status} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <AssetTag tag={a.assetTag} />
                      <CoverPill date={a.warrantyExpiresAt || a.licenseExpiresAt} />
                    </div>
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      {a.assignedAt ? `Yours since ${day(a.assignedAt)}` : 'Assigned to you'}
                      {a.assignedCondition ? `, handed over ${CONDITION[a.assignedCondition]?.toLowerCase() || a.assignedCondition}` : ''}
                    </p>
                    {problem && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5" /> {ISSUE_TYPES[problem.issueType]}: {ISSUE_STATUS[problem.status]?.label.toLowerCase()}
                      </p>
                    )}
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-[#1A3125]">
                    {canReport ? (
                      <button type="button" className={btn.ghost} onClick={() => flows.open('report', a)}>
                        <AlertTriangle className="h-3.5 w-3.5" /> Report a problem
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">{a.status === 'under_repair' ? 'Being repaired' : a.hasReportedIssueInCycle ? 'Problem already reported' : ''}</span>
                    )}
                    <button type="button" className={btn.ghost} onClick={() => setOpenId(a._id)}>
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={cn(cardCls, 'p-5')}>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Problems you reported</h2>
          {issues.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">None. If something stops working, report it from the device card.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-[#1A3125]">
              {issues.slice(0, 6).map((i) => (
                <li key={i._id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                      {ISSUE_TYPES[i.issueType]} <span className="font-normal text-slate-500">on {i.asset.name}</span>
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{i.resolutionNotes || i.description}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <Pill meta={ISSUE_STATUS[i.status]} />
                    <p className="mt-1 text-[11px] text-slate-400">{day(i.reportedAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {canRequest && (
          <section className={cn(cardCls, 'p-5')}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Your requests</h2>
              <button type="button" className={btn.ghost} onClick={() => setRequesting(true)}>
                <Plus className="h-3.5 w-3.5" /> New
              </button>
            </div>
            {myRequests.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Need a second screen or a phone for work? Ask for it and HR will allocate one.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-[#1A3125]">
                {myRequests.slice(0, 6).map((r) => (
                  <li key={r._id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{typeLabel(r.assetType)}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {r.status === 'rejected' && r.rejectionReason ? `Declined: ${r.rejectionReason}` : r.allocatedAssetId ? `${r.allocatedAssetId.name} (${r.allocatedAssetId.assetTag})` : `Asked ${day(r.createdAt)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <RequestStatus status={r.status} />
                      {r.status === 'pending' && String(r.requestedBy?._id || r.requestedBy) === String(user?._id || user?.id) && (
                        <button type="button" className={btn.ghost} onClick={() => withdraw(r)} disabled={cancelling}>
                          Withdraw
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <AssetDetailModal
        assetId={openId}
        onClose={() => setOpenId(null)}
        open={flows.open}
        perms={{ canAssign: false, canManage: false }}
        isHolder
        holderFacts={holder ? { hasReportedIssueInCycle: holder.hasReportedIssueInCycle } : undefined}
      />
      <AssetRequestModal isOpen={requesting} onClose={() => setRequesting(false)} />
      {flows.element}
    </div>
  );
}
