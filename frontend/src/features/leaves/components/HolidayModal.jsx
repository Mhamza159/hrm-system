/**
 * @file HolidayModal.jsx
 * @description Add / edit a public holiday. Archiving is done from the list (Archive action),
 * not from this form, so there is one clear way to take a holiday off the calendar.
 */

import React, { useState, useEffect } from 'react';
import { X, CalendarPlus, CalendarCog, AlertCircle, Moon, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateHolidayMutation, useUpdateHolidayMutation } from '../leavesApi.js';
import { HOLIDAY_TYPES, weekdayOf } from './HolidayParts.jsx';
import { cn } from '../../../lib/utils.js';

const EMPTY = { name: '', date: '', type: 'gazetted', isLunar: false, description: '' };
const NAME_MAX = 120;
const NOTES_MAX = 500;

const fieldCls =
  'w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-colors';

export function HolidayModal({ isOpen, onClose, holiday }) {
  const isEditMode = Boolean(holiday);
  const [form, setForm] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState('');

  const [createHoliday, { isLoading: isCreating }] = useCreateHolidayMutation();
  const [updateHoliday, { isLoading: isUpdating }] = useUpdateHolidayMutation();
  const isSubmitting = isCreating || isUpdating;

  useEffect(() => {
    setForm(
      holiday
        ? {
            name: holiday.name || '',
            date: holiday.date ? new Date(holiday.date).toISOString().split('T')[0] : '',
            type: holiday.type || 'gazetted',
            isLunar: holiday.isLunar ?? false,
            description: holiday.description || ''
          }
        : EMPTY
    );
    setErrorMessage('');
  }, [holiday, isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && !isSubmitting && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const name = form.name.trim();
    if (name.length < 2) return setErrorMessage('Give the holiday a name (at least 2 characters).');
    if (!form.date) return setErrorMessage('Pick the date the holiday is observed.');

    const body = { ...form, name, description: form.description.trim() };
    try {
      if (isEditMode) {
        await updateHoliday({ id: holiday._id, ...body }).unwrap();
        toast.success(`'${name}' updated`);
      } else {
        await createHoliday(body).unwrap();
        toast.success(`'${name}' added to the calendar`);
      }
      onClose();
    } catch (err) {
      setErrorMessage(err?.data?.message || err?.message || 'Could not save the holiday.');
    }
  };

  const HeaderIcon = isEditMode ? CalendarCog : CalendarPlus;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-modal-title"
      onClick={() => !isSubmitting && onClose()}
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden animate-in zoom-in-95 duration-150 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]"
      >
        <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#00C471] flex items-center justify-center shrink-0">
              <HeaderIcon className="w-5 h-5" />
            </span>
            <div>
              <h2 id="holiday-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {isEditMode ? 'Edit holiday' : 'Add a holiday'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Active holidays are skipped in leave, attendance and payroll.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
            className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {errorMessage && (
              <div role="alert" className="flex items-start gap-2 p-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_11rem] gap-4">
              <label className="block">
                <span className="flex items-baseline justify-between mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Holiday name <span className="text-rose-500">*</span></span>
                  <span className="font-normal text-[11px] text-slate-400 tabular-nums">{form.name.length}/{NAME_MAX}</span>
                </span>
                <input
                  id="holiday-name"
                  type="text"
                  required
                  maxLength={NAME_MAX}
                  value={form.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder="e.g. Independence Day"
                  className={fieldCls}
                />
              </label>
              <label className="block">
                <span className="block mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Date <span className="text-rose-500">*</span>
                </span>
                <input
                  id="holiday-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => set({ date: e.target.value })}
                  className={fieldCls}
                />
                <span className="block mt-1 text-[11px] text-slate-500 dark:text-slate-400 h-4">
                  {form.date ? weekdayOf(`${form.date}T00:00:00Z`) : ''}
                </span>
              </label>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">Type</legend>
              <div role="radiogroup" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {Object.entries(HOLIDAY_TYPES).map(([id, meta]) => {
                  const Icon = meta.icon;
                  const on = form.type === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set({ type: id })}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-start',
                        on ? meta.pick : 'border-slate-200 dark:border-[#1A3125] hover:border-slate-300 dark:hover:border-slate-600'
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <Icon className="w-3.5 h-3.5" />
                        {meta.label}
                      </span>
                      <span className="block mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">{meta.hint}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:border-violet-300 dark:hover:border-violet-700 transition-colors">
              <span className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                  <Moon className="w-4 h-4" />
                </span>
                <span>
                  <span className="block text-xs font-bold text-slate-900 dark:text-white">Lunar date</span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Date depends on moon sighting (Ruet-e-Hilal). Update it once announced.
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={form.isLunar}
                onChange={(e) => set({ isLunar: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 accent-[#00C471] cursor-pointer"
              />
            </label>

            <label className="block">
              <span className="flex items-baseline justify-between mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Notes
                <span className="font-normal text-[11px] text-slate-400 tabular-nums">{form.description.length}/{NOTES_MAX}</span>
              </span>
              <textarea
                id="holiday-notes"
                rows={3}
                maxLength={NOTES_MAX}
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Gazette notification number, which offices observe it, etc."
                className={cn(fieldCls, 'resize-y min-h-[5rem]')}
              />
            </label>
          </div>

          <footer className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#13221B] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Add holiday'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

export default HolidayModal;
