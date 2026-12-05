/**
 * @file PeerFeedbackModal.jsx
 * @description Ask colleagues for 360 feedback on one review. Search runs on the server; the subject
 * and peers already asked are left out; a review takes at most 5 peers.
 * Props: { isOpen, onClose, reviewId, review? } (the review is re-read by id so the list stays fresh).
 */

import React, { useState, useEffect } from 'react';
import { Users, Search, Send, Loader2, ShieldCheck, CheckCircle2, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { useRequestPeerFeedbackMutation, useGetReviewByIdQuery } from '../performanceApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { Dialog, Avatar, btn, inputCls, cardCls } from '../../../components/common/kit.jsx';
import { StatusPill, Meter, timeAgo } from '../../projects/components/reportKit.jsx';
import { RatingStars } from './reviewKit.jsx';

const MAX_PEERS = 5;
const idOf = (v) => String(v?._id || v || '');

export const PeerFeedbackModal = ({ isOpen, onClose, reviewId, review: reviewProp }) => {
  const [requestPeerFeedback] = useRequestPeerFeedbackMutation();
  const [pendingId, setPendingId] = useState(null);
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');

  const { data: fresh } = useGetReviewByIdQuery(reviewId, { skip: !isOpen || !reviewId });
  const review = fresh?.data || reviewProp;

  useEffect(() => {
    const t = setTimeout(() => setSearch(term.trim()), 300);
    return () => clearTimeout(t);
  }, [term]);
  useEffect(() => {
    if (!isOpen) setTerm('');
  }, [isOpen]);

  const peers = review?.peerFeedbacks || [];
  const full = peers.length >= MAX_PEERS;
  const { data: empData, isFetching } = useGetEmployeesQuery(
    { search, limit: 10, status: '(Active|Probation|Notice)' },
    { skip: !isOpen || search.length < 2 || full }
  );
  const taken = new Set([idOf(review?.employeeId), ...peers.map((p) => idOf(p.peerEmployeeId))]);
  const results = (empData?.data?.items || []).filter((e) => !taken.has(String(e._id)));

  const request = async (emp) => {
    setPendingId(emp._id);
    try {
      await requestPeerFeedback({ id: reviewId, peerEmployeeId: emp._id }).unwrap();
      toast.success(`Feedback requested from ${emp.name}`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not request peer feedback');
    } finally {
      setPendingId(null);
    }
  };

  const answered = peers.filter((p) => p.submitted).length;

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      icon={Users}
      width="max-w-4xl"
      height="h-[85vh]"
      title="Request peer feedback"
      subtitle={review?.employeeId?.name ? `For ${review.employeeId.name} · ${review.cycleId?.title || ''}` : 'Ask colleagues for 360 feedback'}
      footer={<button type="button" onClick={onClose} className={btn.quiet}>Done</button>}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Find a colleague</h3>
          <label htmlFor="peer-search" className="sr-only">Search employees by name or code</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input id="peer-search" value={term} onChange={(e) => setTerm(e.target.value)} disabled={full} placeholder="Type at least 2 letters of a name or code" className={`${inputCls} pl-9`} />
          </div>
          {full ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              This review already has {MAX_PEERS} peers, the most allowed. Keeping the group small keeps answers useful and spares colleagues extra work.
            </p>
          ) : search.length < 2 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Search covers active employees you can see. The employee being reviewed and people already asked are hidden.</p>
          ) : isFetching ? (
            <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Searching…</p>
          ) : results.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No one matches "{search}" who can still be asked.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
              {results.map((e) => (
                <li key={e._id} className="flex items-center gap-3 p-2.5 hover:bg-slate-50 dark:hover:bg-[#13221B]">
                  <Avatar name={e.name} src={e.avatar} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{e.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{e.employeeCode} · {e.designationId?.title || 'No designation'} · {e.departmentId?.name || 'No department'}</p>
                  </div>
                  <button type="button" onClick={() => request(e)} disabled={!!pendingId} className={btn.primary}>
                    {pendingId === e._id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    Request
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-700 dark:border-[#00C471]/25 dark:bg-[#00C471]/5 dark:text-slate-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
            The employee sees the ratings and comments but never who wrote them. Managers and HR see names.
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Already asked</h3>
            <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">{peers.length} of {MAX_PEERS} · {answered} answered</span>
          </div>
          <Meter value={peers.length} max={MAX_PEERS} status={full ? 'warning' : 'good'} label="Peers requested" />
          {peers.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No one has been asked yet.</p>
          ) : (
            <ul className="space-y-2">
              {peers.map((p) => (
                <li key={p._id} className={`${cardCls} flex items-center gap-3 p-3`}>
                  <Avatar name={p.peerEmployeeId?.name || 'Peer'} src={p.peerEmployeeId?.avatar} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{p.peerEmployeeId?.name || 'Anonymous peer'}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Asked {timeAgo(p.requestedAt)}{p.submitted && p.submittedAt ? ` · answered ${timeAgo(p.submittedAt)}` : ''}</p>
                  </div>
                  {p.submitted ? (
                    <div className="flex flex-col items-end gap-1">
                      <StatusPill status="good" icon={CheckCircle2}>Answered</StatusPill>
                      <RatingStars value={p.rating} />
                    </div>
                  ) : (
                    <StatusPill status="neutral" icon={Clock}>Waiting</StatusPill>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Dialog>
  );
};
