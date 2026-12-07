/**
 * @file TaskDependencySelector.jsx
 * @description Pick the tasks this one waits on, and how (finish-to-start etc.).
 * The backend rejects cycles; a cancelled predecessor no longer blocks.
 */

import React from 'react';
import { Link2, Plus, Trash2 } from 'lucide-react';
import { btn, inputCls } from '../../../components/common/kit.jsx';
import { TASK_STATUS } from './projectParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const TYPES = [
  { value: 'FS', label: 'Finish to start' },
  { value: 'SS', label: 'Start to start' },
  { value: 'FF', label: 'Finish to finish' },
  { value: 'SF', label: 'Start to finish' }
];

export const TaskDependencySelector = ({ dependencies = [], onChange, availableTasks = [], currentTaskId = null }) => {
  const candidateTasks = availableTasks.filter((t) => String(t._id) !== String(currentTaskId));
  const idOf = (d) => String(d.taskId?._id || d.taskId || '');
  const used = new Set(dependencies.map(idOf));

  const add = () => {
    const next = candidateTasks.find((t) => !used.has(String(t._id)));
    if (next) onChange([...dependencies, { taskId: next._id, type: 'FS' }]);
  };
  const update = (idx, patch) => onChange(dependencies.map((d, i) => (i === idx ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Link2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Depends on
        </span>
        {candidateTasks.length > dependencies.length && (
          <button type="button" onClick={add} className={btn.ghost}>
            <Plus className="h-3.5 w-3.5" /> Add dependency
          </button>
        )}
      </div>

      {dependencies.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
          {candidateTasks.length ? 'No dependencies. This task can start and finish on its own.' : 'No other tasks in this project to depend on yet.'}
        </p>
      ) : (
        <ul className="space-y-2">
          {dependencies.map((dep, idx) => {
            const selected = idOf(dep);
            return (
              <li key={idx} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-2 sm:flex-row sm:items-center dark:border-[#1A3125]">
                <Select value={selected} onChange={(e) => update(idx, { taskId: e.target.value })} aria-label="Task this one depends on" className={`${inputCls} h-9 flex-1 text-xs`}>
                  <option value="">Choose a task…</option>
                  {candidateTasks
                    .filter((t) => String(t._id) === selected || !used.has(String(t._id)))
                    .map((t) => (
                      <option key={t._id} value={t._id}>
                        {t.taskCode} · {t.title} ({TASK_STATUS[t.status]?.label || t.status})
                      </option>
                    ))}
                </Select>
                <div className="flex items-center gap-2">
                  <Select value={dep.type || 'FS'} onChange={(e) => update(idx, { type: e.target.value })} aria-label="Dependency type" className={`${inputCls} h-9 w-40 text-xs`}>
                    {TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                  <button type="button" onClick={() => onChange(dependencies.filter((_, i) => i !== idx))} aria-label="Remove dependency" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default TaskDependencySelector;
