/**
 * @file RequisitionModal.jsx
 * @description Ask for headcount. A manager with a department grant asks for their own department;
 * the approver sees the justification, salary band and skills, and approval drafts the opening.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateRequisitionMutation } from '../recruitmentApi.js';
import { useGetDepartmentsQuery, useGetDesignationsQuery } from '../../departments/departmentsApi.js';
import { useGetMyProfileQuery } from '../../employees/employeesApi.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, Field, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { ChipsInput, EMPLOYMENT_TYPES } from './recruitmentParts.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const RequisitionModal = ({ isOpen, onClose }) => {
  const { canScope } = usePermission();
  const companyWide = canScope('recruitment.requisition.create', 'all');
  const { data: me } = useGetMyProfileQuery(undefined, { skip: !isOpen || companyWide });
  const myDept = String(me?.data?.departmentId?._id || me?.data?.departmentId || '');
  const [f, setF] = useState({});
  const [error, setError] = useState('');
  const { data: deptRes } = useGetDepartmentsQuery({ limit: 100 }, { skip: !isOpen });
  const { data: desRes } = useGetDesignationsQuery({ limit: 200 }, { skip: !isOpen });
  const [createRequisition, { isLoading }] = useCreateRequisitionMutation();

  const allDepts = deptRes?.data?.items || deptRes?.data || [];
  // A department grant: only the requester's own department is offered
  const departments = companyWide ? allDepts : allDepts.filter((d) => myDept && String(d._id) === myDept);

  useEffect(() => {
    if (!isOpen) return;
    setF({ departmentId: '', designationId: '', openingsCount: 1, employmentType: 'Full-time', minExperienceYears: 1, minSalary: '', maxSalary: '', justification: '', requiredSkills: [] });
    setError('');
  }, [isOpen]);
  useEffect(() => {
    if (isOpen && !companyWide && departments.length === 1 && !f.departmentId) setF((s) => ({ ...s, departmentId: departments[0]._id }));
  }, [isOpen, companyWide, departments, f.departmentId]);

  const designations = useMemo(() => {
    const all = desRes?.data?.items || desRes?.data || [];
    return f.departmentId ? all.filter((d) => !d.departmentId || String(d.departmentId?._id || d.departmentId) === String(f.departmentId)) : [];
  }, [desRes, f.departmentId]);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));

  const submit = async (e) => {
    e.preventDefault();
    const min = Number(f.minSalary);
    const max = Number(f.maxSalary);
    if (!f.departmentId || !f.designationId) return setError('Choose the department and designation.');
    if (!(min > 0) || !(max > 0)) return setError('Enter the monthly salary band.');
    if (max < min) return setError('The top of the band is below the bottom.');
    if (f.justification.trim().length < 5) return setError('Explain why this headcount is needed.');
    try {
      await createRequisition({
        departmentId: f.departmentId,
        designationId: f.designationId,
        openingsCount: Number(f.openingsCount) || 1,
        employmentType: f.employmentType,
        minExperienceYears: Number(f.minExperienceYears) || 0,
        minSalaryPaisa: Math.round(min * 100),
        maxSalaryPaisa: Math.round(max * 100),
        justification: f.justification.trim(),
        requiredSkills: f.requiredSkills
      }).unwrap();
      toast.success('Request sent for approval. HR and the approver have been notified.');
      onClose();
    } catch (err) {
      setError(err?.data?.errors?.[0]?.message || err?.data?.message || 'Could not send the request.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={UserPlus}
      title="Request headcount"
      subtitle="Once approved, a draft opening is created from this request."
      width="max-w-2xl"
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>Cancel</button>
          <button type="submit" form="req-form" className={btn.primary} disabled={isLoading}>{isLoading ? 'Sending…' : 'Send for approval'}</button>
        </>
      }
    >
      <form id="req-form" onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
        {!companyWide && me && departments.length === 0 && allDepts.length > 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Your profile has no department, so you cannot request headcount. Ask HR to set it.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="req-dept" hint={!companyWide ? 'Your department' : undefined}>
            <Select id="req-dept" className={inputCls} value={f.departmentId || ''} disabled={!companyWide} onChange={(e) => setF((s) => ({ ...s, departmentId: e.target.value, designationId: '' }))}>
              <option value="">Choose…</option>
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="Designation" htmlFor="req-des">
            <Select id="req-des" className={inputCls} value={f.designationId || ''} onChange={set('designationId')} disabled={!f.departmentId}>
              <option value="">{f.departmentId ? 'Choose…' : 'Choose a department first'}</option>
              {designations.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
            </Select>
          </Field>
          <Field label="People needed" htmlFor="req-count">
            <input id="req-count" type="number" min="1" max="50" className={inputCls} value={f.openingsCount ?? 1} onChange={set('openingsCount')} />
          </Field>
          <Field label="Type" htmlFor="req-type">
            <Select id="req-type" className={inputCls} value={f.employmentType || 'Full-time'} onChange={set('employmentType')}>
              {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Salary from (PKR / month)" htmlFor="req-min">
            <input id="req-min" type="number" min="1" className={inputCls} value={f.minSalary ?? ''} onChange={set('minSalary')} />
          </Field>
          <Field label="Salary to (PKR / month)" htmlFor="req-max">
            <input id="req-max" type="number" min="1" className={inputCls} value={f.maxSalary ?? ''} onChange={set('maxSalary')} />
          </Field>
          <Field label="Minimum experience (years)" htmlFor="req-exp">
            <input id="req-exp" type="number" min="0" max="40" step="0.5" className={inputCls} value={f.minExperienceYears ?? 0} onChange={set('minExperienceYears')} />
          </Field>
        </div>
        <Field label="Skills the person needs" htmlFor="req-skills" optional hint="These become the opening's requirements, which the AI scores applicants against.">
          <ChipsInput id="req-skills" value={f.requiredSkills || []} onChange={set('requiredSkills')} placeholder="Type and press Enter" />
        </Field>
        <Field label="Why is this needed?" htmlFor="req-why">
          <textarea id="req-why" rows={3} className={textareaCls} value={f.justification || ''} onChange={set('justification')} placeholder="For example: replacing a leaver, a new client project starting in March" />
        </Field>
      </form>
    </Dialog>
  );
};

export default RequisitionModal;
