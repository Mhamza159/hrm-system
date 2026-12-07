/**
 * @file modelParts.jsx
 * @description Model & accuracy pieces: weight balancing, the weights editor and the backtest view.
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Scale, RotateCcw, Save, RefreshCw, Target, Crosshair, Users, UserMinus, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useUpdateAttritionModelMutation, useRecalculateAttritionScoresMutation } from '../attritionApi.js';
import { SIGNAL_KEYS, SIGNAL_LABELS, RISK } from './attritionParts.jsx';
import { ChartTip } from './departmentParts.jsx';
import { ChartCard, ChartEmpty, KpiGrid, KpiTile, fmtDateTime, fmtPct, useChartTheme } from '../../projects/components/reportKit.jsx';
import { Field, btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';

const cn = (...c) => c.filter(Boolean).join(' ');
const MAX_W = 60;
export const DEFAULT_WEIGHTS = { attendance: 20, compensation: 18, growth: 14, performance: 14, engagement: 10, leavePattern: 8, tenure: 8, teamTurnover: 8 };
export const DEFAULT_THRESHOLDS = { high: 60, medium: 35 };
const sum = (o) => Object.values(o).reduce((s, n) => s + (Number(n) || 0), 0);

/**
 * Scale every weight except `fixed` so the total is exactly 100 (integers, each 0..60).
 * Largest-remainder rounding keeps the proportions as close as integers allow.
 */
export function autoBalance(w, fixed) {
  const keep = fixed ? Math.min(MAX_W, w[fixed] || 0) : 0;
  const pool = Object.keys(w).filter((k) => k !== fixed);
  const target = 100 - keep;
  const total = pool.reduce((s, k) => s + (w[k] || 0), 0);
  const raw = Object.fromEntries(pool.map((k) => [k, total ? ((w[k] || 0) * target) / total : target / pool.length]));
  const out = Object.fromEntries(pool.map((k) => [k, Math.min(MAX_W, Math.floor(raw[k]))]));
  let left = target - sum(out);
  const order = [...pool].sort((a, b) => raw[b] - Math.floor(raw[b]) - (raw[a] - Math.floor(raw[a])));
  while (left > 0) {
    const before = left;
    for (const k of order) if (left > 0 && out[k] < MAX_W) (out[k] += 1), (left -= 1);
    if (left === before) break;
  }
  return fixed ? { ...out, [fixed]: keep } : out;
}

