/**
 * @file AssistantInsightsPage.jsx
 * @description How the HR assistant is used: questions per day, who answered them (AI, built-in
 * engine, HR), the topics people ask about, feedback and the HR queue. Admins with chatbot.manage
 * can switch the assistant on/off and set the daily question limit here.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bot, Cpu, Inbox, MessageCircle, MessagesSquare, Save, Settings2, Sparkles, ThumbsUp, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useGetAssistantInsightsQuery, useGetChatbotSettingsQuery, useUpdateChatbotSettingsMutation } from '../chatbotApi.js';
import { btn, cardCls, inputCls } from '../../../components/common/kit.jsx';
import {
  ChartCard,
  ChartEmpty,
  Donut,
  Explainer,
  KpiGrid,
  KpiTile,
  Meter,
  Section,
  StatusPill,
  fmtDay,
  fmtPct,
  foldOther,
  useChartTheme
} from '../../projects/components/reportKit.jsx';
import { tabBarCls, tabCls, tintBtn } from '../../projects/components/projectParts.jsx';
import { ChartTooltip } from '../../projects/components/timesheetParts.jsx';
import { ErrorState } from '../../../components/common/ErrorState.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { RefreshButton } from '../../../components/common/RefreshButton.jsx';
import { usePermission } from '../../../hooks/usePermission.js';

const PERIODS = [7, 14, 30];
const TOOL_LABELS = {
  searchPolicies: 'Policy questions',
  getMyLeaveBalance: 'Leave balance',
  getMyLeaves: 'Leave requests',
  getUpcomingHolidays: 'Holidays',
  getMyAttendance: 'Attendance',
  getMyLastPayslip: 'Payslip',
  getNextPayDate: 'Pay date',
  getMyProfile: 'Profile',
  getMyAssets: 'Assets',
  getMyTasks: 'Tasks',
  getTeamOnLeaveToday: 'Team on leave',
  getMyPendingApprovals: 'Approvals',
  draftLeaveRequest: 'Leave drafts'
};
const providerLabel = (name) =>
  ({ Gemini: 'AI (Gemini)', OpenAI: 'AI (OpenAI)', offline: 'Built-in engine', hr: 'HR', system: 'Confirmations' })[name] || 'Other';
const shortDay = (d) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

function SettingsCard() {
  const { data, isLoading } = useGetChatbotSettingsQuery();
  const [save, { isLoading: saving }] = useUpdateChatbotSettingsMutation();
  const [enabled, setEnabled] = useState(true);
  const [limit, setLimit] = useState('');
  const s = data?.data;
  useEffect(() => {
    if (!s) return;
    setEnabled(Boolean(s.enabled));
    setLimit(String(s.dailyLimitPerUser ?? ''));
  }, [s]);

  const n = Number(limit);
  const limitOk = Number.isInteger(n) && n >= 1 && n <= 1000;
  const dirty = s && (enabled !== Boolean(s.enabled) || n !== s.dailyLimitPerUser);

  const submit = async (e) => {
    e.preventDefault();
    if (!limitOk) return;
    try {
      await save({ enabled, dailyLimitPerUser: n }).unwrap();
      toast.success(enabled ? 'Settings saved.' : 'Settings saved. The assistant is now off for everyone.');
    } catch (err) {
      toast.error(err?.data?.message || 'Could not save the settings.');
    }
  };

  return (
    <form onSubmit={submit} className={`${cardCls} space-y-4 p-5`}>
      <div className="flex items-center gap-2">
        <Settings2 className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Settings</h2>
      </div>
      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-[#0A110D]" />
      ) : (
        <>
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span>
              <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">Assistant is on</span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">When off, employees see a notice instead of the chat.</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Assistant is on"
              onClick={() => setEnabled((v) => !v)}
              className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/50 ${
                enabled ? 'bg-[#00C471]' : 'bg-slate-300 dark:bg-[#1A3125]'
              }`}
            >
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </label>
          <div className="space-y-1.5">
            <label htmlFor="cb-limit" className="block text-sm font-medium text-slate-800 dark:text-slate-100">Questions per person per day</label>
            <input id="cb-limit" type="number" min={1} max={1000} step={1} inputMode="numeric" className={`${inputCls} w-32`} value={limit} onChange={(e) => setLimit(e.target.value)} />
            <p className={`text-xs ${limitOk ? 'text-slate-500 dark:text-slate-400' : 'text-rose-600 dark:text-rose-400'}`} role={limitOk ? undefined : 'alert'}>
              {limitOk ? 'Resets at midnight.' : 'Enter a whole number from 1 to 1000.'}
            </p>
          </div>
          <div className="flex justify-end">
            <button type="submit" className={btn.primary} disabled={!dirty || !limitOk || saving}>
              <Save className="h-4 w-4" aria-hidden="true" /> {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

export const AssistantInsightsPage = () => {
  const { can } = usePermission();
  const t = useChartTheme();
  const [days, setDays] = useState(7);
  const { data: res, isLoading, isFetching, error, refetch } = useGetAssistantInsightsQuery({ days });
  const d = res?.data;

  const series = useMemo(() => (d?.series || []).map((r) => ({ ...r, label: shortDay(r.date), fullLabel: fmtDay(r.date) })), [d]);
  const providers = useMemo(() => {
    // Several raw names can share a label (e.g. null and unknown both become "Other"), so merge first
    const merged = {};
    for (const p of d?.providers || []) merged[providerLabel(p.name)] = (merged[providerLabel(p.name)] || 0) + (p.count || 0);
    return foldOther(Object.entries(merged).map(([name, value]) => ({ name, value })), 'value', 6);
  }, [d]);
  const tools = useMemo(
    () => [...(d?.tools || [])].sort((a, b) => b.count - a.count).slice(0, 8).map((r) => ({ name: TOOL_LABELS[r.name] || r.name, count: r.count })),
    [d]
  );

  if (isLoading && !d) return <ScreenSkeleton variant="cards" title="Loading assistant insights" />;
  if (!d) return <ErrorState error={error} onRetry={refetch} isRetrying={isFetching} />;

  const tot = d.totals || {};
  const rated = (tot.helpful || 0) + (tot.notHelpful || 0);
  const helpfulRate = rated ? ((tot.helpful || 0) / rated) * 100 : null;
  const esc = d.escalations || {};
  const escTotal = (esc.Pending || 0) + (esc.Answered || 0) + (esc.Dismissed || 0);
  const hasSeries = series.some((r) => r.questions > 0);
  const axis = { axisLine: false, tickLine: false, tick: t.tick };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">Assistant insights</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-500 dark:text-slate-400">What employees ask the HR assistant, who answers, and whether it helps.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={tabBarCls} role="tablist" aria-label="Period">
            {PERIODS.map((p) => (
              <button key={p} type="button" role="tab" aria-selected={days === p} className={tabCls(days === p)} onClick={() => setDays(p)}>
                {p} days
              </button>
            ))}
          </div>
          <RefreshButton onRefresh={refetch} isFetching={isFetching} />
        </div>
      </header>

      <KpiGrid cols="grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <KpiTile icon={MessageCircle} label="Questions" value={tot.questions || 0} hint={`Asked in the last ${days} days.`} />
        <KpiTile icon={Users} tone="blue" label="Active users" value={tot.activeUsers || 0} hint="People who asked at least once." />
        <KpiTile icon={MessagesSquare} tone="violet" label="Conversations" value={tot.conversations || 0} hint="Chat threads with activity." />
        <KpiTile icon={Sparkles} tone="emerald" label="Answered by AI" value={tot.aiShare == null ? '—' : tot.aiShare} format={fmtPct} hint="Replies written by the AI model, not the built-in engine." />
        <KpiTile
          icon={ThumbsUp}
          tone="amber"
          label="Helpful rate"
          value={helpfulRate == null ? '—' : helpfulRate}
          format={fmtPct}
          hint={rated ? `${tot.helpful || 0} helpful of ${rated} rated replies.` : 'No replies rated yet.'}
        />
        <KpiTile
          icon={Inbox}
          tone={esc.Pending ? 'rose' : 'slate'}
          label="Waiting for HR"
          value={esc.Pending || 0}
          status={esc.Pending ? 'warning' : 'good'}
          statusText={esc.Pending ? 'Needs an answer' : 'All caught up'}
          hint="Questions employees sent to HR."
        />
      </KpiGrid>

      <Section title="Usage" subtitle="Volume over time and who wrote the replies.">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ChartCard title="Questions per day" subtitle={`Last ${days} days.`}>
            {!hasSeries ? (
              <ChartEmpty>No questions in this period.</ChartEmpty>
            ) : (
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={series} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="3 3" />
                    <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={12} />
                    <YAxis allowDecimals={false} {...axis} />
                    <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                    <Bar dataKey="questions" name="Questions" fill={t.series[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
          <ChartCard title="Who answered" subtitle="Every reply in the period, by source.">
            {providers.length ? (
              <div className="px-2 py-2">
                <Donut data={providers} centerLabel="replies" />
              </div>
            ) : (
              <ChartEmpty>No replies in this period.</ChartEmpty>
            )}
          </ChartCard>
        </div>
      </Section>

      <Section title="Topics and follow-up" subtitle="What people ask about, and the questions passed to HR.">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ChartCard title="Top topics" subtitle="Which of the assistant's lookups were used most.">
            {!tools.length ? (
              <ChartEmpty>No lookups in this period.</ChartEmpty>
            ) : (
              <div style={{ height: Math.max(160, tools.length * 36) }}>
                <ResponsiveContainer>
                  <BarChart data={tools} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke={t.grid} strokeDasharray="3 3" />
                    <XAxis type="number" allowDecimals={false} {...axis} />
                    <YAxis type="category" dataKey="name" width={110} {...axis} />
                    <Tooltip cursor={{ fill: t.cursor }} content={<ChartTooltip />} />
                    <Bar dataKey="count" name="Uses" fill={t.series[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
          <ChartCard title="Questions sent to HR" subtitle={escTotal ? `${escTotal} in this period.` : 'None in this period.'} bodyClass="px-5 pb-5">
            {escTotal ? (
              <ul className="space-y-4">
                {[
                  ['Pending', 'warning'],
                  ['Answered', 'good'],
                  ['Dismissed', 'neutral']
                ].map(([k, st]) => (
                  <li key={k} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <StatusPill status={st}>{k}</StatusPill>
                      <span className="tabular-nums text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-900 dark:text-white">{esc[k] || 0}</span> · {fmtPct(((esc[k] || 0) / escTotal) * 100)}
                      </span>
                    </div>
                    <Meter value={esc[k] || 0} max={escTotal} status={st} label={`${k} questions`} />
                  </li>
                ))}
              </ul>
            ) : (
              <ChartEmpty>Nobody needed HR this period.</ChartEmpty>
            )}
            <Link to="/chatbot/unanswered" className={`${tintBtn.amber} mt-4 w-full`}>
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" /> Open employee questions
            </Link>
          </ChartCard>
        </div>
      </Section>

      <div className={`grid gap-4 ${can('chatbot.manage') ? 'lg:grid-cols-2' : ''}`}>
        <section className={`${cardCls} space-y-3 p-5`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {d.ai?.live ? <Bot className="h-4 w-4 text-emerald-600 dark:text-emerald-300" aria-hidden="true" /> : <Cpu className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />}
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">AI status</h2>
            </div>
            <StatusPill status={d.ai?.live ? 'good' : 'neutral'}>{d.ai?.live ? 'AI on' : 'Built-in mode'}</StatusPill>
          </div>
          {d.ai?.live ? (
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Replies are written by <span className="font-semibold">{d.ai.provider || 'the AI model'}</span>. If it is unreachable, the built-in engine answers instead.
            </p>
          ) : (
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Built-in mode — add <code className="rounded bg-slate-100 px-1 py-0.5 text-xs dark:bg-[#0A110D]">GEMINI_API_KEY</code> or{' '}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-xs dark:bg-[#0A110D]">OPENAI_API_KEY</code> to backend .env to switch on AI.
            </p>
          )}
        </section>
        {can('chatbot.manage') && <SettingsCard />}
      </div>

      <Explainer title="How the assistant works">
        <p>
          Each question goes to an AI model that can call a fixed set of lookups: leave balance, attendance, payslips, holidays, assets, tasks and policies. Every
          lookup runs with the asking person's own permissions, so people only ever see their own data, and managers see their team only where their role allows.
        </p>
        <p>When no AI key is set, or the AI is unreachable, a built-in engine answers the common questions from the same lookups.</p>
        <p>The assistant never applies for leave by itself. It drafts the request and the employee must press Confirm on the card.</p>
        <p>When it cannot answer, the employee can send the question to HR. It appears under Employee questions, and HR's answer is posted back into their chat.</p>
      </Explainer>
    </div>
  );
};

export default AssistantInsightsPage;
