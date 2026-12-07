/**
 * @file ChangePasswordModal.jsx
 * @description In-place self-service password change dialog (M1 Slice 1.9, DESIGN.md form tokens).
 * Available to all authenticated roles. Live password criteria and per-field visibility toggles.
 */

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useDispatch } from 'react-redux';
import { toast } from 'sonner';
import { KeyRound, Eye, EyeOff, Loader2, X, CheckCircle2, Circle, ShieldCheck } from 'lucide-react';

import { useChangePasswordMutation } from '../authApi.js';
import { updateUser } from '../authSlice.js';

const changePasswordValidationSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters long'),
    confirmPassword: z.string().min(1, 'Please confirm your new password')
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword']
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password cannot be the same as your current password',
    path: ['newPassword']
  });

function PasswordField({ id, label, placeholder, autoComplete, registration, error, children }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={!!error}
          {...registration}
          className={`w-full rounded-xl border bg-white py-3 ps-3.5 pe-11 text-sm text-slate-900 transition placeholder:text-slate-400 focus:outline-none focus:ring-2 dark:bg-[#13221B] dark:text-white ${
            error
              ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/20 dark:border-rose-800'
              : 'border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/20 dark:border-[#1A3125]'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-slate-200"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{error.message}</p>}
      {children}
    </div>
  );
}

function Criterion({ met, children }) {
  const Icon = met ? CheckCircle2 : Circle;
  return (
    <span className={`inline-flex items-center gap-1.5 ${met ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {children}
    </span>
  );
}

export function ChangePasswordModal({ isOpen, onClose }) {
  const dispatch = useDispatch();
  const [changePassword, { isLoading }] = useChangePasswordMutation();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors }
  } = useForm({
    resolver: zodResolver(changePasswordValidationSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' }
  });

  const watchNewPassword = watch('newPassword', '');

  if (!isOpen) return null;

  const handleClose = () => {
    reset();
    onClose();
  };

  const onSubmit = async (data) => {
    try {
      const res = await changePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword
      }).unwrap();

      dispatch(updateUser({ mustChangePassword: false }));
      toast.success(res?.message || 'Password changed successfully!');
      handleClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update password. Please check your current password.');
    }
  };

  const hasMinLength = watchNewPassword.length >= 8;
  const hasNumberOrSymbol = /[\d!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(watchNewPassword);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      onKeyDown={(e) => e.key === 'Escape' && !isLoading && handleClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#EAECF0] bg-white shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)] dark:border-[#1A3125] dark:bg-[#111D17]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-6">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 id="change-password-title" className="text-base font-semibold text-slate-900 dark:text-white">
                Change password
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Use a password you don't use anywhere else.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#13221B] dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="space-y-5 px-6 py-5">
            <PasswordField
              id="cp-current"
              label="Current password"
              placeholder="Enter your current password"
              autoComplete="current-password"
              registration={register('currentPassword')}
              error={errors.currentPassword}
            />

            <PasswordField
              id="cp-new"
              label="New password"
              placeholder="At least 8 characters"
              autoComplete="new-password"
              registration={register('newPassword')}
              error={errors.newPassword}
            >
              <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                <Criterion met={hasMinLength}>8+ characters</Criterion>
                <Criterion met={hasNumberOrSymbol}>A number or symbol</Criterion>
              </div>
            </PasswordField>

            <PasswordField
              id="cp-confirm"
              label="Confirm new password"
              placeholder="Re-type the new password"
              autoComplete="new-password"
              registration={register('confirmPassword')}
              error={errors.confirmPassword}
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 bg-slate-50 px-6 py-4 dark:bg-[#13221B]">
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1A3125] dark:bg-[#111D17] dark:text-slate-300 dark:hover:bg-[#1A3125]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#00C471] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#049856] disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Updating…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Save password
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
