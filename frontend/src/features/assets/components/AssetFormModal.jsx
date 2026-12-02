/**
 * @file AssetFormModal.jsx
 * @description Register a new asset or edit one: what it is, its tag and serial, where and when it
 * was bought, warranty and licence dates, and specifications for the types that have them.
 * Cost is typed in PKR and sent in paisa. Tag and serial are fixed once registered.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PackagePlus } from 'lucide-react';
import { useCreateAssetMutation, useUpdateAssetMutation } from '../assetApi.js';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { cn } from '../../../lib/utils.js';
import { TYPES, isoDay, pkr } from './assetParts.jsx';

const HARDWARE = ['laptop', 'desktop', 'tablet', 'smartphone'];
const LIFE = { laptop: 3, desktop: 4, monitor: 5, smartphone: 2, tablet: 3, printer: 5, network_device: 5, software_license: 1, other: 3 };
const EMPTY = { assetTag: '', name: '', type: 'laptop', serialNumber: '', modelNumber: '', vendorName: '', purchaseCostPkr: '', purchaseDate: '', warrantyExpiresAt: '', licenseExpiresAt: '', processor: '', ramGb: '', storageGb: '', os: '', licenseKey: '' };

export default function AssetFormModal({ isOpen, onClose, asset = null }) {
  const isEditing = Boolean(asset);
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [createAsset, { isLoading: creating }] = useCreateAssetMutation();
  const [updateAsset, { isLoading: updating }] = useUpdateAssetMutation();
  const busy = creating || updating;

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    setForm(
      asset
        ? {
            assetTag: asset.assetTag || '',
            name: asset.name || '',
            type: asset.type || 'laptop',
            serialNumber: asset.serialNumber || '',
            modelNumber: asset.modelNumber || '',
            vendorName: asset.vendorName || '',
            purchaseCostPkr: asset.purchaseCostPaisa ? String(asset.purchaseCostPaisa / 100) : '',
            purchaseDate: isoDay(asset.purchaseDate),
            warrantyExpiresAt: isoDay(asset.warrantyExpiresAt),
            licenseExpiresAt: isoDay(asset.licenseExpiresAt),
            processor: asset.specifications?.processor || '',
            ramGb: asset.specifications?.ramGb ? String(asset.specifications.ramGb) : '',
            storageGb: asset.specifications?.storageGb ? String(asset.specifications.storageGb) : '',
            os: asset.specifications?.os || '',
            licenseKey: asset.specifications?.licenseKey || ''
          }
        : EMPTY
    );
  }, [isOpen, asset]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const cost = Math.round((parseFloat(form.purchaseCostPkr) || 0) * 100);
  const errors = {
    assetTag: !isEditing && form.assetTag.trim().length < 3 ? 'Give it a tag of at least 3 characters, e.g. AST-LPT-001.' : null,
    name: form.name.trim().length < 2 ? 'Name the asset.' : null,
    serialNumber: !isEditing && form.serialNumber.trim().length < 2 ? 'Enter the serial number or licence ID.' : null,
    warrantyExpiresAt: form.purchaseDate && form.warrantyExpiresAt && form.warrantyExpiresAt < form.purchaseDate ? 'Warranty cannot end before the purchase date.' : null,
    purchaseDate: form.purchaseDate > new Date().toISOString().slice(0, 10) ? 'The purchase date cannot be in the future.' : null
  };
  const valid = !Object.values(errors).some(Boolean);

  // What it is worth today on a straight-line write-down (same rule as the server)
  const bookToday = useMemo(() => {
    if (!cost || !form.purchaseDate) return null;
    const start = new Date(form.purchaseDate);
    const end = form.type === 'software_license' && form.licenseExpiresAt ? new Date(form.licenseExpiresAt) : new Date(start.getTime() + (LIFE[form.type] || 3) * 365.25 * 86400000);
    const left = Math.min(1, Math.max(0, (end - Date.now()) / (end - start || 1)));
    return Math.round(cost * left);
  }, [cost, form.purchaseDate, form.type, form.licenseExpiresAt]);

  const submit = async (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!valid) return;
    const payload = {
      name: form.name.trim(),
      type: form.type,
      modelNumber: form.modelNumber.trim() || undefined,
      vendorName: form.vendorName.trim() || undefined,
      purchaseDate: form.purchaseDate || undefined,
      purchaseCostPaisa: form.purchaseCostPkr ? cost : undefined,
      warrantyExpiresAt: form.warrantyExpiresAt || undefined,
      licenseExpiresAt: form.licenseExpiresAt || undefined,
      specifications: {
        processor: form.processor.trim() || undefined,
        ramGb: form.ramGb ? parseInt(form.ramGb, 10) : undefined,
        storageGb: form.storageGb ? parseInt(form.storageGb, 10) : undefined,
        os: form.os.trim() || undefined,
        licenseKey: form.licenseKey.trim() || undefined
      }
    };
    try {
      if (isEditing) {
        await updateAsset({ id: asset._id, ...payload }).unwrap();
        toast.success(`${payload.name} updated`);
      } else {
        await createAsset({ ...payload, assetTag: form.assetTag.trim().toUpperCase(), serialNumber: form.serialNumber.trim() }).unwrap();
        toast.success(`${payload.name} added to the register`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'The asset could not be saved.');
    }
  };

  const isLicense = form.type === 'software_license';
  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      busy={busy}
      icon={PackagePlus}
      width="max-w-3xl"
      title={isEditing ? `Edit ${asset.name}` : 'Register an asset'}
      subtitle={isEditing ? 'Tag and serial number stay as registered.' : 'It goes into the store, ready to hand over.'}
      footer={
        <>
          <button type="button" className={btn.quiet} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="asset-form" className={btn.primary} disabled={busy}>
            {busy ? 'Saving…' : isEditing ? 'Save changes' : 'Add to register'}
          </button>
        </>
      }
    >
      <form id="asset-form" onSubmit={submit} noValidate className="space-y-6">
        <Field label="What is it?">
          <div role="radiogroup" aria-label="Asset type" className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
            {Object.entries(TYPES).map(([key, t]) => {
              const on = form.type === key;
              const Icon = t.icon;
              return (
                <label
                  key={key}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 text-center text-[11px] font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
                    on ? 'border-[#00C471] bg-emerald-50/60 text-emerald-800 dark:bg-[#00C471]/10 dark:text-emerald-300' : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-[#1A3125] dark:text-slate-300'
                  )}
                >
                  <input type="radio" name="asset-type" value={key} checked={on} onChange={set('type')} className="sr-only" />
                  <Icon className="h-5 w-5" />
                  {t.label}
                </label>
              );
            })}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="asset-name" error={touched && errors.name}>
            <input id="asset-name" className={inputCls} value={form.name} maxLength={100} onChange={set('name')} placeholder={isLicense ? 'e.g. Microsoft 365 Business' : 'e.g. ThinkPad T14 Gen 4'} />
          </Field>
          <Field label="Asset tag" htmlFor="asset-tag" error={touched && errors.assetTag} hint={isEditing ? 'Fixed once registered' : 'The label on the device'}>
            <input id="asset-tag" className={cn(inputCls, 'font-mono uppercase')} value={form.assetTag} maxLength={30} disabled={isEditing} onChange={(e) => setForm((f) => ({ ...f, assetTag: e.target.value.toUpperCase() }))} placeholder="AST-LPT-001" />
          </Field>
          <Field label={isLicense ? 'Licence ID' : 'Serial number'} htmlFor="asset-serial" error={touched && errors.serialNumber} hint={isEditing ? 'Fixed once registered' : undefined}>
            <input id="asset-serial" className={cn(inputCls, 'font-mono')} value={form.serialNumber} maxLength={100} disabled={isEditing} onChange={set('serialNumber')} placeholder="PF-29XA01" />
          </Field>
          <Field label="Model" htmlFor="asset-model" optional>
            <input id="asset-model" className={inputCls} value={form.modelNumber} maxLength={100} onChange={set('modelNumber')} placeholder="21HD0006US" />
          </Field>
        </div>

        <section className="space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-[#0A110D]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Purchase and cover</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Supplier" htmlFor="asset-vendor" optional>
              <input id="asset-vendor" className={inputCls} value={form.vendorName} maxLength={100} onChange={set('vendorName')} placeholder="Dell Pakistan" />
            </Field>
            <Field label="Cost" htmlFor="asset-cost" optional>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-slate-400">PKR</span>
                <input id="asset-cost" type="number" min="0" step="100" className={cn(inputCls, 'pl-12 tabular-nums')} value={form.purchaseCostPkr} onChange={set('purchaseCostPkr')} placeholder="250,000" />
              </div>
            </Field>
            <Field label="Bought on" htmlFor="asset-bought" optional error={touched && errors.purchaseDate}>
              <input id="asset-bought" type="date" max={new Date().toISOString().slice(0, 10)} className={inputCls} value={form.purchaseDate} onChange={set('purchaseDate')} />
            </Field>
            <Field label="Warranty ends" htmlFor="asset-warranty" optional error={touched && errors.warrantyExpiresAt}>
              <input id="asset-warranty" type="date" className={inputCls} value={form.warrantyExpiresAt} onChange={set('warrantyExpiresAt')} />
            </Field>
            <Field label="Licence ends" htmlFor="asset-licence" optional>
              <input id="asset-licence" type="date" className={inputCls} value={form.licenseExpiresAt} onChange={set('licenseExpiresAt')} />
            </Field>
            <div className="self-end pb-2 text-xs text-slate-500 dark:text-slate-400">
              {bookToday !== null ? (
                <>
                  Worth <b className="tabular-nums text-slate-900 dark:text-white">{pkr(bookToday)}</b> today, written down over {isLicense && form.licenseExpiresAt ? 'the licence term' : `${LIFE[form.type]} years`}.
                </>
              ) : (
                'Add the cost and purchase date to track its value.'
              )}
            </div>
          </div>
        </section>

        {(HARDWARE.includes(form.type) || isLicense) && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{isLicense ? 'Licence' : 'Specifications'}</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {!isLicense && (
                <>
                  <Field label="Processor" htmlFor="spec-cpu" optional>
                    <input id="spec-cpu" className={inputCls} value={form.processor} maxLength={100} onChange={set('processor')} placeholder="Core i7 13th Gen" />
                  </Field>
                  <Field label="Memory (GB)" htmlFor="spec-ram" optional>
                    <input id="spec-ram" type="number" min="1" className={inputCls} value={form.ramGb} onChange={set('ramGb')} placeholder="16" />
                  </Field>
                  <Field label="Storage (GB)" htmlFor="spec-disk" optional>
                    <input id="spec-disk" type="number" min="1" className={inputCls} value={form.storageGb} onChange={set('storageGb')} placeholder="512" />
                  </Field>
                  <Field label="Operating system" htmlFor="spec-os" optional>
                    <input id="spec-os" className={inputCls} value={form.os} maxLength={100} onChange={set('os')} placeholder="Windows 11 Pro" />
                  </Field>
                </>
              )}
              <Field label="Licence key" htmlFor="spec-key" optional hint="Only HR and IT can see it">
                <input id="spec-key" className={cn(inputCls, 'font-mono')} value={form.licenseKey} maxLength={200} onChange={set('licenseKey')} placeholder="XXXXX-XXXXX-XXXXX" />
              </Field>
            </div>
          </section>
        )}
      </form>
    </Dialog>
  );
}
