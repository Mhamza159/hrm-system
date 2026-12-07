/**
 * @file ReviewCycleModal.jsx
 * @description Create or edit an appraisal cycle. New cycles are saved as a draft or saved and launched
 * at once; a draft can change every field, an active cycle only its deadlines, end date and description.
 *
 * SPECIFICATION:
 * - Module: M19 Performance & Appraisal (BUILD-GUIDE Section 22 · Row 19.2)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Info, Loader2, Lock, PlayCircle, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateReviewCycleMutation, useUpdateReviewCycleMutation } from '../performanceApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { CycleTimeline, isoDate } from './cycleKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const DAY = 86400000;
const plus = (days) => isoDate(new Date(Date.now() + days * DAY));
const quarterNow = () => `Q${Math.floor(new Date().getMonth() / 3) + 1}`;

const blank = () => {
  const year = new Date().getFullYear();
  const q = quarterNow();
  return {
    title: `${q} ${year} performance review`,
    description: '',
    periodType: 'quarterly',
    periodQuarter: q,
    periodYear: year,
    startDate: plus(0),
    endDate: plus(60),
    selfReviewDeadline: plus(15),
    managerReviewDeadline: plus(30),
    departmentIds: []
  };
};

const fromCycle = (c) => ({
  title: c.title || '',
  description: c.description || '',
  periodType: c.periodType || 'quarterly',
  periodQuarter: c.periodQuarter || 'None',
  periodYear: c.periodYear || new Date().getFullYear(),
  startDate: isoDate(c.startDate),
  endDate: isoDate(c.endDate),
  selfReviewDeadline: isoDate(c.selfReviewDeadline),
  managerReviewDeadline: isoDate(c.managerReviewDeadline),
  departmentIds: (c.departmentIds || []).map((d) => String(d?._id || d))
});

/** Same rules the backend applies, shown while typing */
function validate(f) {
  const e = {};
  if (f.title.trim().length < 3) e.title = 'Give the cycle a title of at least 3 characters.';
  const y = Number(f.periodYear);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) e.periodYear = 'Enter a year between 2000 and 2100.';
  for (const k of ['startDate', 'endDate', 'selfReviewDeadline', 'managerReviewDeadline']) if (!f[k]) e[k] = 'Pick a date.';
  if (f.startDate && f.endDate && f.endDate <= f.startDate) e.endDate = 'The end date must be after the start date.';
  if (f.selfReviewDeadline && f.managerReviewDeadline && f.selfReviewDeadline >= f.managerReviewDeadline)
    e.managerReviewDeadline = 'The manager deadline must come after the self-review deadline.';
  return e;
}

/**
 * @param isOpen  open state
 * @param onClose close handler
 * @param cycle   optional: the cycle to edit (Draft or Active); omit to create
 */
