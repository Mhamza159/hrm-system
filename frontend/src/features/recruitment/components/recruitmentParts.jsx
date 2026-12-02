/**
 * @file recruitmentParts.jsx
 * @description Shared pieces for the recruitment screens: pipeline stages, the fit score ring,
 * the engine label that says honestly who scored a CV, money and date formats, and the
 * authenticated file opener for CVs and offer letters.
 */

import React, { useCallback, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Sparkles, ScanSearch, FileWarning, Clock3 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../../lib/utils.js';
import { motionTokens, springs } from '../../../lib/motion.js';

/* ----------------------------------------------------------------- stages */

export const STAGES = [
  { id: 'Applied', label: 'Applied', hint: 'New applications', dot: 'bg-slate-400', ring: 'ring-slate-300 dark:ring-slate-600' },
  { id: 'Shortlisted', label: 'Shortlisted', hint: 'Worth a conversation', dot: 'bg-[#257de0] dark:bg-[#338ced]', ring: 'ring-[#257de0]/40' },
  { id: 'Interview', label: 'Interview', hint: 'Rounds in progress', dot: 'bg-amber-500', ring: 'ring-amber-400/50' },
  { id: 'Technical_Test', label: 'Technical test', hint: 'Assessment sent', dot: 'bg-violet-500', ring: 'ring-violet-400/50' },
  { id: 'Offer', label: 'Offer', hint: 'Offer out or agreed', dot: 'bg-[#00b894] dark:bg-[#00a888]', ring: 'ring-[#00b894]/50' },
  { id: 'Hired', label: 'Hired', hint: 'Now an employee', dot: 'bg-[#00C471]', ring: 'ring-[#00C471]/60' },
  { id: 'Rejected', label: 'Rejected', hint: 'Closed applications', dot: 'bg-rose-500', ring: 'ring-rose-400/50' }
];
export const stageMeta = (id) => STAGES.find((s) => s.id === id) || { id, label: id === 'Hiring_In_Progress' ? 'Hiring…' : id, dot: 'bg-slate-400' };

export function StagePill({ stage, className }) {
  const m = stageMeta(stage);
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-200', className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', m.dot)} aria-hidden="true" />
      {m.label}
    </span>
  );
}

/* ------------------------------------------------------------------ money */

export const rupees = (paisa) => `PKR ${Math.round((Number(paisa) || 0) / 100).toLocaleString('en-PK')}`;
export const salaryRange = (job) => {
  if (!job?.minSalaryPaisa && !job?.maxSalaryPaisa) return null;
  const k = (p) => `${Math.round(p / 100 / 1000).toLocaleString('en-PK')}K`;
  if (job.minSalaryPaisa && job.maxSalaryPaisa) return `PKR ${k(job.minSalaryPaisa)} – ${k(job.maxSalaryPaisa)}`;
  return `PKR ${k(job.minSalaryPaisa || job.maxSalaryPaisa)}`;
};

/* ------------------------------------------------------------------ dates */

