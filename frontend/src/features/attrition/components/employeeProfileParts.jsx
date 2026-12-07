/**
 * @file employeeProfileParts.jsx
 * @description Pieces of the attrition Employee profile page: risk gauge, factor breakdown,
 * 26-week history chart and the add-action / complete-action dialogs.
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { RadialBarChart, RadialBar, PolarAngleAxis, LineChart, Line, XAxis, YAxis, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip } from 'recharts';
import { ClipboardPlus, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useChartTheme, ChartEmpty } from '../../projects/components/reportKit.jsx';
import { ChartTooltip } from '../../projects/components/timesheetParts.jsx';
import { CountUp, Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { motionTokens } from '../../../lib/motion.js';
import { ACTION_TYPES, useRiskColor } from './attritionParts.jsx';
import { useCreateRetentionActionMutation, useGetActionOwnersQuery, useUpdateRetentionActionMutation } from '../attritionApi.js';
import { axisProps, fmtShort } from './employeeStates.jsx';
import { Select } from '../../../components/common/Select.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');

/** Half-ring 0-100 gauge in the risk level's colour */
export function RiskGauge({ score = 0, level }) {
  const t = useChartTheme();
  const color = useRiskColor()(level);
  return (
    <div className="relative h-40 w-full max-w-[220px]">
      <ResponsiveContainer>
        <RadialBarChart data={[{ value: score, fill: color }]} innerRadius="72%" outerRadius="100%" startAngle={200} endAngle={-20} barSize={14}>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
          <RadialBar dataKey="value" cornerRadius={8} background={{ fill: t.grid }} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-3 text-center">
        <span className="text-4xl font-bold tracking-tight text-slate-900 dark:text-white"><CountUp value={score} /></span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">out of 100</span>
      </div>
    </div>
  );
}

