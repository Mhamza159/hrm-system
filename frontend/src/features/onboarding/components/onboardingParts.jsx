/**
 * @file onboardingParts.jsx
 * @description Pieces shared by the onboarding page, its detail dialog and My tasks:
 * who may work a task, the complete / undo control, and a small progress ring.
 */

import React, { useId, useState } from 'react';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCompleteTaskMutation, useReopenTaskMutation } from '../onboardingApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { btn, textareaCls } from '../../../components/common/kit.jsx';
import { tintBtn } from '../../projects/components/projectParts.jsx';
import { motionTokens, springs } from '../../../lib/motion.js';

const idOf = (v) => (v && typeof v === 'object' ? v._id || v.id : v);
const same = (a, b) => a != null && b != null && String(idOf(a)) === String(idOf(b));

/**
 * Mirrors the backend rule for working a task: HR, the task owner (a User), or the new hire
 * for their own employee-tasks. Only hides buttons; the backend still decides.
 */
export function useLifecycleMe() {
  const { can } = usePermission();
  const user = useSelector((s) => s.auth.user);
  const userId = user?._id || user?.id;
  const employeeId = idOf(user?.employeeId);
  const canManage = can('onboard.manage');
  return {
    canManage,
    canWork: (checklist, task) =>
      canManage || same(task?.ownerId, userId) || (task?.roleAssignee === 'employee' && same(checklist?.employeeId, employeeId))
  };
}

/** Mark done (with optional notes) or undo a done task. Toasts the backend's message either way. */
export function TaskActions({ task, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const reduce = useReducedMotion();
  const notesId = useId();
  const [complete, { isLoading: completing }] = useCompleteTaskMutation();
  const [reopen, { isLoading: reopening }] = useReopenTaskMutation();

  const run = async (request) => {
    try {
      const res = await request.unwrap();
      toast.success(res?.message || 'Task updated');
      setOpen(false);
      setNotes('');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not update the task');
    }
  };

  if (task.completed) {
    return (
      <button type="button" className={tintBtn.slate} disabled={disabled || reopening} onClick={() => run(reopen(task._id))}>
        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> {reopening ? 'Undoing…' : 'Undo'}
      </button>
    );
  }

  return (
    <div className="flex w-full flex-col items-stretch gap-2 sm:w-72 sm:items-end">
      {!open && (
        <button type="button" className={`${tintBtn.emerald} self-end`} disabled={disabled} onClick={() => setOpen(true)}>
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Mark done
        </button>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={reduce ? { duration: motionTokens.duration.instant } : springs.gentle}
            className="w-full overflow-hidden"
          >
            <label htmlFor={notesId} className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id={notesId}
              rows={2}
              value={notes}
              maxLength={500}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the next person should know"
              className={textareaCls}
            />
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className={btn.ghost} onClick={() => setOpen(false)} disabled={completing}>
                Cancel
              </button>
              <button
                type="button"
                className={btn.primary}
                disabled={completing || disabled}
                onClick={() => run(complete({ taskId: task._id, ...(notes.trim() ? { notes: notes.trim() } : {}) }))}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> {completing ? 'Saving…' : 'Complete task'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Small ring with the percentage in the middle; grows in once, respects reduced motion */
export function ProgressRing({ value = 0, size = 48, stroke = 5 }) {
  const reduce = useReducedMotion();
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${v}% complete`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-100 dark:stroke-[#1A3125]" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          className={v === 100 ? 'stroke-[#00C471]' : 'stroke-[#00a85a] dark:stroke-[#00C471]'}
          strokeDasharray={c}
          initial={{ strokeDashoffset: reduce ? c * (1 - v / 100) : c }}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={reduce ? { duration: 0 } : springs.gentle}
        />
      </svg>
      <span className="absolute text-[11px] font-bold tabular-nums text-slate-900 dark:text-white">{v}%</span>
    </div>
  );
}
