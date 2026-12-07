/**
 * @file ExitClearanceDetailModal.jsx
 * @description One employee's exit clearance: the per-category sign-off board, outstanding assets,
 * the payroll settlement read-out and the service letters. Data comes from the checklist detail;
 * the `offboarding` prop only needs an `_id`.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { toast } from 'sonner';
import { Ban, Bell, CheckCircle2, Download, FileText, Laptop, ListChecks, Lock, Plus, ShieldAlert, Wallet } from 'lucide-react';
import {
  downloadServiceLetter,
  useAddChecklistTaskMutation,
  useCancelChecklistMutation,
  useGetOffboardingByIdQuery,
  useGetSettlementSummaryQuery,
  useRemindChecklistMutation,
  useSignoffExitClearanceMutation
} from '../onboardingApi.js';
import { ASSIGNEES, CATEGORIES, CATEGORY_ORDER, ChecklistStatusChip, PersonCell, dueInfo, empInfo, fmtDate, isoDate } from './lifecycleKit.jsx';
import { DaysLeftChip, ExitTypeChip, SETTLEMENT_STATUS, categorySummary, lwdOf, useIsHR } from './clearanceParts.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { Dialog, Field, btn, cardCls, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { KpiGrid, KpiTile, RadialGauge, fmtMoney, fmtMoneyFull, fmtDateTime } from '../../projects/components/reportKit.jsx';
import { Chip, tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const OPEN = ['pending', 'in_progress'];

export const ExitClearanceDetailModal = ({ isOpen, onClose, offboarding, onSignoffSuccess }) => {
  const id = offboarding?._id;
  const [tab, setTab] = useState('board');
  const [form, setForm] = useState(null); // 'task' | 'cancel' | null

  const { data: res, isLoading, isFetching, error, refetch } = useGetOffboardingByIdQuery(id, { skip: !isOpen || !id });
  const c = res?.data;
  const p = empInfo(c?.employeeId || offboarding?.employeeId);
  const assets = c?.assets || [];
  const open = OPEN.includes(c?.status);
  const lwd = lwdOf(c || offboarding);

  const [remind, { isLoading: reminding }] = useRemindChecklistMutation();
  const doRemind = async () => {
    try {
      const r = await remind({ id, kind: 'offboarding' }).unwrap();
      toast.success(r?.message || `Reminded ${r?.data?.reminded ?? 0} owner(s)`);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not send reminders');
    }
  };

  const TABS = [
    { key: 'board', label: 'Clearance board', icon: ListChecks },
    { key: 'assets', label: 'Assets', icon: Laptop, count: assets.length },
    { key: 'settlement', label: 'Settlement', icon: Wallet, perm: 'offboard.manage' },
    { key: 'letters', label: 'Letters', icon: FileText }
  ];

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={p.name}
      subtitle={[p.designation, p.department, p.code].filter(Boolean).join(' · ') || 'Exit clearance'}
      icon={ShieldAlert}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={
        <>
          {c && open && (
            <Can perform="offboard.manage">
              <button type="button" className={tintBtn.amber} onClick={doRemind} disabled={reminding}>
                <Bell className={`h-3.5 w-3.5 ${reminding ? 'animate-pulse' : ''}`} /> {reminding ? 'Sending' : 'Remind owners'}
              </button>
              <button type="button" className={tintBtn.sky} onClick={() => setForm('task')}>
                <Plus className="h-3.5 w-3.5" /> Add task
              </button>
            </Can>
          )}
          {c && open && <CancelButton onClick={() => setForm('cancel')} />}
          <button type="button" className={`${btn.quiet} ms-auto`} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0A110D]" />
          ))}
        </div>
      ) : error && !c ? (
        <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />
      ) : c ? (
        <div className="space-y-5">
          <div className={`${cardCls} grid items-center gap-4 p-4 sm:grid-cols-[1fr_220px]`}>
            <div className="space-y-3">
              <PersonCell employee={c.employeeId} size="lg" />
              <div className="flex flex-wrap items-center gap-2">
                <ChecklistStatusChip status={c.status} />
                <ExitTypeChip type={c.exitType} />
                <DaysLeftChip date={lwd} open={open} />
              </div>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <Info label="Last working day" value={fmtDate(lwd)} />
                <Info label="Tasks done" value={`${c.completedTasks ?? 0} of ${c.totalTasks ?? c.tasks?.length ?? 0}`} />
                <Info label="Reporting manager" value={p.manager || '—'} />
              </dl>
              {c.status === 'cancelled' && c.cancelReason && (
                <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">Cancelled: {c.cancelReason}</p>
              )}
            </div>
            <RadialGauge
              value={c.progressPercent || 0}
              label="Clearance progress"
              caption={c.status === 'completed' ? 'Cleared' : `${c.overdueTasks || 0} overdue`}
              statusOverride={c.status === 'completed' ? 'good' : c.overdueTasks ? 'warning' : 'neutral'}
            />
          </div>

          <div className={tabBarCls} role="tablist" aria-label="Clearance sections">
            {TABS.map((t) => {
              const button = (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tabCls(tab === t.key)} onClick={() => setTab(t.key)}>
                  <t.icon className="h-3.5 w-3.5" aria-hidden="true" /> {t.label}
                  {t.count > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{t.count}</span>}
                </button>
              );
              return t.perm ? (
                <Can key={t.key} perform={t.perm}>
                  {button}
                </Can>
              ) : (
                button
              );
            })}
          </div>

          {tab === 'board' && <Board checklist={c} assets={assets} open={open} onDone={onSignoffSuccess} />}
          {tab === 'assets' && <AssetsTab assets={assets} />}
          {tab === 'settlement' && (
            <Can perform="offboard.manage" fallback={<p className="text-sm text-slate-500 dark:text-slate-400">Only HR can see the settlement summary.</p>}>
              <SettlementTab id={id} />
            </Can>
          )}
          {tab === 'letters' && <LettersTab checklist={c} name={p.name} />}
        </div>
      ) : null}

      {c && <AddTaskDialog open={form === 'task'} onClose={() => setForm(null)} id={id} lwd={lwd} onDone={onSignoffSuccess} />}
      {c && <CancelDialog open={form === 'cancel'} onClose={() => setForm(null)} id={id} name={p.name} onDone={onSignoffSuccess} />}
    </Dialog>
  );
};

/** Cancelling a clearance is HR only */
function CancelButton({ onClick }) {
  const isHR = useIsHR();
  if (!isHR) return null;
  return (
    <button type="button" className={tintBtn.rose} onClick={onClick}>
      <Ban className="h-3.5 w-3.5" /> Cancel clearance
    </button>
  );
}

