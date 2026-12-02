/**
 * @file AssetRequestModal.jsx
 * @description Ask for equipment. People who may only request for themselves (asset.request own)
 * ask for themselves; managers pick someone in their department; HR picks anyone. HR allocates.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PackagePlus } from 'lucide-react';
import { useCreateAssetRequestMutation } from '../assetApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { usePermission } from '../../../hooks/usePermission.js';
import { Dialog, Field, Choice, btn, textareaCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { CustodianSelect } from './CustodianSelect.jsx';
import { TYPES, PRIORITY } from './assetParts.jsx';

const LEFT = ['terminated', 'resigned'];

export default function AssetRequestModal({ isOpen, onClose, forEmployeeId }) {
  const { user } = useAuth();
  const { canScope } = usePermission();
  const forOthers = canScope('asset.request', 'department');
  const myEmpId = String(user?.employeeId?._id || user?.employeeId || '');

  const [employeeId, setEmployeeId] = useState('');
  const [assetType, setAssetType] = useState('laptop');
  const [priority, setPriority] = useState('medium');
  const [specs, setSpecs] = useState('');
  const [justification, setJustification] = useState('');
  const [touched, setTouched] = useState(false);
  const { data: employeesRes, isLoading: loadingPeople } = useGetEmployeesQuery({ limit: 200 }, { skip: !isOpen || !forOthers });
  const [createRequest, { isLoading }] = useCreateAssetRequestMutation();

  const employees = useMemo(() => {
    const raw = employeesRes?.data?.items || (Array.isArray(employeesRes?.data) ? employeesRes.data : []);
    return raw.filter((e) => !e.isDeleted && !LEFT.includes((e.status || '').toLowerCase()));
  }, [employeesRes]);

  useEffect(() => {
    if (!isOpen) return;
    setEmployeeId(forEmployeeId || (forOthers ? '' : myEmpId));
    setAssetType('laptop');
    setPriority('medium');
    setSpecs('');
    setJustification('');
    setTouched(false);
  }, [isOpen, forEmployeeId, forOthers, myEmpId]);

  const target = employees.find((e) => String(e._id) === String(employeeId));
  const forSelf = String(employeeId) === myEmpId;
  const errors = {
    employee: !employeeId ? 'Choose who it is for.' : null,
    why: justification.trim().length < 5 ? 'Say why it is needed (at least 5 characters).' : null
  };

  const submit = async () => {
    setTouched(true);
    if (errors.employee || errors.why) return;
    try {
      await createRequest({ employeeId, assetType, priority, specificationsRequired: specs.trim(), justification: justification.trim() }).unwrap();
      toast.success(`${TYPES[assetType].label} requested`, { description: 'HR will allocate one or get back to you.' });
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The request could not be sent.');
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={isLoading}
      icon={PackagePlus}
      width="max-w-2xl"
      title="Request equipment"
      subtitle={forOthers ? 'For yourself or someone in your team. HR allocates it from the store.' : 'For your own work. HR allocates it from the store.'}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={isLoading}>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={submit} disabled={isLoading}>
            {isLoading ? 'Sending…' : forSelf || !target ? 'Send request' : `Request for ${target.name.split(' ')[0]}`}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {forOthers && (
          <Field label="Who is it for?" error={touched && errors.employee}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1">
                <CustodianSelect value={employeeId} onChange={setEmployeeId} employees={employees} disabled={loadingPeople} placeholder={loadingPeople ? 'Loading people…' : 'Search by name, code or department'} error={touched && Boolean(errors.employee)} />
              </div>
              {myEmpId && !forSelf && (
                <button type="button" className={btn.ghost} onClick={() => setEmployeeId(myEmpId)}>
                  For me
                </button>
              )}
            </div>
          </Field>
        )}

        <Field label="What is needed?">
          <div role="radiogroup" aria-label="Equipment type" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {Object.entries(TYPES).map(([key, t]) => {
              const on = assetType === key;
              const Icon = t.icon;
              return (
                <label
                  key={key}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 text-center text-[11px] font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
                    on ? 'border-[#00C471] bg-emerald-50/60 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-[#1A3125] dark:text-slate-300'
                  )}
                >
                  <input type="radio" name="request-type" value={key} checked={on} onChange={() => setAssetType(key)} className="sr-only" />
                  <Icon className="h-5 w-5" />
                  {t.label}
                </label>
              );
            })}
          </div>
        </Field>

        <Field label="How soon">
          <Choice name="request-priority" value={priority} onChange={setPriority} columns={3} options={Object.entries(PRIORITY).map(([value, p]) => ({ value, label: p.label }))} />
        </Field>

        <Field label="Specification" htmlFor="request-specs" optional>
          <textarea id="request-specs" rows={2} maxLength={500} className={textareaCls} value={specs} onChange={(e) => setSpecs(e.target.value)} placeholder="e.g. 16 GB RAM, 512 GB SSD, works with Ubuntu" />
        </Field>
        <Field label="Why is it needed?" htmlFor="request-why" error={touched && errors.why}>
          <textarea id="request-why" rows={3} maxLength={1000} className={textareaCls} value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="e.g. New joiner starting Monday on the mobile team" />
        </Field>
      </div>
    </Dialog>
  );
}
export { AssetRequestModal };
