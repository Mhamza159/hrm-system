/**
 * @file HolidayModal.jsx
 * @description Dialog for adding or updating public and gazetted holidays.
 * 
 * SPECIFICATION & THEME:
 * - Module: M6 Leave & Holidays (BUILD-GUIDE Section 11 · Row 6.11 / Spec 34)
 * - Theme: ELVARA Forest & Emerald Design System (100% Light & Dark Mode Compatible)
 */

import React, { useState, useEffect } from 'react';
import { X, Calendar, AlertCircle, Moon, Sparkles, Flag, Loader2 } from 'lucide-react';
import {
  useCreateHolidayMutation,
  useUpdateHolidayMutation
} from '../leavesApi.js';
import { cn } from '../../../lib/utils.js';

export function HolidayModal({ isOpen, onClose, holiday }) {
  const isEditMode = Boolean(holiday);

  const [formData, setFormData] = useState({
    name: '',
    date: '',
    type: 'gazetted',
    isLunar: false,
    description: '',
    isActive: true
  });

  const [errorMessage, setErrorMessage] = useState('');

  const [createHoliday, { isLoading: isCreating }] = useCreateHolidayMutation();
  const [updateHoliday, { isLoading: isUpdating }] = useUpdateHolidayMutation();
  const isSubmitting = isCreating || isUpdating;

  useEffect(() => {
    if (holiday) {
      const formattedDate = holiday.date ? new Date(holiday.date).toISOString().split('T')[0] : '';
      setFormData({
        name: holiday.name || '',
        date: formattedDate,
        type: holiday.type || 'gazetted',
        isLunar: holiday.isLunar ?? false,
        description: holiday.description || '',
        isActive: holiday.isActive ?? true
      });
    } else {
      setFormData({
        name: '',
        date: '',
        type: 'gazetted',
        isLunar: false,
        description: '',
        isActive: true
      });
    }
    setErrorMessage('');
  }, [holiday, isOpen]);

  // Lock background scroll and listen for Escape key
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else {
      document.body.style.overflow = '';
    }
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!formData.name.trim()) {
      setErrorMessage('Holiday name is required.');
      return;
    }
    if (!formData.date) {
      setErrorMessage('Observed date is required.');
      return;
    }

    try {
      if (isEditMode) {
        await updateHoliday({
          id: holiday._id,
          ...formData,
          name: formData.name.trim()
        }).unwrap();
      } else {
        await createHoliday({
          ...formData,
          name: formData.name.trim()
        }).unwrap();
      }
      onClose();
    } catch (err) {
      setErrorMessage(err?.data?.message || err?.message || 'Failed to save holiday');
    }
  };

  const categories = [
    {
      id: 'gazetted',
      label: 'Gazetted',
      desc: 'Official statutory public non-working day',
      icon: Flag,
      activeCls: 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-100'
    },
    {
      id: 'optional',
      label: 'Optional / Cultural',
      desc: 'Cultural observance / regional festival',
      icon: Sparkles,
      activeCls: 'border-amber-500 bg-amber-50/50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-100'
    },
    {
      id: 'restricted',
      label: 'Restricted',
      desc: 'Department-specific or restricted schedule',
      icon: Calendar,
      activeCls: 'border-purple-500 bg-purple-50/50 dark:bg-purple-950/30 text-purple-900 dark:text-purple-100'
    }
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="holiday-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div className="relative w-full max-w-lg max-h-[calc(100vh-2rem)] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 text-slate-900 dark:text-slate-100">
        {/* Pinned Header */}
        <div className="flex items-center justify-between px-6 py-4.5 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 id="holiday-modal-title" className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {isEditMode ? 'Edit Public Holiday' : 'Add Public Holiday'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Statutory holidays are automatically excluded from employee leave deductions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Container */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {errorMessage && (
              <div className="flex items-center gap-2 p-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Holiday Name */}
            <div>
              <label htmlFor="holiday-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Holiday Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="holiday-name"
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Pakistan Day / Eid-ul-Fitr / Independence Day"
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              />
            </div>

            {/* Observed Date */}
            <div>
              <label htmlFor="holiday-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Observed Date <span className="text-rose-500">*</span>
              </label>
              <input
                id="holiday-date"
                type="date"
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
              />
            </div>

            {/* Statutory Category Selection Cards */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Statutory Category
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {categories.map((cat) => {
                  const Icon = cat.icon;
                  const isSelected = formData.type === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, type: cat.id })}
                      className={cn(
                        'p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 cursor-pointer',
                        isSelected
                          ? cat.activeCls
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                      )}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{cat.label}</span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">
                        {cat.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lunar Calendar Switch Card */}
            <div>
              <label className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer hover:border-emerald-500/50 transition-colors">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                    <Moon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      Lunar Calendar Holiday
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Subject to visual moon sighting by Ruet-e-Hilal Committee
                    </span>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formData.isLunar}
                  onChange={(e) => setFormData({ ...formData, isLunar: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>
            </div>

            {/* Description / Notes */}
            <div>
              <label htmlFor="holiday-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Description & Official Notification Notes
              </label>
              <textarea
                id="holiday-notes"
                rows={2}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="e.g. Official gazette notification reference, regional observances, etc."
                className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none transition-all"
              />
            </div>

            {/* Active Policy Status */}
            <div>
              <label className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 cursor-pointer hover:border-emerald-500/50 transition-colors">
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">
                    Active Calendar Holiday
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Automatically recognized in rosters and excluded from leave balance calculations
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Pinned Action Buttons Footer */}
          <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/50 dark:bg-slate-900/80 flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{isEditMode ? 'Update Holiday' : 'Create Holiday'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default HolidayModal;
