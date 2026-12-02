/**
 * @file InterviewScheduleModal.jsx
 * @description Book an interview round: type, time (never in the past), length, link and the panel.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Search, Check, Video } from 'lucide-react';
import { useScheduleInterviewMutation } from '../recruitmentApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { Dialog, Field, Avatar, btn, inputCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { fmtDateTime, emailToast } from './recruitmentParts.jsx';

const ROUND_TYPES = [
  { value: 'Screening', label: 'Screening' },
  { value: 'Technical', label: 'Technical' },
  { value: 'HR', label: 'HR' },
  { value: 'Cultural', label: 'Culture fit' },
  { value: 'Executive', label: 'Final / executive' }
];
const LENGTHS = [30, 45, 60, 90];
const EXITED = ['Resigned', 'Terminated', 'Suspended'];

/** "YYYY-MM-DDTHH:mm" in local time, for datetime-local min/value */
const localInput = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const InterviewScheduleModal = ({ isOpen, onClose, candidate, interviews = [] }) => {
  const nextRound = interviews.length ? Math.max(...interviews.map((iv) => iv.roundNumber || 1)) + 1 : 1;
  const [form, setForm] = useState({ roundType: 'Technical', when: '', minutes: 45, link: '' });
  const [panel, setPanel] = useState([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm({ roundType: nextRound === 1 ? 'Screening' : 'Technical', when: '', minutes: 45, link: '' });
      setPanel([]);
      setQ('');
      setError('');
    }
  }, [isOpen, nextRound]);

  const { data: empsRes, isFetching } = useGetEmployeesQuery({ limit: 100, search: q || undefined }, { skip: !isOpen });
  const [scheduleInterview, { isLoading }] = useScheduleInterviewMutation();

  const people = useMemo(() => {
    const list = empsRes?.data?.items || (Array.isArray(empsRes?.data) ? empsRes.data : []);
    return list.filter((e) => !EXITED.includes(e.status));
  }, [empsRes]);
  const toggle = (id) => setPanel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.when) return setError('Choose the date and time.');
    if (new Date(form.when) < new Date()) return setError('That time has passed. Choose a time from now on.');
    if (!panel.length) return setError('Add at least one interviewer.');
    try {
      const res = await scheduleInterview({
        candidateId: candidate._id,
        roundNumber: nextRound,
        roundType: form.roundType,
        scheduledDate: new Date(form.when).toISOString(),
        durationMinutes: Number(form.minutes),
        meetingLink: form.link.trim(),
        interviewers: panel
      }).unwrap();
      emailToast(`Round ${nextRound} booked and the panel notified.`, res?.data?.emailStatus, candidate.name);
      onClose();
    } catch (err) {
      setError(err?.data?.message || 'Could not book the interview.');
    }
  };

  return (
    <Dialog
      open={isOpen && Boolean(candidate)}
      onClose={onClose}
      busy={isLoading}
      icon={CalendarPlus}
      title={`Book round ${nextRound}`}
      subtitle={candidate?.name}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="schedule-form" className={btn.primary} disabled={isLoading}>
            {isLoading ? 'Booking…' : 'Book interview'}
          </button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        {interviews.length > 0 && (
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">
            <p className="mb-1 font-semibold text-slate-700 dark:text-slate-200">Earlier rounds</p>
            <ul className="space-y-0.5">
              {interviews.map((iv) => (
                <li key={iv._id} className="flex justify-between gap-3">
                  <span>Round {iv.roundNumber} · {iv.roundType}</span>
                  <span className="tabular-nums text-slate-400">{fmtDateTime(iv.scheduledDate)} · {iv.status}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Field label="Round">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Round type">
            {ROUND_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={form.roundType === t.value}
                onClick={() => setForm((f) => ({ ...f, roundType: t.value }))}
                className={cn('h-8 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer', form.roundType === t.value ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/15 dark:text-emerald-200' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-[#1A3125] dark:text-slate-300')}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <Field label="Date and time (Pakistan time)" htmlFor="iv-when">
            <input id="iv-when" type="datetime-local" className={inputCls} min={localInput(new Date())} value={form.when} onChange={set('when')} required />
          </Field>
          <Field label="Length">
            <div className="flex gap-1" role="radiogroup" aria-label="Length in minutes">
              {LENGTHS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={Number(form.minutes) === m}
                  onClick={() => setForm((f) => ({ ...f, minutes: m }))}
                  className={cn('h-10 w-12 rounded-lg border text-xs font-semibold tabular-nums cursor-pointer', Number(form.minutes) === m ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/15 dark:text-emerald-200' : 'border-slate-200 text-slate-600 dark:border-[#1A3125] dark:text-slate-300')}
                >
                  {m}m
                </button>
              ))}
            </div>
          </Field>
        </div>

        <Field label="Meeting link" htmlFor="iv-link" optional hint="Google Meet, Zoom or Teams. Leave empty for an in-person round.">
          <div className="relative">
            <Video className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="iv-link" type="url" className={cn(inputCls, 'pl-9')} placeholder="https://meet.google.com/…" value={form.link} onChange={set('link')} />
          </div>
        </Field>

        <Field label={`Interview panel${panel.length ? ` · ${panel.length} chosen` : ''}`}>
          <div className="rounded-lg border border-slate-200 dark:border-[#1A3125]">
            <div className="relative border-b border-slate-100 dark:border-[#1A3125]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Find a colleague"
                placeholder="Find a colleague by name or code"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-10 w-full rounded-t-lg bg-transparent pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
              />
            </div>
            <ul className="max-h-48 overflow-y-auto p-1" aria-busy={isFetching}>
              {people.length === 0 && <li className="px-3 py-4 text-center text-xs text-slate-400">{isFetching ? 'Loading…' : 'Nobody matches.'}</li>}
              {people.map((p) => {
                const on = panel.includes(p._id);
                return (
                  <li key={p._id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(p._id)}
                      className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors cursor-pointer', on ? 'bg-emerald-50 dark:bg-[#00C471]/10' : 'hover:bg-slate-50 dark:hover:bg-[#13221B]')}
                    >
                      <Avatar name={p.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-slate-900 dark:text-white">{p.name}</span>
                        <span className="block truncate text-[11px] text-slate-500">{[p.designationId?.title, p.departmentId?.name].filter(Boolean).join(' · ') || p.employeeCode}</span>
                      </span>
                      <span className={cn('grid h-5 w-5 place-items-center rounded-md border', on ? 'border-[#00C471] bg-[#00C471] text-white' : 'border-slate-300 dark:border-slate-600')}>
                        {on && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </Field>
      </form>
    </Dialog>
  );
};

export default InterviewScheduleModal;