export const ReviewCycleModal = ({ isOpen, onClose, cycle = null }) => {
  const [createCycle, { isLoading: creating }] = useCreateReviewCycleMutation();
  const [updateCycle, { isLoading: updating }] = useUpdateReviewCycleMutation();
  const { data: deptRes } = useGetDepartmentsQuery({}, { skip: !isOpen });
  const departments = Array.isArray(deptRes?.data) ? deptRes.data : [];

  const [form, setForm] = useState(blank);
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(null); // 'draft' | 'launch' | 'save'

  useEffect(() => {
    if (!isOpen) return;
    setForm(cycle ? fromCycle(cycle) : blank());
    setTouched({});
    // Keyed on the id: a list refetch hands a new cycle object and must not wipe what is being typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, cycle?._id]);

  const isEdit = Boolean(cycle);
  const locked = isEdit && cycle.status !== 'Draft'; // Active: only deadlines, end date and description
  const busy = creating || updating;
  const errors = useMemo(() => validate(form), [form]);
  const hasErrors = Object.keys(errors).length > 0;
  const err = (k) => (touched[k] || touched.all ? errors[k] : undefined);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setTouched((t) => ({ ...t, [k]: true }));
  };
  const setType = (v) => setForm((f) => ({ ...f, periodType: v, periodQuarter: v === 'annual' ? 'None' : f.periodQuarter === 'None' ? quarterNow() : f.periodQuarter }));
  const toggleDept = (id) => set('departmentIds', form.departmentIds.includes(id) ? form.departmentIds.filter((x) => x !== id) : [...form.departmentIds, id]);

  const submit = async (mode) => {
    setTouched({ all: true });
    if (hasErrors) {
      toast.error('Fix the highlighted fields first.');
      return;
    }
    setSubmitting(mode);
    try {
      if (isEdit) {
        const body = locked
          ? { description: form.description, endDate: form.endDate, selfReviewDeadline: form.selfReviewDeadline, managerReviewDeadline: form.managerReviewDeadline }
          : { ...form, title: form.title.trim(), periodYear: Number(form.periodYear) };
        await updateCycle({ id: cycle._id, ...body }).unwrap();
        toast.success('Cycle updated');
      } else {
        const res = await createCycle({ ...form, title: form.title.trim(), periodYear: Number(form.periodYear), launchNow: mode === 'launch' }).unwrap();
        toast.success(
          mode === 'launch'
            ? `Cycle launched: ${res?.data?.totalReviewsCount ?? 0} reviews created and employees notified`
            : 'Cycle saved as a draft. Launch it when you are ready.'
        );
      }
      onClose();
    } catch (e) {
      toast.error(e?.data?.message || 'Could not save the cycle');
    } finally {
      setSubmitting(null);
    }
  };

  const spin = (mode) => (busy && submitting === mode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null);
  const footer = (
    <>
      <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>
        Cancel
      </button>
      {isEdit ? (
        <button type="button" className={btn.primary} onClick={() => submit('save')} disabled={busy}>
          {spin('save') || <Save className="h-3.5 w-3.5" />} Save changes
        </button>
      ) : (
        <>
          <button type="button" className={btn.quiet} onClick={() => submit('draft')} disabled={busy}>
            {spin('draft') || <Save className="h-3.5 w-3.5" />} Save as draft
          </button>
          <button type="button" className={btn.primary} onClick={() => submit('launch')} disabled={busy}>
            {spin('launch') || <PlayCircle className="h-3.5 w-3.5" />} Save and launch
          </button>
        </>
      )}
    </>
  );

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={busy}
      icon={CalendarRange}
      title={isEdit ? (locked ? 'Edit cycle deadlines' : 'Edit draft cycle') : 'New appraisal cycle'}
      subtitle={isEdit ? cycle.title : 'Set the review period and deadlines. You can save it as a draft and launch later.'}
      width="max-w-4xl"
      height="h-[85vh]"
      footer={footer}
    >
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit(isEdit ? 'save' : 'draft');
        }}
      >
        {locked && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p>This cycle is already running, so its reviews exist. Only the deadlines, the end date and the description can change. The title, period and departments are locked.</p>
          </div>
        )}

        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Basics</h3>
          <Field label="Title" htmlFor="cy-title" error={err('title')}>
            <input id="cy-title" className={inputCls} value={form.title} disabled={locked} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Q3 2026 performance review" />
          </Field>
          <Field label="Description" htmlFor="cy-desc" optional hint="Shown to employees with their review.">
            <textarea id="cy-desc" rows={3} maxLength={1000} className={textareaCls} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="What this cycle covers and what you expect from people" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Period type" htmlFor="cy-type">
              <Select id="cy-type" className={inputCls} value={form.periodType} disabled={locked} onChange={(e) => setType(e.target.value)}>
                <option value="quarterly">Quarterly</option>
                <option value="annual">Annual</option>
              </Select>
            </Field>
            <Field label="Quarter" htmlFor="cy-q" hint={form.periodType === 'annual' ? 'Not used for annual cycles.' : undefined}>
              <Select id="cy-q" className={inputCls} value={form.periodQuarter} disabled={locked || form.periodType === 'annual'} onChange={(e) => set('periodQuarter', e.target.value)}>
                {form.periodType === 'annual' && <option value="None">None</option>}
                <option value="Q1">Q1 (Jan to Mar)</option>
                <option value="Q2">Q2 (Apr to Jun)</option>
                <option value="Q3">Q3 (Jul to Sep)</option>
                <option value="Q4">Q4 (Oct to Dec)</option>
              </Select>
            </Field>
            <Field label="Year" htmlFor="cy-year" error={err('periodYear')}>
              <input id="cy-year" type="number" min="2000" max="2100" className={inputCls} value={form.periodYear} disabled={locked} onChange={(e) => set('periodYear', e.target.value)} />
            </Field>
          </div>
        </section>

        <section className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Dates and deadlines</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start date" htmlFor="cy-start" error={err('startDate')}>
              <input id="cy-start" type="date" className={inputCls} value={form.startDate} disabled={locked} onChange={(e) => set('startDate', e.target.value)} />
            </Field>
            <Field label="End date" htmlFor="cy-end" error={err('endDate')}>
              <input id="cy-end" type="date" className={inputCls} value={form.endDate} onChange={(e) => set('endDate', e.target.value)} />
            </Field>
            <Field label="Self-review deadline" htmlFor="cy-self" error={err('selfReviewDeadline')} hint="Employees cannot submit their self-review after this day.">
              <input id="cy-self" type="date" className={inputCls} value={form.selfReviewDeadline} onChange={(e) => set('selfReviewDeadline', e.target.value)} />
            </Field>
            <Field label="Manager review deadline" htmlFor="cy-mgr" error={err('managerReviewDeadline')} hint="Managers rate and recommend increments until this day.">
              <input id="cy-mgr" type="date" className={inputCls} value={form.managerReviewDeadline} onChange={(e) => set('managerReviewDeadline', e.target.value)} />
            </Field>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-[#1A3125] dark:bg-[#0A110D]">
            <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">Timeline preview</p>
            <CycleTimeline {...form} compact />
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Departments</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {form.departmentIds.length ? `${form.departmentIds.length} selected. Only employees in these departments get a review.` : 'None selected, so every department is included.'}
            </p>
          </div>
          <fieldset disabled={locked} className="flex flex-wrap gap-2" aria-label="Departments">
            {departments.map((d) => {
              const id = String(d._id);
              const on = form.departmentIds.includes(id);
              return (
                <label
                  key={id}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40 ${
                    on ? 'border-[#00C471] bg-emerald-50 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-200' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#1A3125] dark:text-slate-200 dark:hover:bg-[#13221B]'
                  } ${locked ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <input type="checkbox" className="h-3.5 w-3.5 accent-[#00C471]" checked={on} onChange={() => toggleDept(id)} />
                  {d.name}
                </label>
              );
            })}
            {!departments.length && <p className="text-xs text-slate-500 dark:text-slate-400">No departments found.</p>}
          </fieldset>
          {form.departmentIds.length > 0 && !locked && (
            <button type="button" className={btn.ghost} onClick={() => set('departmentIds', [])}>
              Clear and include all departments
            </button>
          )}
        </section>

        {!isEdit && (
          <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00a85a] dark:text-[#00C471]" aria-hidden="true" />
            <p>
              Launching creates one review for every eligible employee (active, probation or notice) in the chosen departments, copies the KPIs from the active template of their designation and notifies them. Employees whose designation has no template get a review without KPIs.
            </p>
          </div>
        )}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
};
