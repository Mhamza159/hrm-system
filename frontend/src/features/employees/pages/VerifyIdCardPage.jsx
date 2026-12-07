/**
 * @file VerifyIdCardPage.jsx
 * @description Public page opened by scanning an employee ID card's QR code. Shows only what is
 * printed on the card and whether the card is valid right now. No login needed.
 */

import React from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, Clock, Ban, HelpCircle, Loader2 } from 'lucide-react';
import { useVerifyIdCardQuery } from '../employeesApi.js';
import { fmtCardDate } from '../components/idCardParts.jsx';

const VIEW = {
  valid: { icon: ShieldCheck, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-[#00C471]', title: 'Valid ID card', note: 'This card is current.' },
  expiring: { icon: Clock, tone: 'text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300', title: 'Valid ID card', note: 'This card is current but expires soon.' },
  expired: { icon: ShieldAlert, tone: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300', title: 'Expired ID card', note: 'This card is past its expiry date and should not be accepted.' },
  revoked: { icon: Ban, tone: 'text-slate-700 bg-slate-100 dark:bg-white/5 dark:text-slate-300', title: 'Card not valid', note: 'This card was replaced or withdrawn and should not be accepted.' },
  unknown: { icon: HelpCircle, tone: 'text-slate-700 bg-slate-100 dark:bg-white/5 dark:text-slate-300', title: 'Card not recognised', note: 'This QR code does not match any card issued by the company.' }
};

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-right font-semibold text-slate-900 dark:text-white">{value || '—'}</dd>
    </div>
  );
}

export function VerifyIdCardPage() {
  const { token } = useParams();
  const { data, isLoading, isError } = useVerifyIdCardQuery(token);
  const card = data?.data;
  // A malformed code is rejected by the API; treat it like an unknown card
  const state = isError ? 'unknown' : card?.state || 'unknown';
  const v = VIEW[state] || VIEW.unknown;
  const Icon = v.icon;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-[#0A110D]">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_10px_40px_rgba(15,23,42,0.12)] dark:border-[#1A3125] dark:bg-[#111D17]">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#00C471]" /> Checking card…
          </div>
        ) : (
          <>
            <div className="flex flex-col items-center text-center">
              <span className={`grid h-14 w-14 place-items-center rounded-2xl ${v.tone}`}>
                <Icon className="h-7 w-7" aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">{v.title}</h1>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{v.note}</p>
            </div>

            {state !== 'unknown' && card && (
              <dl className="mt-6 divide-y divide-slate-100 border-t border-slate-100 text-sm dark:divide-[#1A3125] dark:border-[#1A3125]">
                <Row label="Name" value={card.name} />
                <Row label="Designation" value={card.designation} />
                <Row label="Department" value={card.department} />
                <Row label="Company" value={card.companyName} />
                <Row label="Card number" value={card.cardNumber} />
                <Row label="Valid until" value={fmtCardDate(card.expiresAt)} />
              </dl>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default VerifyIdCardPage;