/** Weights + thresholds editor. model: { version, weights, thresholds, updatedAt } */
export function ModelSettings({ model }) {
  const t = useChartTheme();
  const [weights, setWeights] = useState(model.weights);
  const [th, setTh] = useState(model.thresholds);
  const [lastKey, setLastKey] = useState(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [saved, setSaved] = useState(false);
  const [save, { isLoading: saving }] = useUpdateAttritionModelMutation();
  const [recalc, { isLoading: recalcing }] = useRecalculateAttritionScoresMutation();

  // Take the server copy again whenever a new version arrives
  useEffect(() => {
    setWeights(model.weights);
    setTh(model.thresholds);
  }, [model.version, model.weights, model.thresholds]);

  const total = sum(weights);
  const thOk = th.medium >= 5 && th.high <= 95 && th.medium < th.high;
  const dirty = SIGNAL_KEYS.some((k) => weights[k] !== model.weights[k]) || th.high !== model.thresholds.high || th.medium !== model.thresholds.medium;
  const setW = (k, v) => {
    setWeights((w) => ({ ...w, [k]: Math.max(0, Math.min(MAX_W, Math.round(Number(v) || 0))) }));
    setLastKey(k);
  };
  const chart = SIGNAL_KEYS.map((k) => ({ name: SIGNAL_LABELS[k], saved: model.weights[k], draft: weights[k] }));

  const onSave = async () => {
    try {
      await save({ weights: Object.fromEntries(SIGNAL_KEYS.map((k) => [k, weights[k]])), thresholds: th }).unwrap();
      toast.success('Model saved. Recalculate to apply it to everyone.');
      setSaved(true);
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the model');
    }
  };
  const onRecalc = async () => {
    try {
      await recalc().unwrap();
      toast.success('Scores recalculated with the new model');
      setSaved(false);
    } catch (err) {
      toast.error(err?.data?.message || 'Recalculation failed');
    }
  };

  return (
    <ChartCard
      title={`Model settings · version ${model.version}`}
      subtitle={model.updatedAt ? `Last changed ${fmtDateTime(model.updatedAt)}` : 'Using the built-in defaults'}
      bodyClass="px-5 pb-5"
      actions={
        <button type="button" onClick={() => setConfirmReset(true)} className={btn.ghost}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset to defaults
        </button>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">How many of the 100 points each signal can add to a score (0–60 each). The eight must add up to 100.</p>
          {SIGNAL_KEYS.map((k) => (
            <div key={k} className="grid grid-cols-[110px_1fr_64px] items-center gap-3">
              <label htmlFor={`w-${k}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">{SIGNAL_LABELS[k]}</label>
              <input id={`w-${k}`} type="range" min={0} max={MAX_W} value={weights[k] ?? 0} onChange={(e) => setW(k, e.target.value)} className="accent-[#00C471]" />
              <input type="number" aria-label={`${SIGNAL_LABELS[k]} weight`} min={0} max={MAX_W} value={weights[k] ?? 0} onChange={(e) => setW(k, e.target.value)} className={cn(inputCls, 'h-8 px-2 text-right tabular-nums')} />
            </div>
          ))}
          <div className={cn('flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm', total === 100 ? 'bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200')} aria-live="polite">
            <span className="font-semibold tabular-nums">
              Total {total} / 100{total < 100 ? ` · ${100 - total} left to assign` : total > 100 ? ` · ${total - 100} over` : ' · ready'}
            </span>
            {total !== 100 && (
              <button type="button" onClick={() => setWeights((w) => autoBalance(w, lastKey))} className={btn.quiet}>
                <Scale className="h-3.5 w-3.5" aria-hidden="true" /> Auto-balance
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <p className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">Saved vs your changes</p>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={chart} layout="vertical" margin={{ left: 4, right: 12 }} barGap={2}>
                  <CartesianGrid horizontal={false} stroke={t.grid} />
                  <XAxis type="number" domain={[0, MAX_W]} tick={t.tick} stroke={t.axis} />
                  <YAxis type="category" dataKey="name" width={96} tick={t.tick} stroke={t.axis} />
                  <Tooltip
                    cursor={{ fill: t.cursor }}
                    content={({ active, payload }) => {
                      const d = payload?.[0]?.payload;
                      return <ChartTip active={active} title={d?.name} rows={d && [{ label: 'Saved', value: d.saved, color: t.series[1] }, { label: 'Your change', value: d.draft, color: t.series[0] }]} />;
                    }}
                  />
                  <Bar dataKey="saved" name="Saved" fill={t.series[1]} radius={[0, 4, 4, 0]} barSize={6} />
                  <Bar dataKey="draft" name="Your change" fill={t.series[0]} radius={[0, 4, 4, 0]} barSize={6} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ul className="flex gap-4 text-xs text-slate-600 dark:text-slate-300">
              <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.series[1] }} aria-hidden="true" />Saved</li>
              <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.series[0] }} aria-hidden="true" />Your change</li>
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Medium from" htmlFor="th-medium" hint="Score 5–90">
              <input id="th-medium" type="number" min={5} max={90} value={th.medium} onChange={(e) => setTh({ ...th, medium: Math.round(Number(e.target.value) || 0) })} className={inputCls} />
            </Field>
            <Field label="High from" htmlFor="th-high" hint="Score 10–95">
              <input id="th-high" type="number" min={10} max={95} value={th.high} onChange={(e) => setTh({ ...th, high: Math.round(Number(e.target.value) || 0) })} className={inputCls} />
            </Field>
          </div>
          {!thOk && <p role="alert" className="text-xs text-amber-700 dark:text-amber-300">Medium must be below High, and both within their ranges.</p>}
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1A3125]">
        <p className="text-xs text-slate-500 dark:text-slate-400">Saving creates version {model.version + 1}. Existing scores keep their old values until the next recalculation.</p>
        <div className="flex flex-wrap gap-2">
          {saved && (
            <button type="button" onClick={onRecalc} disabled={recalcing} className={btn.quiet}>
              <RefreshCw className={cn('h-3.5 w-3.5', recalcing && 'animate-spin')} aria-hidden="true" /> {recalcing ? 'Recalculating…' : 'Recalculate now'}
            </button>
          )}
          <button type="button" onClick={onSave} disabled={total !== 100 || !thOk || !dirty || saving} className={btn.primary}>
            <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving…' : 'Save model'}
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmReset}
        title="Reset to the default model?"
        message="This fills in the built-in weights (attendance 20, compensation 18, growth 14, performance 14, engagement 10, leave 8, tenure 8, team turnover 8) and thresholds (Medium 35, High 60). Nothing changes until you save."
        confirmText="Reset"
        confirmVariant="warning"
        onConfirm={() => {
          setWeights(DEFAULT_WEIGHTS);
          setTh(DEFAULT_THRESHOLDS);
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </ChartCard>
  );
}

/** Backtest result. bt: see getBacktest in attrition.service.js */
export function Backtest({ bt }) {
  const t = useChartTheme();

  const [broad, setBroad] = useState(false);
  const m = broad ? bt.broad : bt.strict;
  const flagged = broad ? 'Medium or High' : 'High';
  const share = (n, of) => (of ? Math.round((n / of) * 100) : 0);
  const levels = (bt.byLevel || []).map((l) => ({ ...l, leaverPct: share(l.leavers, bt.sample.leavers), stayerPct: share(l.stayers, bt.sample.stayers) }));
  const cell = 'rounded-lg p-3 text-center';

  return (
    <div className="space-y-4">
      {!bt.enoughData && (
        <div role="status" className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Not enough exit history yet to judge accuracy — {bt.sample.leavers} {bt.sample.leavers === 1 ? 'leaver' : 'leavers'} with a reading 14+ days before exit and {bt.sample.stayers} stayers with a reading from 90+ days ago. Needs at least 5 leavers and 10 stayers. The numbers below are shown for transparency but are not reliable yet.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">Counting someone as <strong>flagged</strong> when their reading was {flagged}.</p>
        <div role="group" aria-label="What counts as flagged" className="flex gap-1.5">
          {[[false, 'High only'], [true, 'Medium or High']].map(([v, label]) => (
            <button key={label} type="button" aria-pressed={broad === v} onClick={() => setBroad(v)} className={broad === v ? `${btn.quiet} border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200` : btn.quiet}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <KpiGrid cols="sm:grid-cols-2 xl:grid-cols-5">
        <KpiTile icon={UserMinus} tone="rose" label="Leavers checked" value={bt.sample.leavers} hint={`${bt.sample.exitsWithoutHistory || 0} more exits had no earlier reading.`} />
        <KpiTile icon={Users} tone="slate" label="Stayers checked" value={bt.sample.stayers} hint="Active people with a reading from 90+ days ago." />
        <KpiTile icon={Target} label="Caught (recall)" value={m.recall ?? '—'} format={fmtPct} hint="Of the people who left, how many were flagged beforehand." />
        <KpiTile icon={Crosshair} tone="blue" label="Precision" value={m.precision ?? '—'} format={fmtPct} hint="Of the people flagged, how many actually left." />
        <KpiTile icon={Scale} tone="violet" label="Accuracy" value={m.accuracy ?? '—'} format={fmtPct} hint="Share of everyone checked that the model called right." />
      </KpiGrid>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Predicted vs what happened" subtitle={`Flagged = ${flagged} in the earlier reading`} bodyClass="px-5 pb-5">
          <div className="grid grid-cols-[auto_1fr_1fr] gap-2 text-xs">
            <span />
            <span className="text-center font-semibold text-slate-500 dark:text-slate-400">Left</span>
            <span className="text-center font-semibold text-slate-500 dark:text-slate-400">Stayed</span>
            <span className="self-center font-semibold text-slate-500 dark:text-slate-400">Flagged</span>
            <div className={cn(cell, 'bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200')}><p className="text-2xl font-bold tabular-nums">{m.tp}</p><p>Caught in time</p></div>
            <div className={cn(cell, 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200')}><p className="text-2xl font-bold tabular-nums">{m.fp}</p><p>False alarm</p></div>
            <span className="self-center font-semibold text-slate-500 dark:text-slate-400">Not flagged</span>
            <div className={cn(cell, 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200')}><p className="text-2xl font-bold tabular-nums">{m.fn}</p><p>Missed</p></div>
            <div className={cn(cell, 'bg-slate-50 text-slate-700 dark:bg-[#0A110D] dark:text-slate-200')}><p className="text-2xl font-bold tabular-nums">{m.tn}</p><p>Correctly calm</p></div>
          </div>
          {(bt.avgScoreLeavers != null || bt.avgScoreStayers != null) && (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Average earlier score: leavers <strong className="text-slate-800 dark:text-slate-100">{bt.avgScoreLeavers ?? '—'}</strong>, stayers <strong className="text-slate-800 dark:text-slate-100">{bt.avgScoreStayers ?? '—'}</strong>. A bigger gap means the score separates the two groups better.
            </p>
          )}
        </ChartCard>

        <ChartCard
          title="Earlier risk level of leavers vs stayers"
          subtitle="Share of each group at each level"
          footer={
            <ul className="flex gap-4 px-5 pb-4 text-xs text-slate-600 dark:text-slate-300">
              <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.series[0] }} aria-hidden="true" />Leavers</li>
              <li className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.series[1] }} aria-hidden="true" />Stayers</li>
            </ul>
          }
        >
          {!bt.sample.leavers && !bt.sample.stayers ? (
            <ChartEmpty>No earlier readings to compare yet.</ChartEmpty>
          ) : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={levels} margin={{ left: -12, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={t.grid} />
                  <XAxis dataKey="level" tickFormatter={(l) => RISK[l]?.label || l} tick={t.tick} stroke={t.axis} />
                  <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={t.tick} stroke={t.axis} />
                  <Tooltip
                    cursor={{ fill: t.cursor }}
                    content={({ active, payload }) => {
                      const d = payload?.[0]?.payload;
                      return (
                        <ChartTip
                          active={active}
                          title={d && `Earlier level: ${d.level}`}
                          rows={d && [
                            { label: 'Leavers', value: `${d.leavers} (${d.leaverPct}%)`, color: t.series[0] },
                            { label: 'Stayers', value: `${d.stayers} (${d.stayerPct}%)`, color: t.series[1] }
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="leaverPct" name="Leavers" fill={t.series[0]} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="stayerPct" name="Stayers" fill={t.series[1]} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

/** Shown instead of the page when the user lacks company-wide manage access */
export function ModelLocked() {
  return (
    <div className={cn(cardCls, 'flex flex-col items-center gap-3 px-6 py-12 text-center')}>
      <span className="grid h-12 w-12 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-[#0A110D] dark:text-slate-400">
        <Scale className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="text-base font-semibold text-slate-900 dark:text-white">Model settings are company-wide</h2>
      <p className="max-w-md text-sm text-slate-500 dark:text-slate-400">
        Changing signal weights or checking accuracy affects everyone&apos;s scores, so it needs the attrition manage permission with company-wide scope. Ask an HR admin if you need it.
      </p>
    </div>
  );
}
