/**
 * @file TaskCalendarDayModal.jsx
 * @description Lists the tasks scheduled on one calendar day; a row opens the task.
 */

import React from 'react';
import { Calendar, ChevronRight } from 'lucide-react';
import { Dialog, btn } from '../../../components/common/kit.jsx';
import { PriorityChip, StatusChip, DueLabel, ChecklistMeter, TaskBadges } from './tasksParts.jsx';

export const TaskCalendarDayModal = ({ isOpen, onClose, date, tasks = [], onSelectTask }) => {
  const label = date ? new Date(date).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : '';

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen && Boolean(date)}
      onClose={onClose}
      title={label}
      subtitle={`${tasks.length} task${tasks.length === 1 ? '' : 's'} on this day`}
      icon={Calendar}
      footer={
        <button type="button" className={btn.quiet} onClick={onClose}>
          Close
        </button>
      }
    >
      {tasks.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Nothing is scheduled on this day.</p>
      ) : (
        <ul className="space-y-2">
          {tasks.map((t) => (
            <li key={t._id}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectTask(t._id);
                }}
                className="group w-full space-y-2 rounded-lg border border-slate-200 p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-[#1A3125] dark:hover:border-[#24402F] dark:hover:bg-[#13221B] cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{t.taskCode}</span>
                  <span className="flex-1" />
                  <PriorityChip priority={t.priority} />
                  <StatusChip status={t.status} />
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{t.title}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-xs text-slate-500 dark:text-slate-400">{t.projectId?.name || 'No project'}</span>
                  <TaskBadges task={t} />
                  <span className="flex-1" />
                  <DueLabel task={t} />
                  <ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 dark:text-slate-600" aria-hidden="true" />
                </div>
                <ChecklistMeter task={t} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
};

export default TaskCalendarDayModal;