/** factors: [{ key, label, value, weight, points, scored, detail }] */
export function FactorBreakdown({ factors = [], level }) {
  const color = useRiskColor()(level === 'Leaving' ? 'High' : level);
  const reduce = useReducedMotion();
  if (!factors.length) return <ChartEmpty>No factor breakdown for this score yet. It appears after the next recalculation.</ChartEmpty>;
  const sorted = [...factors].sort((a, b) => (b.scored !== false) - (a.scored !== false) || b.points - a.points);
  return (
    <ul className="space-y-3 px-2 pb-2">
      {sorted.map((f) => {
        const scored = f.scored !== false;
        const ratio = scored && f.weight > 0 ? Math.min(1, f.points / f.weight) : 0;
        return (
          <li key={f.key} className={cn(!scored && 'opacity-60')}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{f.label}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {scored ? (
                  <>
                    <span className="font-semibold text-slate-900 dark:text-white">{f.points}</span> / {f.weight} pts
                  </>
                ) : (
                  'Not scored'
                )}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]" role="meter" aria-label={`${f.label} points`} aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
              {scored && (
                <motion.div
                  className="h-full origin-left rounded-full"
                  style={{ width: `${ratio * 100}%`, backgroundColor: color }}
                  initial={{ scaleX: reduce ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: reduce ? 0 : motionTokens.duration.slow, ease: motionTokens.easing.smooth }}
                />
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {scored ? f.detail || '—' : 'No data — weight shared across the others'}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** history: [{ day, riskScore, riskLevel }] oldest first */
export function RiskHistoryChart({ history = [], thresholds, level }) {
  const t = useChartTheme();
  const color = useRiskColor();
  if (history.length < 2) return <ChartEmpty>History builds up from the weekly snapshots. Check back after the next run.</ChartEmpty>;
  const data = history.map((h) => ({ ...h, name: fmtShort(h.day), fullLabel: fmtShort(h.day) }));
  return (
    <div className="h-60">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
          <XAxis dataKey="name" {...axisProps(t)} minTickGap={16} />
          <YAxis domain={[0, 100]} {...axisProps(t)} />
          {thresholds && <ReferenceLine y={thresholds.high} stroke={color('High')} strokeDasharray="4 4" label={{ value: `High ${thresholds.high}`, position: 'insideTopRight', fontSize: 10, fill: t.axis }} />}
          {thresholds && <ReferenceLine y={thresholds.medium} stroke={color('Medium')} strokeDasharray="4 4" label={{ value: `Medium ${thresholds.medium}`, position: 'insideTopRight', fontSize: 10, fill: t.axis }} />}
          <Tooltip cursor={{ stroke: t.grid }} content={<ChartTooltip format={(v, p) => `${v}/100 · ${p.payload.riskLevel}`} />} />
          <Line type="monotone" dataKey="riskScore" name="Risk score" stroke={color(level)} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Create a retention action. prefill: { type?, note?, source? }.
 * The parent changes `key` on each open so the fields reset to the prefill.
 */
export function AddActionDialog({ open, onClose, scoreId, prefill = {} }) {
  const [type, setType] = useState(prefill.type || ACTION_TYPES[0]);
  const [note, setNote] = useState(prefill.note || '');
  const [ownerId, setOwnerId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [touched, setTouched] = useState(false);
  const { data: owners = [] } = useGetActionOwnersQuery(undefined, { skip: !open });
  const [create, { isLoading }] = useCreateRetentionActionMutation();
  const types = ACTION_TYPES.includes(type) ? ACTION_TYPES : [type, ...ACTION_TYPES];
  const noteError = touched && note.trim().length < 5 ? 'Describe the action in at least 5 characters' : null;

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (note.trim().length < 5) return;
    try {
      await create({ id: scoreId, type, note: note.trim(), ownerId: ownerId || undefined, dueDate: dueDate || undefined, source: prefill.source || 'manual' }).unwrap();
      toast.success('Retention action added');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not add the action');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={isLoading}
      title="Add retention action"
      subtitle={prefill.source === 'ai_plan' ? 'Prefilled from the suggested plan. Edit anything before saving.' : 'Plan a concrete step to keep this person.'}
      icon={ClipboardPlus}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="submit" form="add-action-form" disabled={isLoading} className={btn.primary}>{isLoading ? 'Saving…' : 'Add action'}</button>
        </>
      }
    >
      <form id="add-action-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Type" htmlFor="aa-type">
          <Select id="aa-type" value={type} onChange={(e) => setType(e.target.value)} className={inputCls}>
            {types.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="What will happen" htmlFor="aa-note" error={noteError} hint="Plain text, up to 1000 characters">
          <textarea id="aa-note" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => setTouched(true)} className={textareaCls} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner" htmlFor="aa-owner" hint="They get a notification">
            <Select id="aa-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={inputCls}>
              <option value="">Me</option>
              {owners.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
            </Select>
          </Field>
          <Field label="Due date" htmlFor="aa-due" optional>
            <input id="aa-due" type="date" min={today()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

/** Mark an open action done, with an optional outcome */
export function CompleteActionDialog({ action, onClose }) {
  const [outcome, setOutcome] = useState('');
  const [update, { isLoading }] = useUpdateRetentionActionMutation();
  const submit = async (e) => {
    e.preventDefault();
    try {
      await update({ id: action._id, status: 'done', ...(outcome.trim() ? { outcome: outcome.trim() } : {}) }).unwrap();
      toast.success('Action marked done');
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Could not update the action');
    }
  };
  return (
    <Dialog
      open={Boolean(action)}
      onClose={onClose}
      busy={isLoading}
      title="Mark action done"
      subtitle={action?.type}
      icon={CheckCircle2}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>Cancel</button>
          <button type="submit" form="done-action-form" disabled={isLoading} className={btn.primary}>{isLoading ? 'Saving…' : 'Mark done'}</button>
        </>
      }
    >
      <form id="done-action-form" onSubmit={submit}>
        <Field label="Outcome" htmlFor="da-outcome" optional hint="What happened? This helps judge which actions work.">
          <textarea id="da-outcome" rows={3} maxLength={1000} value={outcome} onChange={(e) => setOutcome(e.target.value)} className={textareaCls} />
        </Field>
      </form>
    </Dialog>
  );
}