const Info = ({ label, value }) => (
  <div>
    <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
    <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">{value}</dd>
  </div>
);

/* ------------------------------------------------------------ clearance board */

function Board({ checklist, assets, open, onDone }) {
  const isHR = useIsHR();
  const [signoff, { isLoading }] = useSignoffExitClearanceMutation();
  const [signing, setSigning] = useState(null);
  const [notes, setNotes] = useState('');
  const cats = categorySummary(checklist.tasks);

  const submit = async (key) => {
    try {
      const r = await signoff({ id: checklist._id, departmentCategory: key, notes: notes.trim() || undefined }).unwrap();
      toast.success(r?.message || `${CATEGORIES[key].long} signed off`);
      setSigning(null);
      setNotes('');
      onDone?.();
    } catch (err) {
      toast.error(err?.data?.message || 'Sign-off failed');
    }
  };

  if (!cats.length) return <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">This clearance has no tasks yet.</p>;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {cats.map(({ key, done, total }) => {
        const meta = CATEGORIES[key];
        const Icon = meta.icon;
        const cleared = done === total;
        const canSign = open && !cleared && (isHR || key === 'department');
        const tasks = checklist.tasks.filter((t) => t.category === key);
        return (
          <section
            key={key}
            className={`rounded-xl border p-4 ${cleared ? 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-500/5' : 'border-slate-200 bg-white dark:border-[#1A3125] dark:bg-[#111D17]'}`}
          >
            <header className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Icon className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" /> {meta.long}
              </h3>
              <Chip meta={cleared ? { label: 'Signed off', tone: 'emerald' } : { label: `${done} of ${total} done`, tone: 'amber' }} />
            </header>

            {key === 'it' && !cleared && assets.length > 0 && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {assets.length} asset{assets.length === 1 ? ' is' : 's are'} still assigned. IT cannot sign off until {assets.length === 1 ? 'it is' : 'they are'} returned in Assets.
              </p>
            )}

            <ul className="mt-3 divide-y divide-slate-100 dark:divide-[#1A3125]">
              {tasks.map((t) => {
                const due = dueInfo(t.dueDate, t.completed);
                return (
                  <li key={t._id} className="py-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex items-start gap-2">
                        <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${t.completed ? 'text-[#00C471]' : 'text-slate-300 dark:text-slate-600'}`} aria-hidden="true" />
                        <span className={t.completed ? 'text-slate-500 line-through dark:text-slate-400' : 'font-medium text-slate-800 dark:text-slate-100'}>{t.title}</span>
                      </span>
                      <Chip meta={due} className="shrink-0 text-[11px]" />
                    </div>
                    <p className="mt-1 ps-5 text-slate-500 dark:text-slate-400">
                      Owner: {t.ownerId?.name || ASSIGNEES[t.roleAssignee] || 'Unassigned'}
                      {t.completed && ` · Done by ${t.completedBy?.name || 'someone'} on ${fmtDateTime(t.completedAt)}`}
                    </p>
                    {t.notes && <p className="mt-1 ms-5 rounded-md bg-slate-50 px-2 py-1 text-slate-600 dark:bg-[#0A110D] dark:text-slate-300">{t.notes}</p>}
                  </li>
                );
              })}
            </ul>

            {canSign && (
              <Can perform="offboard.manage">
                {signing === key ? (
                  <div className="mt-3 space-y-2">
                    <Field label="Sign-off notes" htmlFor={`notes-${key}`} optional>
                      <textarea id={`notes-${key}`} rows={2} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the next reviewer should know" />
                    </Field>
                    <div className="flex justify-end gap-2">
                      <button type="button" className={btn.ghost} onClick={() => setSigning(null)} disabled={isLoading}>
                        Back
                      </button>
                      <button type="button" className={btn.primary} onClick={() => submit(key)} disabled={isLoading}>
                        {isLoading ? 'Signing off' : `Sign off ${meta.label}`}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${tintBtn.emerald} mt-3 w-full`}
                    onClick={() => {
                      setSigning(key);
                      setNotes('');
                    }}
                  >
                    Sign off {meta.label}
                  </button>
                )}
              </Can>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ assets */

function AssetsTab({ assets }) {
  return (
    <div className="space-y-3">
      {assets.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#00C471]" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">All assets returned</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">Nothing is assigned to this employee, so IT and the final sign-off are not blocked.</p>
          </div>
        </div>
      ) : (
        <>
          <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-4 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            These assets are still assigned to the employee. Return them in Assets before IT signs off; the clearance cannot finish until they are back.
          </p>
          <div className={`${cardCls} overflow-x-auto`}>
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Tag</th>
                  <th className="px-4 py-2.5 font-semibold">Name</th>
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 font-semibold">Serial</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                {assets.map((a) => (
                  <tr key={a.assetTag} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-200">{a.assetTag}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{a.name}</td>
                    <td className="px-4 py-2.5 capitalize text-slate-600 dark:text-slate-300">{a.type || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300">{a.serialNumber || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Link to="/assets" className={tintBtn.slate}>
        <Laptop className="h-3.5 w-3.5" /> Go to assets
      </Link>
    </div>
  );
}

/* -------------------------------------------------------------- settlement */

function SettlementTab({ id }) {
  const navigate = useNavigate();
  const { data: res, isLoading, isFetching, error, refetch } = useGetSettlementSummaryQuery(id);
  const s = res?.data;
  if (isLoading) return <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0A110D]" aria-busy="true" />;
  if (error || !s) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;
  const st = s.settlement;
  return (
    <div className="space-y-4">
      <KpiGrid cols="grid-cols-2 lg:grid-cols-4">
        <KpiTile icon={Wallet} tone={s.outstandingLoansPaisa ? 'rose' : 'slate'} label="Loans outstanding" value={fmtMoney(s.outstandingLoansPaisa)} hint="Recovered from the final settlement." />
        <KpiTile icon={FileText} tone="blue" label="Encashable leave" value={`${s.encashableLeaveDays} days`} hint="Unused paid leave left this year." />
        <KpiTile icon={Laptop} tone={s.assets?.length ? 'rose' : 'slate'} label="Assets outstanding" value={s.assets?.length || 0} hint="Must be returned before clearance completes." />
        <KpiTile icon={ListChecks} label="Clearance progress" value={`${s.clearanceProgress || 0}%`} hint="Share of clearance tasks done." />
      </KpiGrid>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={`${cardCls} p-4`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Leave balance</h3>
          {s.leave?.length ? (
            <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-[#1A3125]">
              {s.leave.map((l) => (
                <li key={l.leaveType} className="flex items-center justify-between py-2">
                  <span className="text-slate-700 dark:text-slate-200">
                    {l.leaveType} {!l.isPaid && <span className="text-slate-400">(unpaid, not encashed)</span>}
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{l.availableDays} days</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No leave balance for this year.</p>
          )}
        </div>
        <div className={`${cardCls} p-4`}>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Loans</h3>
          {s.loans?.length ? (
            <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-[#1A3125]">
              {s.loans.map((l) => (
                <li key={l._id || l.loanId} className="flex items-center justify-between py-2">
                  <span className="text-slate-700 dark:text-slate-200">
                    <span className="font-mono">{l.loanId}</span> <span className="capitalize text-slate-500 dark:text-slate-400">{l.type}</span>
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-white">{fmtMoneyFull(l.remainingBalance)}</span> of {fmtMoneyFull(l.amount)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">No active loans.</p>
          )}
        </div>
      </div>

      <div className={`${cardCls} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between`}>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Payroll final settlement</h3>
          {st ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono text-slate-700 dark:text-slate-200">{st.reference}</span>
              <Chip meta={SETTLEMENT_STATUS[st.status] || { label: st.status, tone: 'slate' }} />
              <span>
                Net <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{fmtMoneyFull(st.netSettlement)}</span>
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {s.canStartSettlement ? 'Not started yet.' : 'Can be started once the employee is on notice, resigned or terminated.'}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Payroll calculates the money: salary for days worked, leave encashment and loan recovery.</p>
        </div>
        {st ? (
          <button type="button" className={tintBtn.emerald} onClick={() => navigate(`/payroll/settlement/${st._id}`)}>
            Open settlement
          </button>
        ) : (
          s.canStartSettlement && (
            <button type="button" className={btn.primary} onClick={() => navigate('/payroll/settlement')}>
              Start final settlement in payroll
            </button>
          )
        )}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- letters */

function LettersTab({ checklist, name }) {
  const accessToken = useSelector((s) => s.auth.accessToken);
  const [busy, setBusy] = useState(null);
  const ready = checklist.status === 'completed';
  const employeeId = checklist.employeeId?._id;

  const download = async (type) => {
    setBusy(type);
    try {
      await downloadServiceLetter({ employeeId, type, accessToken, fileName: `${name.replace(/\s+/g, '_')}_${type}_letter.pdf` });
    } catch (err) {
      toast.error(err?.message || 'Could not download the letter');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {!ready && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {checklist.status === 'cancelled'
            ? 'This clearance was cancelled, so no letters are issued for it.'
            : 'Letters unlock once every clearance category is signed off and all assets are returned.'}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { type: 'experience', title: 'Experience letter', text: 'Confirms the role, department and dates of employment.' },
          { type: 'relieving', title: 'Relieving letter', text: 'Confirms the employee has been relieved and has cleared all dues and assets.' }
        ].map((l) => (
          <div key={l.type} className={`${cardCls} flex flex-col gap-3 p-4`}>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{l.title}</h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{l.text}</p>
            </div>
            <button type="button" className={`${btn.primary} w-fit`} disabled={!ready || busy === l.type} onClick={() => download(l.type)}>
              <Download className="h-3.5 w-3.5" /> {busy === l.type ? 'Downloading' : 'Download PDF'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- forms */

function AddTaskDialog({ open, onClose, id, lwd, onDone }) {
  const blank = { title: '', description: '', category: 'hr', roleAssignee: 'hr', dueDate: isoDate(lwd) };
  const [v, setV] = useState(blank);
  const [addTask, { isLoading }] = useAddChecklistTaskMutation();
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const valid = v.title.trim().length >= 3 && v.dueDate;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    try {
      const r = await addTask({ id, kind: 'offboarding', ...v, title: v.title.trim(), description: v.description.trim() || undefined }).unwrap();
      toast.success(r?.message || 'Task added');
      setV(blank);
      onClose();
      onDone?.();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not add the task');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      title="Add a clearance task"
      subtitle="The task joins the category's sign-off and its owner is notified."
      icon={Plus}
      width="max-w-4xl"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="submit" form="add-clearance-task" className={btn.primary} disabled={!valid || isLoading}>
            {isLoading ? 'Adding' : 'Add task'}
          </button>
        </>
      }
    >
      <form id="add-clearance-task" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Title" htmlFor="ct-title" hint="At least 3 characters.">
            <input id="ct-title" className={inputCls} value={v.title} onChange={set('title')} placeholder="Return the parking card" required />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Description" htmlFor="ct-desc" optional>
            <textarea id="ct-desc" rows={3} className={textareaCls} value={v.description} onChange={set('description')} />
          </Field>
        </div>
        <Field label="Category" htmlFor="ct-cat">
          <Select id="ct-cat" className={inputCls} value={v.category} onChange={set('category')}>
            {CATEGORY_ORDER.map((k) => (
              <option key={k} value={k}>
                {CATEGORIES[k].long}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Owner" htmlFor="ct-owner">
          <Select id="ct-owner" className={inputCls} value={v.roleAssignee} onChange={set('roleAssignee')}>
            {Object.entries(ASSIGNEES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="ct-due">
          <input id="ct-due" type="date" className={inputCls} value={v.dueDate} onChange={set('dueDate')} required />
        </Field>
      </form>
    </Dialog>
  );
}

function CancelDialog({ open, onClose, id, name, onDone }) {
  const [reason, setReason] = useState('');
  const [cancel, { isLoading }] = useCancelChecklistMutation();
  const valid = reason.trim().length >= 3;

  const submit = async () => {
    try {
      const r = await cancel({ id, kind: 'offboarding', reason: reason.trim() }).unwrap();
      toast.success(r?.message || 'Clearance cancelled');
      setReason('');
      onClose();
      onDone?.();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not cancel the clearance');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      title="Cancel this clearance?"
      subtitle={`${name}'s open tasks stop and owners are no longer reminded.`}
      icon={Ban}
      width="max-w-md"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Keep clearance
          </button>
          <button type="button" className={btn.danger} onClick={submit} disabled={!valid || isLoading}>
            {isLoading ? 'Cancelling' : 'Cancel clearance'}
          </button>
        </>
      }
    >
      <Field label="Reason" htmlFor="cancel-reason" hint="Required, at least 3 characters. Saved on the clearance.">
        <textarea id="cancel-reason" rows={3} className={textareaCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The resignation was withdrawn after acceptance" />
      </Field>
    </Dialog>
  );
}