const PKT = 'Asia/Karachi';
export const fmtDate = (d) => (d ? new Intl.DateTimeFormat('en-PK', { timeZone: PKT, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d)) : '—');
export const fmtDateTime = (d) => (d ? new Intl.DateTimeFormat('en-PK', { timeZone: PKT, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '—');
export const daysAgo = (d) => {
  if (!d) return '';
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

/* ------------------------------------------------------------------ score */

export const BANDS = {
  strong: { label: 'Strong fit', range: '70–100', stroke: '#00a87a', text: 'text-emerald-700 dark:text-emerald-300', soft: 'bg-emerald-50 dark:bg-[#00C471]/10' },
  partial: { label: 'Partial fit', range: '40–69', stroke: '#d97706', text: 'text-amber-700 dark:text-amber-300', soft: 'bg-amber-50 dark:bg-amber-500/10' },
  weak: { label: 'Weak fit', range: '0–39', stroke: '#e11d48', text: 'text-rose-700 dark:text-rose-300', soft: 'bg-rose-50 dark:bg-rose-500/10' }
};
export const bandOf = (score) => (score == null ? null : score >= 70 ? 'strong' : score >= 40 ? 'partial' : 'weak');

/** Circular fit score. The arc draws in once; no score shows a dashed ring, never a made-up number. */
export function ScoreRing({ score, size = 44, stroke = 4, label = true }) {
  const reduce = useReducedMotion();
  const band = bandOf(score);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, Number(score) || 0)) / 100;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={score == null ? 'Not scored' : `Fit score ${score} out of 100, ${BANDS[band].label}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-100 dark:stroke-[#1A3125]" strokeDasharray={score == null ? '3 4' : undefined} />
        {score != null && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={BANDS[band].stroke}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: reduce ? c * (1 - pct) : c }}
            animate={{ strokeDashoffset: c * (1 - pct) }}
            transition={reduce ? { duration: 0 } : { duration: motionTokens.duration.slow, ease: motionTokens.easing.smooth }}
          />
        )}
      </svg>
      {label && (
        <span className={cn('absolute font-bold tabular-nums', size >= 64 ? 'text-lg' : 'text-[11px]', score == null ? 'text-slate-400' : BANDS[band].text)}>
          {score == null ? '—' : score}
        </span>
      )}
    </span>
  );
}

/* ----------------------------------------------------------------- engine */

const FAILURE_TEXT = {
  not_configured: 'no AI provider is set up',
  rate_limited: 'the AI provider was over its quota',
  timeout: 'the AI provider timed out',
  error: 'the AI provider could not be reached',
  empty_response: 'the AI provider sent an empty answer'
};

/** Who produced a score, in plain words. A keyword estimate is never shown as AI. */
export function engineInfo(candidate) {
  const p = candidate?.parsedProfile || {};
  if (candidate?.cvTextReadable === false || candidate?.parsingStatus === 'failed') {
    return { kind: 'none', label: 'Not scored', detail: 'No text could be read from the CV.', icon: FileWarning };
  }
  if (!candidate?.screenedAt && candidate?.aiScore == null && !p.aiProvider) {
    return { kind: 'pending', label: 'Not screened yet', detail: 'Run the screening to score this CV.', icon: Clock3 };
  }
  if (p.aiProvider === 'Gemini' || p.aiProvider === 'OpenAI' || p.aiProvider === 'Cached') {
    const name = p.aiProvider === 'Cached' ? 'AI' : p.aiProvider;
    return { kind: 'ai', label: `AI · ${name}`, detail: `Read and scored by ${name === 'AI' ? 'the AI model' : name}.`, icon: Sparkles };
  }
  const why = FAILURE_TEXT[p.aiFailure] || (p.aiFailure?.startsWith('http_') ? `the AI provider answered with an error (${p.aiFailure.slice(5)})` : 'the AI provider did not answer');
  return { kind: 'keyword', label: 'Keyword match', detail: `Estimated by matching job requirements against the CV text, because ${why}.`, icon: ScanSearch };
}

export function EngineBadge({ candidate, className }) {
  const e = engineInfo(candidate);
  const Icon = e.icon;
  const tone = {
    ai: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00C471]/30 dark:bg-[#00C471]/10 dark:text-emerald-300',
    keyword: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300',
    none: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300',
    pending: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300'
  }[e.kind];
  return (
    <span title={e.detail} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold', tone, className)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {e.label}
    </span>
  );
}

/* ------------------------------------------------------------ file opener */

/**
 * Opens or downloads a file fetched through an RTK lazy query that returns an object URL.
 * The tab is opened before the request so pop-up blockers allow it.
 */
export function useFileOpener(trigger) {
  const [busy, setBusy] = useState(false);
  const open = useCallback(
    async (arg, { download } = {}) => {
      const tab = download ? null : window.open('', '_blank');
      setBusy(true);
      try {
        const url = await trigger(arg).unwrap();
        if (download) {
          const a = document.createElement('a');
          a.href = url;
          a.download = download;
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else if (tab) {
          tab.location.href = url;
        } else {
          window.open(url, '_blank', 'noopener');
        }
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        tab?.close();
        toast.error(err?.data?.message || 'Could not open the file.');
      } finally {
        setBusy(false);
      }
    },
    [trigger]
  );
  return [open, busy];
}

/* ------------------------------------------------------------------ small */

export function Stat({ label, value, hint, icon: Icon, tone = 'slate' }) {
  const iconTone = {
    slate: 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300',
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300',
    blue: 'bg-blue-50 text-[#257de0] dark:bg-[#338ced]/15 dark:text-[#7cb6f5]',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
  }[tone];
  return (
    <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#1A3125] dark:bg-[#111D17]">
      {Icon && (
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg', iconTone)}>
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
        <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
        {hint && <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>}
      </div>
    </div>
  );
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-6 py-12 text-center dark:border-[#1A3125]">
      {Icon && <Icon className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />}
      <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p>
      {children && <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Segmented tabs with a sliding indicator */
export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-[#1A3125] dark:bg-[#0A110D]">
      {tabs.map((t) => {
        const on = t.value === value;
        const Icon = t.icon;
        return (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cn('relative inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer', on ? 'text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200')}
          >
            {on && <motion.span layoutId={`tab-${label}`} className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-[#1A3125]" transition={springs.snappy} />}
            <span className="relative inline-flex items-center gap-1.5">
              {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
              {t.label}
              {t.count != null && <span className="tabular-nums text-slate-400">{t.count}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Type an item and press Enter or comma; pasted lists split on commas and new lines. */
export function ChipsInput({ id, value = [], onChange, placeholder, max = 30 }) {
  const [draft, setDraft] = useState('');
  const add = (raw) => {
    const items = String(raw).split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    if (!items.length) return;
    const seen = new Set(value.map((v) => v.toLowerCase()));
    onChange([...value, ...items.filter((s) => !seen.has(s.toLowerCase()))].slice(0, max));
    setDraft('');
  };
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 focus-within:border-[#00C471] focus-within:ring-2 focus-within:ring-[#00C471]/30 dark:border-[#1A3125] dark:bg-[#0A110D]">
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-md bg-slate-100 py-0.5 pl-2 pr-1 text-xs font-medium text-slate-700 dark:bg-[#1A3125] dark:text-slate-200">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="grid h-4 w-4 place-items-center rounded text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-white/10 cursor-pointer">
            ×
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => (/[,\n]/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => add(draft)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text');
          if (/[,\n]/.test(text)) {
            e.preventDefault();
            add(text);
          }
        }}
        placeholder={value.length ? '' : placeholder}
        className="h-7 min-w-[8rem] flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
      />
    </div>
  );
}

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Remote', 'Internship'];

/** Whole days until a date (negative once passed), or null */
export const daysUntil = (d) => (d ? Math.ceil((new Date(d).setHours(23, 59, 59, 999) - Date.now()) / 86400000) : null);

/* ------------------------------------------------------------------ email */

export const EMAIL_TYPES = {
  application_received: 'Application received',
  interview_invite: 'Interview invitation',
  interview_cancelled: 'Interview cancelled',
  technical_test: 'Technical test',
  offer: 'Offer letter',
  rejection: 'Rejection',
  hired: 'Welcome'
};

/**
 * One toast for an action that emails the candidate, saying whether the email actually went.
 * @param {string} done what happened, e.g. "Round 1 booked."
 * @param {{status: string, error?: string}|null} email the server's emailStatus
 */
export function emailToast(done, email, name = 'The candidate') {
  if (!email) return toast.success(done);
  if (email.status === 'sent') return toast.success(`${done} ${name} has been emailed.`);
  if (email.status === 'not_configured') return toast.warning(`${done} No email provider is set up on the server, so ${name} was not emailed.`);
  return toast.warning(`${done} The email to ${name} failed${email.error ? `: ${email.error}` : ''}. Contact them directly.`);
}

const EMAIL_STATUS = {
  sent: { label: 'Sent', cls: 'bg-emerald-50 text-emerald-700 dark:bg-[#00C471]/10 dark:text-emerald-300' },
  failed: { label: 'Failed', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' },
  not_configured: { label: 'Not sent: no email provider', cls: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200' }
};

/** Every email sent to the candidate, newest first, with its delivery result */
export function EmailLog({ entries = [] }) {
  if (!entries.length) return <p className="text-xs text-slate-400">No emails sent yet.</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-[#1A3125] dark:border-[#1A3125]">
      {[...entries].reverse().map((e, i) => {
        const s = EMAIL_STATUS[e.status] || EMAIL_STATUS.failed;
        return (
          <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100">{EMAIL_TYPES[e.type] || e.type}</span>
            <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', s.cls)}>{s.label}</span>
            <span className="ml-auto tabular-nums text-slate-400">{fmtDateTime(e.at)}</span>
            {e.status === 'failed' && e.error && <span className="w-full text-[11px] text-rose-600 dark:text-rose-300">{e.error}</span>}
          </li>
        );
      })}
    </ul>
  );
}
