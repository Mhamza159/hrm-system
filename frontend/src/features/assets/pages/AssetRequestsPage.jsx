/**
 * @file AssetRequestsPage.jsx
 * @description Equipment requests. Employees see their own; managers their department's; HR all.
 * HR allocates a matching asset from the store or declines with a reason; whoever raised a request
 * can withdraw it while it waits.
 * - asset.request raises requests; asset.manage allocates and declines
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Inbox, PackageCheck, Plus, Search, XCircle } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { Avatar, CountUp, Dialog, Field, StaggerList, StaggerItem, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { useAuth } from '../../../hooks/useAuth.js';
import { springs } from '../../../lib/motion.js';
import { cn } from '../../../lib/utils.js';
import { useGetAssetRequestsQuery, useGetAssetsQuery, useApproveAssetRequestMutation, useRejectAssetRequestMutation, useCancelAssetRequestMutation } from '../assetApi.js';
import AssetRequestModal from '../components/AssetRequestModal.jsx';
import { useAssetPerms } from '../components/assetFlows.jsx';
import { AssetTag, TypeIcon, Pill, RequestStatus, CoverPill, PRIORITY, typeLabel, specLine, day, pkr, personName } from '../components/assetParts.jsx';

const TABS = [
  { key: 'pending', label: 'Waiting', test: (r) => r.status === 'pending' },
  { key: 'approved', label: 'Allocated', test: (r) => ['approved', 'allocated'].includes(r.status) },
  { key: 'rejected', label: 'Declined', test: (r) => r.status === 'rejected' },
  { key: 'cancelled', label: 'Withdrawn', test: (r) => r.status === 'cancelled' },
  { key: 'all', label: 'All', test: () => true }
];
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const ageDays = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);

/** Pick an asset of the requested type from the store. */
function AllocateDialog({ request, onClose }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState('');
  const { currentData, isFetching } = useGetAssetsQuery({ status: 'available', type: request?.assetType, limit: 100 }, { skip: !request });
  const [approve, { isLoading }] = useApproveAssetRequestMutation();
  useEffect(() => {
    setQ('');
    setPicked('');
  }, [request?._id]);
  if (!request) return <Dialog open={false} onClose={onClose} />;
  const stock = (currentData?.data || []).filter((a) => !q.trim() || [a.assetTag, a.name, a.serialNumber, a.modelNumber].some((v) => (v || '').toLowerCase().includes(q.trim().toLowerCase())));
  const chosen = stock.find((a) => a._id === picked);

  const submit = async () => {
    try {
      await approve({ id: request._id, allocatedAssetId: picked }).unwrap();
      toast.success(`${chosen?.name || 'Asset'} allocated to ${personName(request.employeeId)}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be allocated.');
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      busy={isLoading}
      icon={PackageCheck}
      width="max-w-2xl"
      title={`Allocate a ${typeLabel(request.assetType).toLowerCase()}`}
      subtitle={`For ${personName(request.employeeId)}, ${PRIORITY[request.priority]?.label.toLowerCase()} priority`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading || !picked}>
            {isLoading ? 'Allocating…' : chosen ? `Hand over ${chosen.assetTag}` : 'Choose an asset'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {(request.specificationsRequired || request.justification) && (
          <section className="rounded-xl bg-slate-50 px-4 py-3 text-xs dark:bg-[#0A110D]">
            {request.specificationsRequired && (
              <p className="text-slate-700 dark:text-slate-300">
                <b>Needs:</b> {request.specificationsRequired}
              </p>
            )}
            <p className="mt-1 text-slate-600 dark:text-slate-400">“{request.justification}”</p>
          </section>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input type="search" aria-label="Search the store" placeholder="Tag, name, model or serial" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
        </div>
        {isFetching && !currentData ? (
          <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-[#13221B]" />
        ) : stock.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-[#1A3125]">
            {currentData?.data?.length ? 'Nothing matches the search.' : `No ${typeLabel(request.assetType).toLowerCase()} is in the store. Register one, or take one back, then allocate.`}
          </p>
        ) : (
          <ul role="radiogroup" aria-label="Available assets" className="grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {stock.map((a) => {
              const on = picked === a._id;
              return (
                <li key={a._id}>
                  <label className={cn('flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40', on ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 hover:border-slate-300 dark:border-[#1A3125]')}>
                    <input type="radio" name="allocate-asset" className="sr-only" checked={on} onChange={() => setPicked(a._id)} />
                    <TypeIcon type={a.type} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-900 dark:text-white">{a.name}</span>
                      <span className="mt-0.5 block">
                        <AssetTag tag={a.assetTag} />
                      </span>
                      <span className="mt-1 block truncate text-xs text-slate-500">{specLine(a.specifications) || a.modelNumber || a.serialNumber}</span>
                      <span className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <CoverPill date={a.warrantyExpiresAt || a.licenseExpiresAt} /> {a.bookValuePaisa ? pkr(a.bookValuePaisa) : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function DeclineDialog({ request, onClose }) {
  const [reason, setReason] = useState('');
  const [reject, { isLoading }] = useRejectAssetRequestMutation();
  useEffect(() => setReason(''), [request?._id]);
  if (!request) return <Dialog open={false} onClose={onClose} />;
  const submit = async () => {
    try {
      await reject({ id: request._id, rejectionReason: reason.trim() }).unwrap();
      toast.success('Request declined; the requester has been told');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The request could not be declined.');
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      busy={isLoading}
      icon={XCircle}
      title="Decline this request"
      subtitle={`${typeLabel(request.assetType)} for ${personName(request.employeeId)}`}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.danger} onClick={submit} disabled={isLoading || reason.trim().length < 3}>
            {isLoading ? 'Declining…' : 'Decline'}
          </button>
        </>
      }
    >
      <Field label="Reason" htmlFor="decline-reason" hint="The person who asked sees this.">
        <textarea id="decline-reason" rows={3} maxLength={500} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. A spare monitor is already in the team room" />
      </Field>
    </Dialog>
  );
}

function RequestDetail({ request, onClose }) {
  if (!request) return <Dialog open={false} onClose={onClose} />;
  const rows = [
    ['For', `${personName(request.employeeId)}${request.employeeId?.employeeCode ? ` (${request.employeeId.employeeCode})` : ''}`],
    ['Department', request.departmentId?.name],
    ['Asked by', request.requestedByName || request.requestedBy?.email],
    ['Asked on', day(request.createdAt)],
    ['Priority', PRIORITY[request.priority]?.label],
    ['Needs', request.specificationsRequired],
    ['Why', request.justification],
    ['Allocated', request.allocatedAssetId ? `${request.allocatedAssetId.name} (${request.allocatedAssetId.assetTag})` : null],
    ['Decided on', request.approvedAt ? day(request.approvedAt) : null],
    ['Declined because', request.status === 'rejected' ? request.rejectionReason : null],
    ['Withdrawn', request.status === 'cancelled' ? `${day(request.cancelledAt)}${request.cancelReason ? `: ${request.cancelReason}` : ''}` : null]
  ].filter(([, v]) => v);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${typeLabel(request.assetType)} request`}
      subtitle={<RequestStatus status={request.status} className="mt-1" />}
      footer={
        <button type="button" className={btn.quiet} onClick={onClose}>
          Close
        </button>
      }
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className={cn('min-w-0', ['Why', 'Needs', 'Declined because'].includes(k) && 'sm:col-span-2')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
            <dd className="mt-0.5 break-words text-[13px] font-medium text-slate-900 dark:text-white">{v}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

export default function AssetRequestsPage() {
  const reduce = useReducedMotion();
  const { user } = useAuth();
  const perms = useAssetPerms();
  const [tab, setTab] = useState('pending');
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [allocating, setAllocating] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [viewing, setViewing] = useState(null);
  const { data, isLoading, isFetching, error, refetch } = useGetAssetRequestsQuery();
  const [cancel, { isLoading: cancelling }] = useCancelAssetRequestMutation();
  const requests = useMemo(() => data?.data || [], [data]);
  const me = String(user?._id || user?.id || '');

  const rows = useMemo(() => {
    const t = TABS.find((x) => x.key === tab) || TABS[0];
    const term = q.trim().toLowerCase();
    return requests
      .filter((r) => t.test(r) && (!term || [personName(r.employeeId), r.employeeId?.employeeCode, typeLabel(r.assetType), r.departmentId?.name, r.requestedByName, r.justification].some((v) => (v || '').toLowerCase().includes(term))))
      .sort((a, b) => (tab === 'pending' ? RANK[a.priority] - RANK[b.priority] || new Date(a.createdAt) - new Date(b.createdAt) : new Date(b.createdAt) - new Date(a.createdAt)));
  }, [requests, tab, q]);

  if (isLoading && !data) return <ScreenSkeleton variant="table" />;

  const pending = requests.filter((r) => r.status === 'pending');
  const decided = requests.filter((r) => r.approvedAt && ['approved', 'allocated', 'rejected'].includes(r.status));
  const avgDecide = decided.length ? Math.round((decided.reduce((s, r) => s + (new Date(r.approvedAt) - new Date(r.createdAt)), 0) / decided.length / 86400000) * 10) / 10 : null;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const stats = [
    { label: 'Waiting', value: pending.length, sub: pending.some((r) => r.priority === 'urgent') ? `${pending.filter((r) => r.priority === 'urgent').length} urgent` : 'none urgent', warn: pending.some((r) => r.priority === 'urgent') },
    { label: 'Allocated this month', value: requests.filter((r) => ['approved', 'allocated'].includes(r.status) && new Date(r.approvedAt) >= monthStart).length, sub: `${requests.filter((r) => ['approved', 'allocated'].includes(r.status)).length} in total` },
    { label: 'Declined', value: requests.filter((r) => r.status === 'rejected').length, sub: `${requests.filter((r) => r.status === 'cancelled').length} withdrawn` },
    { label: 'Time to decide', value: avgDecide ?? 0, text: avgDecide === null ? '—' : null, unit: 'days', sub: 'on average' }
  ];

  const withdraw = async (r) => {
    try {
      await cancel({ id: r._id }).unwrap();
      toast.success('Request withdrawn');
    } catch (err) {
      toast.error(err?.data?.message || 'The request could not be withdrawn.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Equipment requests"
        description={perms.canManage ? 'Requests from across the company. Allocate from the store or decline with a reason.' : 'Equipment you or your team asked for, and where each request stands.'}
        actions={
          <div className="flex items-center gap-2">
            <RefreshButton onRefresh={refetch} isFetching={isFetching} />
            <Can I="asset.request" a="AssetRequest">
              <button type="button" className={btn.primary} onClick={() => setNewOpen(true)}>
                <Plus className="h-4 w-4" /> New request
              </button>
            </Can>
          </div>
        }
      />

      <StaggerList as="dl" className={cn(cardCls, 'grid grid-cols-2 overflow-hidden lg:grid-cols-4')}>
        {stats.map((s, i) => (
          <StaggerItem as="div" key={s.label} className={cn('border-slate-100 px-5 py-4 dark:border-[#1A3125]', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t', i === 2 && 'max-lg:border-l-0')}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{s.label}</dt>
            <dd className={cn('mt-1 text-2xl font-bold tabular-nums', s.warn ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white')}>
              {s.text ?? <CountUp value={s.value} />}
              {s.unit && !s.text && <span className="ml-1 text-sm font-semibold text-slate-500">{s.unit}</span>}
            </dd>
            <dd className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.sub}</dd>
          </StaggerItem>
        ))}
      </StaggerList>

      <section className={cardCls}>
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 pt-3 dark:border-[#1A3125] lg:flex-row lg:items-end lg:justify-between">
          <div role="tablist" aria-label="Requests" className="-mb-px flex gap-5 overflow-x-auto">
            {TABS.map((t) => {
              const on = tab === t.key;
              const n = requests.filter(t.test).length;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.key)}
                  className={cn('relative flex shrink-0 items-center gap-2 pb-3 text-[13px] font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
                >
                  {t.label}
                  <span className={cn('min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] tabular-nums', t.key === 'pending' && n ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400')}>{n}</span>
                  {on && <motion.span layoutId="requests-tab" transition={reduce ? { duration: 0 } : springs.snappy} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#00C471]" />}
                </button>
              );
            })}
          </div>
          <div className="relative pb-3 lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-[calc(50%-6px)] h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" aria-label="Search requests" placeholder="Name, type or department" value={q} onChange={(e) => setQ(e.target.value)} className={cn(inputCls, 'h-9 pl-9 text-[13px]')} />
          </div>
        </div>

        {error ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">Requests could not be loaded</p>
            <button type="button" onClick={refetch} className={cn(btn.quiet, 'mt-3')}>
              Try again
            </button>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Inbox className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">{q ? 'No matching requests' : tab === 'pending' ? 'Nothing is waiting' : 'No requests here'}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{q ? 'Try another search.' : 'New requests appear here as they come in.'}</p>
          </div>
        ) : (
          <StaggerList key={tab} className="divide-y divide-slate-100 dark:divide-[#1A3125]">
            {rows.map((r) => {
              const mine = String(r.requestedBy?._id || r.requestedBy) === me;
              const age = ageDays(r.createdAt);
              return (
                <StaggerItem key={r._id} className="grid items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-[#13221B]/60 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_auto]">
                  <div className="flex min-w-0 items-center gap-3">
                    <TypeIcon type={r.assetType} />
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-white">
                        {typeLabel(r.assetType)} <Pill meta={PRIORITY[r.priority]} />
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={r.justification}>
                        {r.specificationsRequired || r.justification}
                      </p>
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={personName(r.employeeId)} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-slate-900 dark:text-white">{personName(r.employeeId)}</p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {r.departmentId?.name}
                        {r.requestedByName && !mine && String(r.employeeId?.userId) !== String(r.requestedBy?._id) ? `, asked by ${r.requestedByName}` : mine ? ', asked by you' : ''}
                      </p>
                    </div>
                  </div>
                  <div>
                    <RequestStatus status={r.status} />
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {r.status === 'pending' ? <span className={cn(age > 3 && 'font-semibold text-amber-700 dark:text-amber-300')}>waiting {age ? `${age} day${age === 1 ? '' : 's'}` : 'since today'}</span> : r.allocatedAssetId ? r.allocatedAssetId.assetTag : day(r.updatedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 lg:justify-end">
                    {r.status === 'pending' && perms.canManage && (
                      <>
                        <button type="button" className={btn.primary} onClick={() => setAllocating(r)}>
                          <PackageCheck className="h-3.5 w-3.5" /> Allocate
                        </button>
                        <button type="button" className={btn.quiet} onClick={() => setDeclining(r)}>
                          Decline
                        </button>
                      </>
                    )}
                    {r.status === 'pending' && mine && !perms.canManage && (
                      <button type="button" className={btn.quiet} onClick={() => withdraw(r)} disabled={cancelling}>
                        Withdraw
                      </button>
                    )}
                    <button type="button" className={btn.ghost} onClick={() => setViewing(r)} aria-label={`Details of the ${typeLabel(r.assetType)} request for ${personName(r.employeeId)}`}>
                      Details <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        )}
      </section>

      <AssetRequestModal isOpen={newOpen} onClose={() => setNewOpen(false)} />
      {allocating && <AllocateDialog request={allocating} onClose={() => setAllocating(null)} />}
      {declining && <DeclineDialog request={declining} onClose={() => setDeclining(null)} />}
      {viewing && <RequestDetail request={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
