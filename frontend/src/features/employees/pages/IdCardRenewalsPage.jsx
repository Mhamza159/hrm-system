/**
 * @file IdCardRenewalsPage.jsx
 * @description HR worklist for employee ID cards: expired, expiring within 30 days, and employee
 * renewal requests. Renew one card or a selection; each renewal issues the next card version from today.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, RefreshCw, Search, CreditCard, Loader2 } from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { BackButton } from '../../../components/common/BackButton.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Checkbox } from '../../../components/common/Checkbox.jsx';
import { Avatar, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { tabBarCls, tabCls } from '../../projects/components/projectParts.jsx';
import { useGetIdCardRenewalsQuery, useRenewIdCardsMutation } from '../employeesApi.js';
import { IdCardStateChip, fmtCardDate } from '../components/idCardParts.jsx';

const TABS = [
  { key: 'expired', label: 'Expired', empty: 'No expired cards. Every current employee has a valid card.' },
  { key: 'expiring', label: 'Expiring in 30 days', empty: 'No cards expire in the next 30 days.' },
  { key: 'requested', label: 'Renewal requested', empty: 'No pending renewal requests from employees.' }
];
const PAGE = 20;

export function IdCardRenewalsPage() {
  const [tab, setTab] = useState('expired');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null); // array of { _id, name } to renew

  // Debounce typing so each keystroke doesn't hit the server
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [tab, query]);

  const { data, isLoading, isFetching, isError, refetch } = useGetIdCardRenewalsQuery({
    tab,
    page,
    limit: PAGE,
    ...(query ? { search: query } : {})
  });
  const [renewCards, { isLoading: isRenewing }] = useRenewIdCardsMutation();

  const rows = data?.data || [];
  const meta = data?.meta || {};
  const counts = meta.counts || {};
  const pages = meta.pages || 1;
  const total = meta.total ?? rows.length;
  const current = TABS.find((t) => t.key === tab);

  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.employee._id));
  const someOnPage = rows.some((r) => selected.has(r.employee._id));

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      rows.forEach((r) => (allOnPage ? next.delete(r.employee._id) : next.add(r.employee._id)));
      return next;
    });

  const doRenew = async () => {
    try {
      const res = await renewCards(confirm.map((c) => c._id)).unwrap();
      const { renewed = [], skipped = [] } = res?.data || {};
      if (renewed.length) toast.success(`${renewed.length} card${renewed.length === 1 ? '' : 's'} renewed`);
      if (skipped.length) toast.error(`${skipped.length} skipped: ${skipped[0].reason}`);
      setSelected(new Set());
      setConfirm(null);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not renew the selected cards');
    }
  };

  return (
    <div className="space-y-6">
      <BackButton fallback="/employees" />
      <PageHeader
        title="ID card renewals"
        description="Renew expired and expiring employee ID cards, and answer renewal requests. A renewed card is valid from today for the period set in Company Profile."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={tabBarCls} role="tablist" aria-label="Card status">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={tabCls(tab === t.key)}
            >
              {t.label}
              <span className={`rounded-md px-1.5 text-[11px] ${tab === t.key ? 'bg-white/20' : 'bg-white dark:bg-[#111D17]'}`}>
                {counts[t.key] ?? 0}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or code"
              aria-label="Search employees"
              className={`${inputCls} h-9 pl-9 text-xs`}
            />
          </div>
          <button
            type="button"
            disabled={selected.size === 0 || isRenewing}
            onClick={() => setConfirm(rows.filter((r) => selected.has(r.employee._id)).map((r) => ({ _id: r.employee._id, name: r.employee.name })))}
            className={btn.primary}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Renew selected{selected.size ? ` (${selected.size})` : ''}
          </button>
        </div>
      </div>

      <div className={`${cardCls} overflow-hidden`}>
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#00C471]" /> Loading cards…
          </div>
        ) : isError ? (
          <div className="space-y-3 py-12 text-center text-sm text-slate-500">
            <p>Could not load ID cards.</p>
            <button type="button" onClick={refetch} className={btn.quiet}>Try again</button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon={CreditCard} title={query ? 'No matching employees' : 'Nothing to renew'} description={query ? `No ${current.label.toLowerCase()} card matches "${query}".` : current.empty} className="m-4" />
        ) : (
          <div className={`overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <Checkbox checked={allOnPage} indeterminate={!allOnPage && someOnPage} onChange={toggleAll} aria-label="Select all on this page" />
                  </th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Card</th>
                  <th className="px-4 py-3">Status</th>
                  {tab === 'requested' && <th className="px-4 py-3">Requested</th>}
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {rows.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                    <td className="px-4 py-3">
                      <Checkbox checked={selected.has(r.employee._id)} onChange={() => toggle(r.employee._id)} aria-label={`Select ${r.employee.name}`} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={r.employee.name} src={r.employee.avatar} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900 dark:text-white">{r.employee.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.employee.employeeCode}{r.employee.designation ? ` · ${r.employee.designation}` : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.employee.department || '—'}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{r.cardNumber}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Issued {fmtCardDate(r.issuedAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <IdCardStateChip state={r.state} validUntil={r.expiresAt} />
                    </td>
                    {tab === 'requested' && <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{fmtCardDate(r.renewalRequestedAt)}</td>}
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setConfirm([{ _id: r.employee._id, name: r.employee.name }])}
                        className={btn.quiet}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Renew
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {rows.length > 0 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
            <span>
              {total} card{total === 1 ? '' : 's'} · page {Math.min(page, pages)} of {pages}
            </span>
            <div className="flex gap-2">
              <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)} className={btn.quiet}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)} className={btn.quiet}>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirm)}
        icon={RefreshCw}
        title={confirm?.length === 1 ? `Renew ${confirm[0].name}'s card?` : `Renew ${confirm?.length || 0} cards?`}
        message="Each employee gets a new card version valid from today. Their current card stops verifying immediately, and they are notified."
        confirmText={confirm?.length === 1 ? 'Renew card' : `Renew ${confirm?.length || 0} cards`}
        isLoading={isRenewing}
        onConfirm={doRenew}
        onCancel={() => setConfirm(null)}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

export default IdCardRenewalsPage;
