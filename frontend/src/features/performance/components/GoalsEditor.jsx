/**
 * @file GoalsEditor.jsx
 * @description Edit the personal goals of one review (title, description, target, unit, weight).
 * Total goal weight may not pass 100%. Goals lock once the self-review is submitted.
 * Props: { reviewId, initialGoals, isLocked }.
 */

import React, { useState, useEffect } from 'react';
import { Target, Plus, Trash2, Lock, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useUpdateGoalsMutation } from '../performanceApi.js';
import { cardCls, inputCls, textareaCls, btn } from '../../../components/common/kit.jsx';
import { Meter, StatusPill } from '../../projects/components/reportKit.jsx';
import { tintBtn } from '../../projects/components/projectParts.jsx';

const BLANK = { title: '', description: '', targetValue: '', metricUnit: '', weightage: 10 };
const pick = (g) => ({ _id: g._id, title: g.title || '', description: g.description || '', targetValue: g.targetValue || '', metricUnit: g.metricUnit || '', weightage: Number(g.weightage) || 0 });

export const GoalsEditor = ({ reviewId, initialGoals, isLocked = false }) => {
  const [goals, setGoals] = useState([]);
  const [updateGoals, { isLoading }] = useUpdateGoalsMutation();

  useEffect(() => {
    setGoals((initialGoals || []).map(pick));
  }, [initialGoals]);

  const total = goals.reduce((s, g) => s + (Number(g.weightage) || 0), 0);
  const over = total > 100;

  const change = (idx, field, value) =>
    setGoals((gs) => gs.map((g, i) => (i === idx ? { ...g, [field]: field === 'weightage' ? Math.max(0, Math.min(100, parseInt(value, 10) || 0)) : value } : g)));

  const handleSave = async () => {
    if (isLocked) return;
    const bad = goals.findIndex((g) => g.title.trim().length < 3);
    if (bad >= 0) return toast.error(`Goal ${bad + 1} needs a title of at least 3 characters`);
    if (over) return toast.error('Total goal weight cannot be more than 100%');
    try {
      await updateGoals({ id: reviewId, goals: goals.map(({ _id, ...g }) => ({ ...(_id ? { _id } : {}), ...g, title: g.title.trim() })) }).unwrap();
      toast.success('Goals saved');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save goals');
    }
  };

  return (
    <section className={`${cardCls} space-y-4 p-5`}>
      <header className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#1A3125]">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300">
            <Target className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Personal goals ({goals.length})</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Rated next to the KPIs. Weights are the share each goal carries, up to 100% in total.</p>
          </div>
        </div>
        {isLocked ? (
          <StatusPill status="neutral" icon={Lock}>Locked after self-review</StatusPill>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => setGoals((gs) => [...gs, { ...BLANK }])} className={tintBtn.emerald}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add goal
            </button>
            <button type="button" onClick={handleSave} disabled={isLoading || over} className={btn.primary}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              Save goals
            </button>
          </div>
        )}
      </header>

      {goals.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300">Total weight</span>
            <span className={over ? 'font-semibold text-rose-700 dark:text-rose-300' : 'font-semibold text-slate-900 dark:text-white'}>
              {total}% of 100%{over ? ' · too high' : ''}
            </span>
          </div>
          <Meter value={total} max={100} status={over ? 'critical' : total === 100 ? 'good' : 'warning'} label="Total goal weight" />
        </div>
      )}

      {goals.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
          No personal goals yet.{!isLocked && ' Use "Add goal" to set one.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {goals.map((g, idx) => (
            <li key={g._id || `new-${idx}`} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-[#1A3125] dark:bg-[#0A110D]">
              <div className="flex items-start gap-2">
                <div className="flex-1 space-y-1">
                  <label htmlFor={`goal-title-${idx}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Goal {idx + 1}</label>
                  <input id={`goal-title-${idx}`} disabled={isLocked} placeholder="e.g. Cut average ticket resolution time" value={g.title} onChange={(e) => change(idx, 'title', e.target.value)} className={inputCls} />
                </div>
                {!isLocked && (
                  <button type="button" onClick={() => setGoals((gs) => gs.filter((_, i) => i !== idx))} aria-label={`Remove goal ${idx + 1}`} className="mt-6 grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer dark:hover:bg-rose-500/10 dark:hover:text-rose-300">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor={`goal-desc-${idx}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Description <span className="font-normal text-slate-400">(optional)</span></label>
                <textarea id={`goal-desc-${idx}`} rows={2} disabled={isLocked} value={g.description} onChange={(e) => change(idx, 'description', e.target.value)} className={textareaCls} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label htmlFor={`goal-target-${idx}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Target value</label>
                  <input id={`goal-target-${idx}`} disabled={isLocked} placeholder="e.g. 24" value={g.targetValue} onChange={(e) => change(idx, 'targetValue', e.target.value)} className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`goal-unit-${idx}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Unit</label>
                  <input id={`goal-unit-${idx}`} disabled={isLocked} placeholder="e.g. hours" value={g.metricUnit} onChange={(e) => change(idx, 'metricUnit', e.target.value)} className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`goal-weight-${idx}`} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Weight (%)</label>
                  <input id={`goal-weight-${idx}`} type="number" min="0" max="100" disabled={isLocked} value={g.weightage} onChange={(e) => change(idx, 'weightage', e.target.value)} className={inputCls} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
