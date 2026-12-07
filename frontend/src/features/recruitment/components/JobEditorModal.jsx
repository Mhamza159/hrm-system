/**
 * @file JobEditorModal.jsx
 * @description Create or edit a job opening. Requirements drive the AI fit score, so an opening
 * without them is flagged before it is published.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateJobMutation, useUpdateJobMutation } from '../recruitmentApi.js';
import { useGetDepartmentsQuery, useGetDesignationsQuery } from '../../departments/departmentsApi.js';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { ChipsInput, EMPLOYMENT_TYPES } from './recruitmentParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

const blank = {
  title: '', departmentId: '', designationId: '', employmentType: 'Full-time', location: 'Islamabad, Pakistan',
  description: '', requirements: [], responsibilities: [], minExperienceYears: 0, minSalary: '', maxSalary: '',
  isSalaryDisclosed: false, closingDate: '', status: 'Draft'
};

const fromJob = (j) => ({
  title: j.title || '',
  departmentId: j.departmentId?._id || j.departmentId || '',
  designationId: j.designationId?._id || j.designationId || '',
  employmentType: j.employmentType || 'Full-time',
  location: j.location || '',
  description: j.description || '',
  requirements: j.requirements || [],
  responsibilities: j.responsibilities || [],
  minExperienceYears: j.minExperienceYears ?? 0,
  minSalary: j.minSalaryPaisa ? String(j.minSalaryPaisa / 100) : '',
  maxSalary: j.maxSalaryPaisa ? String(j.maxSalaryPaisa / 100) : '',
  isSalaryDisclosed: Boolean(j.isSalaryDisclosed),
  closingDate: j.closingDate ? new Date(j.closingDate).toISOString().slice(0, 10) : '',
  status: j.status || 'Draft'
});

export function JobEditorModal({ open, onClose, job }) {
  const editing = Boolean(job?._id);
  const [f, setF] = useState(blank);
  const [error, setError] = useState('');
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !open });
  const { data: desRes } = useGetDesignationsQuery({ limit: 200 }, { skip: !open });
  const [createJob, { isLoading: creating }] = useCreateJobMutation();
  const [updateJob, { isLoading: updating }] = useUpdateJobMutation();
  const busy = creating || updating;

  useEffect(() => {
    if (open) {
      setF(job ? fromJob(job) : blank);
      setError('');
    }
  }, [open, job]);

  const departments = deptRes?.data?.items || deptRes?.data || [];
  const designations = useMemo(() => {
    const all = desRes?.data?.items || desRes?.data || [];
    return f.departmentId ? all.filter((d) => !d.departmentId || String(d.departmentId?._id || d.departmentId) === String(f.departmentId)) : all;
  }, [desRes, f.departmentId]);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v }));

  const submit = async (e) => {
    e.preventDefault();
    if (f.title.trim().length < 3) return setError('Give the opening a title of at least 3 characters.');
    if (!f.departmentId || !f.designationId) return setError('Choose the department and designation.');
    if (f.description.trim().length < 10) return setError('Describe the role in at least a sentence.');
    const min = Math.round(Number(f.minSalary || 0) * 100);
    const max = Math.round(Number(f.maxSalary || 0) * 100);
    if (min && max && max < min) return setError('The top of the salary range is below the bottom.');
    if (f.status === 'Published' && f.closingDate && f.closingDate < new Date().toISOString().slice(0, 10)) {
      return setError('The closing date has passed. Move it forward or keep the opening as a draft.');
    }
    const body = {
      title: f.title.trim(),
      departmentId: f.departmentId,
      designationId: f.designationId,
      employmentType: f.employmentType,
      location: f.location.trim() || 'Not specified',
      description: f.description.trim(),
      requirements: f.requirements,
      responsibilities: f.responsibilities,
      minExperienceYears: Number(f.minExperienceYears) || 0,
      minSalaryPaisa: min,
      maxSalaryPaisa: max,
      isSalaryDisclosed: f.isSalaryDisclosed,
      closingDate: f.closingDate || null,
      status: f.status
    };
    try {
      if (editing) await updateJob({ id: job._id, ...body }).unwrap();
      else await createJob(body).unwrap();
      toast.success(editing ? 'Opening saved.' : f.status === 'Published' ? 'Opening published on the careers page.' : 'Draft opening created.');
      onClose();
    } catch (err) {
      setError(err?.data?.errors?.[0]?.message || err?.data?.message || 'Could not save the opening.');
    }
  };

  const statusOptions = [
    { value: 'Draft', label: 'Draft', description: 'Only HR can see it.' },
    { value: 'Published', label: 'Published', description: 'On the careers page and internal board.', disabled: job?.status === 'Closed' },
    ...(editing ? [{ value: 'Closed', label: 'Closed', description: 'No new applications.' }] : [])
  ];

  return (
    <Dialog
      open={open}
      onClose={onClose}
      busy={busy}
      icon={Briefcase}
      title={editing ? `Edit ${job.title}` : 'New opening'}
      subtitle={editing ? 'Changes apply to new screenings; run the screening again for existing candidates.' : 'Applicants are scored against the requirements you list.'}
      width="max-w-3xl"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="job-form" className={btn.primary} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save opening' : f.status === 'Published' ? 'Publish opening' : 'Save draft'}</button>
        </>
      }
    >
      <form id="job-form" onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        <Field label="Title" htmlFor="job-title">
          <input id="job-title" className={inputCls} value={f.title} onChange={set('title')} placeholder="Senior MERN Developer" maxLength={100} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="job-dept">
            <Select id="job-dept" className={inputCls} value={f.departmentId} onChange={(e) => setF((s) => ({ ...s, departmentId: e.target.value, designationId: '' }))}>
              <option value="">Choose…</option>
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="Designation" htmlFor="job-des">
            <Select id="job-des" className={inputCls} value={f.designationId} onChange={set('designationId')} disabled={!f.departmentId}>
              <option value="">{f.departmentId ? 'Choose…' : 'Choose a department first'}</option>
              {designations.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
            </Select>
          </Field>
          <Field label="Type" htmlFor="job-type">
            <Select id="job-type" className={inputCls} value={f.employmentType} onChange={set('employmentType')}>
              {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Location" htmlFor="job-loc">
            <input id="job-loc" className={inputCls} value={f.location} onChange={set('location')} placeholder="Lahore, hybrid" />
          </Field>
        </div>

        <Field label="About the role" htmlFor="job-desc">
          <textarea id="job-desc" rows={4} className={textareaCls} value={f.description} onChange={set('description')} placeholder="What the person will own and who they will work with." />
        </Field>

        <Field label="Requirements" htmlFor="job-reqs" hint="One skill or qualification per item, e.g. Node.js, ACCA or CA, 3 years in fintech. The AI scores applicants against these.">
          <ChipsInput id="job-reqs" value={f.requirements} onChange={set('requirements')} placeholder="Type and press Enter" />
        </Field>
        {f.requirements.length === 0 && (
          <p className="-mt-3 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" /> Without requirements, applicants to this opening cannot be scored.
          </p>
        )}

        <Field label="Responsibilities" htmlFor="job-resp" optional>
          <ChipsInput id="job-resp" value={f.responsibilities} onChange={set('responsibilities')} placeholder="Type and press Enter" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Minimum experience (years)" htmlFor="job-exp">
            <input id="job-exp" type="number" min="0" max="40" step="0.5" className={inputCls} value={f.minExperienceYears} onChange={set('minExperienceYears')} />
          </Field>
          <Field label="Salary from (PKR / month)" htmlFor="job-min" optional>
            <input id="job-min" type="number" min="0" className={inputCls} value={f.minSalary} onChange={set('minSalary')} />
          </Field>
          <Field label="Salary to (PKR / month)" htmlFor="job-max" optional>
            <input id="job-max" type="number" min="0" className={inputCls} value={f.maxSalary} onChange={set('maxSalary')} />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#00C471]" checked={f.isSalaryDisclosed} onChange={set('isSalaryDisclosed')} />
          Show the salary range on the careers page and the internal board
        </label>

        <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
          <Field label="Status">
            <Choice name="job-status" value={f.status} onChange={set('status')} options={statusOptions} columns={editing ? 3 : 2} />
          </Field>
          <Field label="Closing date" htmlFor="job-close" optional hint="Applications stop after this day.">
            <input id="job-close" type="date" className={cn(inputCls)} value={f.closingDate} onChange={set('closingDate')} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

export default JobEditorModal;
