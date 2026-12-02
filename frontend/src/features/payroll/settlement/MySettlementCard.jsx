/**
 * @file MySettlementCard.jsx
 * @description For a leaving employee: their approved or paid final settlement and its statement.
 * Renders nothing for everyone else.
 */

import React from 'react';
import { useSelector } from 'react-redux';
import { toast } from 'sonner';
import { FileDown, Wallet } from 'lucide-react';
import { useGetMySettlementsQuery } from '../payrollApi.js';
import { SettlementStatus, money, day, btn, METHOD } from './settlementParts.jsx';

export function MySettlementCard() {
  const { data } = useGetMySettlementsQuery();
  const accessToken = useSelector((state) => state.auth?.accessToken);
  const items = data?.data || [];
  if (!items.length) return null;

  const open = async (id) => {
    try {
      const res = await fetch(`/api/v1/final-settlements/${id}/statement`, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {}, credentials: 'include' });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error('Your statement could not be opened. Try again.');
    }
  };

  return (
    <section className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900">
      {items.map((s) => (
        <div key={s._id} className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 grid place-items-center">
              <Wallet className="w-4 h-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Your final settlement <SettlementStatus status={s.status} />
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {s.reference}, last working day {day(s.lastWorkingDate)}.{' '}
                {s.status === 'paid'
                  ? `${money(s.netSettlement)} paid on ${day(s.payment?.paidAt)}${s.payment?.method ? ` by ${METHOD[s.payment.method].toLowerCase()}` : ''}.`
                  : `${money(s.netSettlement)} ${s.netSettlement < 0 ? 'to be recovered' : 'approved, payment to follow'}.`}
              </p>
            </div>
          </div>
          <button type="button" className={btn.quiet} onClick={() => open(s._id)}>
            <FileDown className="w-3.5 h-3.5" /> Statement
          </button>
        </div>
      ))}
    </section>
  );
}
