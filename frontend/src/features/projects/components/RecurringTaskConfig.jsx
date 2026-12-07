/**
 * @file RecurringTaskConfig.jsx
 * @description Switch a task to repeat on a schedule, and set how often and until when.
 */

import React from 'react';
import { Repeat } from 'lucide-react';
import { Field, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const RecurringTaskConfig = ({ isRecurring = false, onToggleRecurring, recurrence = {}, onChangeRecurrence }) => {
  const set = (patch) => onChangeRecurrence({ ...recurrence, ...patch });
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-[#1A3125]">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
            <Repeat className="h-4 w-4" />
          </span>
          <span>
            <span className="block text-xs font-semibold text-slate-900 dark:text-white">Repeat this task</span>
            <span className="block text-[11px] text-slate-500 dark:text-slate-400">A new copy is created on schedule with its dates moved forward</span>
          </span>
        </span>
        <input type="checkbox" role="switch" checked={isRecurring} onChange={(e) => onToggleRecurring(e.target.checked)} className="peer sr-only" />
        <span
          aria-hidden="true"
          className="relative h-5 w-9 shrink-0 rounded-full bg-slate-200 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#00C471] peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-[#00C471]/40 dark:bg-[#1A3125]"
        />
      </label>

      {isRecurring && (
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3 dark:border-[#1A3125]">
          <Field label="Frequency" htmlFor="rec-frequency">
            <Select id="rec-frequency" value={recurrence?.frequency || 'weekly'} onChange={(e) => set({ frequency: e.target.value })} className={inputCls}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </Select>
          </Field>
          <Field label="Repeat every" htmlFor="rec-interval">
            <input id="rec-interval" type="number" min="1" value={recurrence?.interval || 1} onChange={(e) => set({ interval: Math.max(1, parseInt(e.target.value, 10) || 1) })} className={inputCls} />
          </Field>
          <Field label="Stop after" optional htmlFor="rec-end">
            <input id="rec-end" type="date" value={recurrence?.endDate ? new Date(recurrence.endDate).toISOString().slice(0, 10) : ''} onChange={(e) => set({ endDate: e.target.value || null })} className={inputCls} />
          </Field>
        </div>
      )}
    </div>
  );
};

export default RecurringTaskConfig;
