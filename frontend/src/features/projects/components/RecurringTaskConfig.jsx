/**
 * @file RecurringTaskConfig.jsx
 * @description Task recurrence configuration panel for recurring tasks.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 */

import React from 'react';
import { Repeat, Calendar, Clock } from 'lucide-react';

export const RecurringTaskConfig = ({
  isRecurring = false,
  onToggleRecurring,
  recurrence = {},
  onChangeRecurrence
}) => {
  return (
    <div className="space-y-3 p-3 rounded-xl border border-border bg-muted/20">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Repeat className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-foreground">Recurring Schedule</h4>
            <p className="text-[11px] text-muted-foreground">
              Automatically clone and advance task dates based on a recurring interval
            </p>
          </div>
        </div>

        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={isRecurring}
            onChange={(e) => onToggleRecurring(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-muted peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600" />
        </label>
      </div>

      {isRecurring && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/60">
          {/* Frequency */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">Frequency</label>
            <select
              value={recurrence?.frequency || 'weekly'}
              onChange={(e) =>
                onChangeRecurrence({ ...recurrence, frequency: e.target.value })
              }
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Bi-weekly (14 days)</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>

          {/* Repeat Every (Interval) */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">Repeat Every</label>
            <input
              type="number"
              min="1"
              value={recurrence?.interval || 1}
              onChange={(e) =>
                onChangeRecurrence({
                  ...recurrence,
                  interval: Math.max(1, parseInt(e.target.value, 10) || 1)
                })
              }
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          {/* End Date */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">End Recurrence (Optional)</label>
            <input
              type="date"
              value={
                recurrence?.endDate
                  ? new Date(recurrence.endDate).toISOString().slice(0, 10)
                  : ''
              }
              onChange={(e) =>
                onChangeRecurrence({
                  ...recurrence,
                  endDate: e.target.value || null
                })
              }
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default RecurringTaskConfig;
