/**
 * @file AssetAssignModal.jsx
 * @description Hand an asset in the store to an employee: who, when, in what condition, and what
 * went with it. Anyone still employed can receive equipment, including people on probation.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { UserCheck } from 'lucide-react';
import { useAssignAssetMutation } from '../assetApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { Dialog, Field, Choice, btn, inputCls, textareaCls } from '../../../components/common/kit.jsx';
import { CustodianSelect } from './CustodianSelect.jsx';
import { AssetTag, TypeIcon, todayIso } from './assetParts.jsx';

const LEFT = ['terminated', 'resigned'];

export default function AssetAssignModal({ isOpen, onClose, asset }) {
  const [employeeId, setEmployeeId] = useState('');
  const [assignedDate, setAssignedDate] = useState(todayIso());
  const [condition, setCondition] = useState('good');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const { data: employeesRes, isLoading: loadingPeople } = useGetEmployeesQuery({ limit: 200 }, { skip: !isOpen });
  const [assignAsset, { isLoading }] = useAssignAssetMutation();

  const employees = useMemo(() => {
    const raw = employeesRes?.data?.items || (Array.isArray(employeesRes?.data) ? employeesRes.data : []);
    return raw.filter((e) => !e.isDeleted && !LEFT.includes((e.status || '').toLowerCase()));
  }, [employeesRes]);

  useEffect(() => {
    if (!isOpen) return;
    setEmployeeId('');
    setAssignedDate(todayIso());
    setCondition(asset?.history?.length > 1 ? 'good' : 'new');
    setNotes('');
    setTouched(false);
  }, [isOpen, asset?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!asset) return <Dialog open={false} onClose={onClose} />;
  const person = employees.find((e) => String(e._id) === String(employeeId));
  const errors = { employee: !employeeId ? 'Choose who receives it.' : null, date: assignedDate > todayIso() ? 'The handover date cannot be in the future.' : null };

  const submit = async () => {
    setTouched(true);
    if (errors.employee || errors.date) return;
    try {
      await assignAsset({ id: asset._id, employeeId, assignedDate, condition, notes: notes.trim() }).unwrap();
      toast.success(`${asset.name} handed to ${person?.name || 'the employee'}`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be assigned.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={UserCheck}
      title="Hand over"
      subtitle={
        <span className="flex items-center gap-2 pt-1">
          <AssetTag tag={asset.assetTag} /> {asset.name}
        </span>
      }
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading}>
            {isLoading ? 'Handing over…' : person ? `Hand to ${person.name.split(' ')[0]}` : 'Hand over'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-[#0A110D]">
          <TypeIcon type={asset.type} />
          <p className="text-xs text-slate-600 dark:text-slate-300">They will see it under My Assets and can report problems with it from there.</p>
        </div>
        <Field label="Who receives it?" error={touched && errors.employee}>
          <CustodianSelect value={employeeId} onChange={setEmployeeId} employees={employees} disabled={loadingPeople} placeholder={loadingPeople ? 'Loading people…' : 'Search by name, code or department'} error={touched && Boolean(errors.employee)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Handed over on" htmlFor="assign-date" error={touched && errors.date}>
            <input id="assign-date" type="date" max={todayIso()} className={inputCls} value={assignedDate} onChange={(e) => setAssignedDate(e.target.value)} />
          </Field>
          <Field label="Condition">
            <Choice
              name="assign-condition"
              value={condition}
              onChange={setCondition}
              columns={3}
              options={[
                { value: 'new', label: 'New' },
                { value: 'good', label: 'Good' },
                { value: 'fair', label: 'Fair' }
              ]}
            />
          </Field>
        </div>
        <Field label="What went with it" htmlFor="assign-notes" optional>
          <textarea id="assign-notes" rows={2} maxLength={500} className={textareaCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Charger, laptop sleeve and lock" />
        </Field>
      </div>
    </Dialog>
  );
}
export { AssetAssignModal };
