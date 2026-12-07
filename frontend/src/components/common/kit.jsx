/**
 * @file kit.jsx
 * @description Shared building blocks for the finance screens (loans, expenses): buttons and inputs,
 * the animated dialog, choice cards, staggered lists, count-up numbers, progress bars and avatars.
 * Motion follows motion-foundations: tokens from lib/motion.js, transform and opacity only,
 * reduced motion respected.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils.js';
import { motionTokens, springs, staggerList, staggerItem } from '../../lib/motion.js';

export const compact = (paisa) => {
  const v = (Number(paisa) || 0) / 100;
  if (Math.abs(v) >= 10_000_000) return `${(v / 10_000_000).toFixed(2)} Cr`;
  if (Math.abs(v) >= 100_000) return `${(v / 100_000).toFixed(1)} Lac`;
  if (Math.abs(v) >= 1_000) return `${Math.round(v / 1000)}K`;
  return String(Math.round(v));
};
export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

export function Avatar({ name, src, size = 'md' }) {
  const box = { sm: 'h-8 w-8 text-[11px]', md: 'h-10 w-10 text-xs', lg: 'h-12 w-12 text-sm' }[size];
  return src ? (
    <img src={src} alt="" className={cn('shrink-0 rounded-full object-cover', box)} />
  ) : (
    <span className={cn('grid shrink-0 place-items-center rounded-full bg-emerald-50 font-semibold text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300', box)} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/* --------------------------------------------------------------- controls */

export const btn = {
  primary:
    'h-9 px-4 shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-lg bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111D17]',
  quiet:
    'h-9 px-3 shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#13221B] transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40',
  danger:
    'h-9 px-4 shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/50',
  ghost:
    'h-8 px-2.5 shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#13221B] transition-colors cursor-pointer'
};

export const inputCls =
  'h-10 w-full rounded-lg border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#0A110D] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 focus:border-[#00C471] transition-colors';
export const textareaCls =
  'w-full rounded-lg border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#0A110D] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 focus:border-[#00C471] resize-none';
export const cardCls = 'rounded-xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17]';

export function Field({ label, hint, error, htmlFor, children, optional }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
        {label}
        {optional && <span className="font-normal text-slate-400"> (optional)</span>}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      )}
    </div>
  );
}

/** Pick one of a few options; each option can carry a short description. */
export function Choice({ name, value, onChange, options, columns = 2 }) {
  return (
    <div role="radiogroup" className={cn('grid gap-2', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {options.map((o) => {
        const on = value === o.value;
        const Icon = o.icon;
        return (
          <label
            key={o.value}
            className={cn(
              'relative flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#00C471]/40',
              on ? 'border-[#00C471] bg-emerald-50/60 dark:bg-[#00C471]/10' : 'border-slate-200 hover:border-slate-300 dark:border-[#1A3125] dark:hover:border-[#24402F]',
              o.disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <input type="radio" name={name} value={o.value} checked={on} disabled={o.disabled} onChange={() => onChange(o.value)} className="sr-only" />
            {Icon && (
              <span className={cn('mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-md', on ? 'bg-[#00C471] text-white' : 'bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400')}>
                <Icon className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-slate-900 dark:text-white">{o.label}</span>
              {o.description && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{o.description}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- dialog */

/** Dialogs currently open, oldest first */
const openDialogs = [];

/** Modal shell: animates in and out (AnimatePresence), closes on Escape or backdrop, returns focus. */
export function Dialog(props) {
  return <AnimatePresence>{props.open && <DialogPanel {...props} />}</AnimatePresence>;
}

/**
 * `height`: a fixed panel height (e.g. 'h-[85vh]') for tabbed dialogs, so switching tabs never
 * resizes the panel; the body scrolls instead.
 */
function DialogPanel({ onClose, title, subtitle, icon: Icon, width = 'max-w-lg', height, footer, children, busy }) {
  const panel = useRef(null);
  const reduce = useReducedMotion();
  // Latest handlers in a ref: parents pass a new onClose every render, and re-running the effect
  // on each keystroke would pull focus out of the field being typed in.
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    const me = Symbol('dialog');
    openDialogs.push(me);
    // Escape closes only the top dialog when one opens another (a confirm over a detail view)
    const onKey = (e) => e.key === 'Escape' && openDialogs[openDialogs.length - 1] === me && !latest.current.busy && latest.current.onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement;
    panel.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      openDialogs.splice(openDialogs.indexOf(me), 1);
      prev?.focus?.();
    };
  }, []);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: motionTokens.duration.fast }}
      className="fixed inset-0 z-[100] overflow-y-auto"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="flex min-h-full items-center justify-center p-4" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
        <motion.div
          ref={panel}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{ opacity: 0, y: reduce ? 0 : motionTokens.distance.md, scale: reduce ? 1 : motionTokens.scale.subtle }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: reduce ? 0 : motionTokens.distance.sm, scale: reduce ? 1 : motionTokens.scale.subtle }}
          transition={reduce ? { duration: motionTokens.duration.fast } : springs.snappy}
          className={cn('flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)] outline-none dark:border-[#1A3125] dark:bg-[#111D17]', width, height)}
        >
          <header className="flex shrink-0 items-start gap-3 border-b border-slate-100 px-5 py-4 dark:border-[#1A3125]">
            {Icon && (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
                <Icon className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
              {subtitle && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</div>}
            </div>
            <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-me-1 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A3125] dark:hover:text-slate-200 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 dark:border-[#1A3125] dark:bg-[#0E1A14]">{footer}</footer>}
        </motion.div>
      </div>
    </motion.div>
  );
}

/** A list whose rows fill in one after another on first render. */
export function StaggerList({ as = 'ul', className, children, ...rest }) {
  const Tag = motion[as];
  return (
    <Tag variants={staggerList} initial="hidden" animate="show" className={className} {...rest}>
      {children}
    </Tag>
  );
}
export function StaggerItem({ as = 'li', className, children, ...rest }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  return (
    <Tag variants={staggerItem(reduce)} className={className} {...rest}>
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------ data marks */

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Counts a headline number up to its value once, then follows changes directly. */
export function useCountUp(value, ms = 700) {
  const [shown, setShown] = useState(reduceMotion() ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduceMotion()) {
      setShown(value);
      return undefined;
    }
    const start = performance.now();
    const base = from.current;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(base + (value - base) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export function CountUp({ value, format = (v) => v }) {
  const v = useCountUp(Number(value) || 0);
  return <span className="tabular-nums">{format(v)}</span>;
}

/** Thin progress bar that grows in from the left (scaleX, never width) and follows later changes. */
export function Progress({ value, tone = 'emerald', label, className }) {
  const pct = Math.max(0, Math.min(100, value || 0));
  const reduce = useReducedMotion();
  const fill = { emerald: 'bg-[#00C471]', blue: 'bg-[#257de0] dark:bg-[#338ced]', orange: 'bg-[#f47230] dark:bg-[#e76624]', amber: 'bg-amber-500' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A3125]', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.div
        className={cn('h-full w-full origin-left rounded-full', fill)}
        initial={{ scaleX: reduce ? pct / 100 : 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={reduce ? { duration: 0 } : { duration: motionTokens.duration.slow, ease: motionTokens.easing.smooth }}
      />
    </div>
  );
}
