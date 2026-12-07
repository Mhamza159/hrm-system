/**
 * @file KpiTemplateModal.jsx
 * @description Builder for creating and editing KPI templates. Rows can be added, removed and
 * reordered; a live meter shows the weight total, and saving stays off until every backend rule passes.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Target, Plus, Trash2, ArrowUp, ArrowDown, Scale, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateKpiTemplateMutation, useUpdateKpiTemplateMutation } from '../performanceApi.js';
import { useGetDesignationsQuery } from '../../departments/departmentsApi.js';
import { Dialog, Field, btn, inputCls, textareaCls, cardCls } from '../../../components/common/kit.jsx';
import { Meter, StatusPill } from '../../projects/components/reportKit.jsx';
import { tintBtn } from '../../projects/components/projectParts.jsx';
import { LIMITS, splitEvenly, validateTemplate, weightState } from './templateKit.jsx';
import { Select } from '../../../components/common/Select.jsx';

const FORM_ID = 'kpi-template-form';

/**
 * @param template              template to edit, or null to create
 * @param defaultDesignationId  optional designation to preselect when creating (coverage shortcut)
 */
export const KpiTemplateModal = ({ isOpen, onClose, template, defaultDesignationId }) => {
  const [createTemplate, { isLoading: isCreating }] = useCreateKpiTemplateMutation();
  const [updateTemplate, { isLoading: isUpdating }] = useUpdateKpiTemplateMutation();
  const { data: desigData } = useGetDesignationsQuery();
  const designations = desigData?.data || [];

  const nextKey = useRef(0);
  const newRow = (k = {}) => ({
    key: nextKey.current++,
    title: k.title || '',
    description: k.description || '',
    weightage: k.weightage == null ? '' : String(k.weightage),
    targetCriteria: k.targetCriteria || ''
  });

  const [form, setForm] = useState({ name: '', designationId: '', description: '', isActive: true, kpis: [] });
  const [touched, setTouched] = useState({});
  const [serverError, setServerError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTouched({});
    setServerError(null);
    setForm(
      template
        ? {
            name: template.name || '',
            designationId: template.designationId?._id || template.designationId || '',
            description: template.description || '',
            isActive: template.isActive ?? true,
            kpis: (template.kpis || []).map((k) => newRow(k))
          }
        : { name: '', designationId: defaultDesignationId || '', description: '', isActive: true, kpis: [newRow({ weightage: 100 })] }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, template, defaultDesignationId]);

  const { errors, issues, valid, total } = useMemo(() => validateTemplate(form), [form]);
  const ws = weightState(total);
  const isSaving = isCreating || isUpdating;
  const isEdit = Boolean(template?._id);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setKpi = (i, patch) => setForm((f) => ({ ...f, kpis: f.kpis.map((k, j) => (j === i ? { ...k, ...patch } : k)) }));
  const touch = (id) => setTouched((t) => (t[id] ? t : { ...t, [id]: true }));
  const show = (id, msg) => (touched[id] ? msg : undefined);

  const addKpi = () => {
    const left = Math.max(0, 100 - total);
    set({ kpis: [...form.kpis, newRow({ weightage: left || '' })] });
  };
  const removeKpi = (i) => set({ kpis: form.kpis.filter((_, j) => j !== i) });
  const moveKpi = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= form.kpis.length) return;
    const kpis = [...form.kpis];
    [kpis[i], kpis[j]] = [kpis[j], kpis[i]];
    set({ kpis });
  };
  const evenSplit = () => {
    const w = splitEvenly(form.kpis.length);
    set({ kpis: form.kpis.map((k, i) => ({ ...k, weightage: String(w[i]) })) });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!valid || isSaving) return;
    setServerError(null);
    const body = {
      name: form.name.trim(),
      designationId: form.designationId,
      description: form.description.trim(),
      isActive: form.isActive,
      kpis: form.kpis.map((k) => ({ title: k.title.trim(), description: k.description.trim(), weightage: Number(k.weightage), targetCriteria: k.targetCriteria.trim() }))
    };
    try {
      if (isEdit) {
        await updateTemplate({ id: template._id, ...body }).unwrap();
        toast.success(`Template "${body.name}" updated`);
      } else {
        await createTemplate(body).unwrap();
        toast.success(`Template "${body.name}" created`);
      }
      onClose();
    } catch (err) {
      setServerError({ message: err?.data?.message || 'Could not save the template', list: Array.isArray(err?.data?.errors) ? err.data.errors : [] });
      toast.error(err?.data?.message || 'Could not save the template');
    }
  };

  const footer = (
    <>
      <p className="me-auto text-xs text-slate-500 dark:text-slate-400" aria-live="polite">
        {valid ? 'Ready to save' : `${issues.length} thing${issues.length === 1 ? '' : 's'} to fix: ${issues[0]}`}
      </p>
      <button type="button" onClick={onClose} disabled={isSaving} className={btn.quiet}>
        Cancel
      </button>
      <button type="submit" form={FORM_ID} disabled={!valid || isSaving} className={btn.primary}>
        {isSaving ? 'Saving…' : isEdit ? 'Save changes' : 'Create template'}
      </button>
    </>
  );

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isSaving}
      icon={Target}
      title={isEdit ? 'Edit KPI template' : 'New KPI template'}
      subtitle="List what people in this designation are measured on. Weights must add up to 100%."
      width="max-w-4xl"
      height="h-[85vh]"
      footer={footer}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="space-y-6" noValidate>
        {serverError && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <p className="flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4" aria-hidden="true" /> {serverError.message}
            </p>
            {serverError.list.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 ps-6 text-xs">
                {serverError.list.map((e, i) => (
                  <li key={i}>{e.field ? `${e.field.replace(/^body\./, '')}: ` : ''}{e.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Template name" htmlFor="tpl-name" error={show('name', errors.name)}>
            <input id="tpl-name" className={inputCls} value={form.name} maxLength={LIMITS.nameMax} placeholder="e.g. Software engineer KPIs" onChange={(e) => set({ name: e.target.value })} onBlur={() => touch('name')} />
          </Field>
          <Field label="Designation" htmlFor="tpl-desig" error={show('desig', errors.designationId)} hint="Employees with this designation get these KPIs.">
            <Select id="tpl-desig" className={inputCls} value={form.designationId} onChange={(e) => set({ designationId: e.target.value })} onBlur={() => touch('desig')}>
              <option value="">Select a designation</option>
              {designations.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.title}
                  {d.departmentId?.name ? ` · ${d.departmentId.name}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Description" optional htmlFor="tpl-desc" error={show('desc', errors.description)}>
              <textarea id="tpl-desc" rows={2} className={textareaCls} value={form.description} maxLength={LIMITS.descMax} placeholder="What this template is for" onChange={(e) => set({ description: e.target.value })} onBlur={() => touch('desc')} />
            </Field>
          </div>
        </div>

        <div className={`${cardCls} flex items-center justify-between gap-4 p-4`}>
          <div>
            <p id="tpl-active-label" className="text-sm font-semibold text-slate-900 dark:text-white">Active</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Only active templates are used when a review cycle launches.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.isActive}
            aria-labelledby="tpl-active-label"
            onClick={() => set({ isActive: !form.isActive })}
            className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${form.isActive ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-[#1A3125]'}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${form.isActive ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
          </button>
        </div>

        {/* Live weight total */}
        <div className={`${cardCls} space-y-2 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Total weight <span className="tabular-nums">{total}%</span> <span className="font-normal text-slate-500 dark:text-slate-400">of 100%</span>
            </p>
            <div className="flex items-center gap-2">
              <StatusPill status={ws.status}>{ws.text}</StatusPill>
              <button type="button" onClick={evenSplit} disabled={!form.kpis.length} className={tintBtn.sky}>
                <Scale className="h-3.5 w-3.5" aria-hidden="true" /> Split evenly
              </button>
            </div>
          </div>
          <Meter value={total} status={ws.status} label="Total KPI weight" />
        </div>

        {/* KPI rows */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">KPIs ({form.kpis.length})</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Each KPI is rated 1 to 5 in a review; its weight decides how much it counts.</p>
            </div>
            <button type="button" onClick={addKpi} className={tintBtn.emerald}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add KPI
            </button>
          </div>

          {form.kpis.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-[#1A3125] dark:text-slate-400">Add at least one KPI.</p>}

          {form.kpis.map((k, i) => {
            const e = errors.kpis[i] || {};
            const id = `kpi-${k.key}`;
            return (
              <div key={k.key} className={`${cardCls} space-y-3 p-4`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">KPI {i + 1}</span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveKpi(i, -1)} disabled={i === 0} aria-label={`Move KPI ${i + 1} up`} className={`${btn.ghost} disabled:opacity-40`}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => moveKpi(i, 1)} disabled={i === form.kpis.length - 1} aria-label={`Move KPI ${i + 1} down`} className={`${btn.ghost} disabled:opacity-40`}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => removeKpi(i)} aria-label={`Remove KPI ${i + 1}`} className={`${btn.ghost} hover:text-rose-600 dark:hover:text-rose-400`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                  <Field label="Title" htmlFor={`${id}-t`} error={show(`${id}-t`, e.title)}>
                    <input id={`${id}-t`} className={inputCls} value={k.title} maxLength={LIMITS.titleMax} placeholder="e.g. On-time delivery" onChange={(ev) => setKpi(i, { title: ev.target.value })} onBlur={() => touch(`${id}-t`)} />
                  </Field>
                  <Field label="Weight (%)" htmlFor={`${id}-w`} error={show(`${id}-w`, e.weightage && 'Whole number 1–100')}>
                    <input id={`${id}-w`} type="number" inputMode="numeric" min={1} max={100} step={1} className={`${inputCls} tabular-nums`} value={k.weightage} onChange={(ev) => setKpi(i, { weightage: ev.target.value })} onBlur={() => touch(`${id}-w`)} />
                  </Field>
                </div>
                <Field label="Target criteria" htmlFor={`${id}-c`} hint="What meeting this KPI looks like." error={show(`${id}-c`, e.targetCriteria)}>
                  <input id={`${id}-c`} className={inputCls} value={k.targetCriteria} maxLength={LIMITS.criteriaMax} placeholder="e.g. 90% of tasks delivered by their due date" onChange={(ev) => setKpi(i, { targetCriteria: ev.target.value })} onBlur={() => touch(`${id}-c`)} />
                </Field>
                <Field label="Description" optional htmlFor={`${id}-d`} error={show(`${id}-d`, e.description)}>
                  <textarea id={`${id}-d`} rows={2} className={textareaCls} value={k.description} maxLength={LIMITS.descMax} placeholder="How a reviewer should judge this" onChange={(ev) => setKpi(i, { description: ev.target.value })} onBlur={() => touch(`${id}-d`)} />
                </Field>
              </div>
            );
          })}
        </section>
      </form>
    </Dialog>
  );
};
