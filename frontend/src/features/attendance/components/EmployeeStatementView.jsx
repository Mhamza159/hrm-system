/**
 * @file EmployeeStatementView.jsx
 * @description My Attendance → Employee Wise: monthly attendance statement for one employee.
 * Everything comes from GET /attendance/statement (stored punches, approved leaves, holidays, shift).
 * Who can be picked is decided server-side from the attendance.view scope.
 */

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import {
  ChevronLeft,
  ChevronRight,
  Printer,
  CalendarCheck,
  CalendarOff,
  UserX,
  Timer,
  LogIn,
  LogOut,
  Clock,
  X,
  Eye,
  Mail,
  Briefcase,
  Building2,
  AlertCircle
} from 'lucide-react';
import { useGetEmployeeStatementQuery, useGetStatementEmployeesQuery } from '../attendanceApi.js';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { Select } from '../../../components/common/Select.jsx';

const TZ = 'Asia/Karachi';
const currentMonth = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ }).slice(0, 7);
const shiftMonth = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (ym) => new Date(`${ym}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '—');
const fmtMin = (m) => {
  if (!m) return '0m';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h ${r}m` : `${r}m`;
};
const cap = (s = '') => s.charAt(0).toUpperCase() + s.slice(1);

// One colour per day state, from the project palette
const STATUS = {
  present: { label: 'Present', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800', bar: '#00C471' },
  late: { label: 'Late', chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800', bar: '#F59E0B' },
  half_day: { label: 'Half Day', chip: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800', bar: '#8B5CF6' },
  absent: { label: 'Absent', chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800', bar: '#EF4444' },
  on_leave: { label: 'On Leave', chip: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800', bar: '#0EA5E9' },
  holiday: { label: 'Holiday', chip: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800', bar: '#14B8A6' },
  weekly_off: { label: 'Weekly Off', chip: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700', bar: '#94A3B8' },
  upcoming: { label: 'Upcoming', chip: 'bg-white text-slate-400 border-slate-200 dark:bg-slate-900 dark:text-slate-500 dark:border-slate-700', bar: '#CBD5E1' },
  not_joined: { label: 'Before joining', chip: 'bg-white text-slate-400 border-slate-200 dark:bg-slate-900 dark:text-slate-500 dark:border-slate-700', bar: '#CBD5E1' }
};
const Chip = ({ className, children }) => (
  <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${className}`}>{children}</span>
);

const StatCard = ({ icon: Icon, title, value, unit, tone, footer }) => (
  <div className={`rounded-2xl border p-5 bg-white dark:bg-slate-900 ${tone.border}`}>
    <div className="flex items-start justify-between">
      <span className={`text-xs font-semibold ${tone.text}`}>{title}</span>
      <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tone.iconBg}`}>
        <Icon className={`w-4 h-4 ${tone.text}`} />
      </span>
    </div>
    <p className="mt-3 flex items-baseline gap-1.5">
      <span className={`text-3xl font-bold tabular-nums ${tone.text}`}>{value}</span>
      {unit && <span className="text-sm text-slate-500 dark:text-slate-400">{unit}</span>}
    </p>
    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">{footer}</div>
  </div>
);

const TONES = {
  emerald: { border: 'border-emerald-200/80 dark:border-emerald-900/50', text: 'text-emerald-700 dark:text-emerald-400', iconBg: 'bg-emerald-50 dark:bg-emerald-950/40' },
  slate: { border: 'border-slate-200 dark:border-slate-800', text: 'text-slate-700 dark:text-slate-200', iconBg: 'bg-slate-100 dark:bg-slate-800' },
  rose: { border: 'border-rose-200/80 dark:border-rose-900/50', text: 'text-rose-600 dark:text-rose-400', iconBg: 'bg-rose-50 dark:bg-rose-950/40' },
  sky: { border: 'border-sky-200/80 dark:border-sky-900/50', text: 'text-sky-700 dark:text-sky-400', iconBg: 'bg-sky-50 dark:bg-sky-950/40' }
};

const SessionsModal = ({ day, employeeName, onClose }) => {
  useModalDismiss(Boolean(day), onClose);
  if (!day) return null;
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} className="fixed inset-0 z-[100] flex items-center justify-center p-4 print:hidden">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Work Sessions</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {employeeName} · {new Date(`${day.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
          <Eye className="w-3.5 h-3.5 text-slate-400" /> View only. Corrections go through Request Missed Punch.
        </p>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Check in</th>
                <th className="px-4 py-2.5 text-left font-semibold">Check out</th>
                <th className="px-4 py-2.5 text-right font-semibold">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {day.sessions.length === 0 ? (
                <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">No punches recorded for this day.</td></tr>
              ) : (
                day.sessions.map((s, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2.5 font-mono">{fmtTime(s.checkIn)}</td>
                    <td className="px-4 py-2.5 font-mono">{s.checkOut ? fmtTime(s.checkOut) : <span className="text-amber-600">Still clocked in</span>}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{fmtMin(s.workMinutes)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {day.breaks.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Breaks ({fmtMin(day.breakMinutes)})</p>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {day.breaks.map((b, i) => (
                <li key={i} className="flex justify-between rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-1.5 font-mono">
                  <span>{fmtTime(b.start)} – {b.end ? fmtTime(b.end) : 'ongoing'}</span>
                  <span>{fmtMin(b.minutes)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export function EmployeeStatementView() {
  const [month, setMonth] = useState(currentMonth());
  const [employeeId, setEmployeeId] = useState('');
  const [openDay, setOpenDay] = useState(null);

  const { data: pickerRes } = useGetStatementEmployeesQuery();
  const picker = pickerRes?.data;
  const canPick = picker && picker.scope !== 'own' && picker.employees.length > 1;

  const { currentData, isFetching, isError, error } = useGetEmployeeStatementQuery({ employeeId: employeeId || undefined, month });
  const st = currentData?.data;
  const isLoading = isFetching && !st;
  const atCurrentMonth = month >= currentMonth();

  const chartData = useMemo(
    () =>
      (st?.days || []).map((d) => ({
        day: Number(d.date.slice(8)),
        hours: Math.round((d.workMinutes / 60) * 10) / 10,
        status: d.status,
        label: STATUS[d.status]?.label || d.status
      })),
    [st]
  );
  const mix = useMemo(() => {
    if (!st) return [];
    const s = st.summary;
    return [
      { key: 'present', value: s.onTimeDays },
      { key: 'late', value: s.lateDays },
      { key: 'half_day', value: s.halfDays },
      { key: 'on_leave', value: s.leaveDays },
      { key: 'absent', value: s.absentDays },
      { key: 'holiday', value: s.holidays },
      { key: 'weekly_off', value: s.weeklyOffDays - s.restDaysWorked }
    ].filter((x) => x.value > 0);
  }, [st]);

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 print:hidden">
        {canPick && (
          <Select
            value={employeeId || String(picker.selfId || '')}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="h-10 w-full lg:w-80 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
            aria-label="Employee"
          >
            {picker.employees.map((e) => (
              <option key={e._id} value={e._id}>
                {e.name} ({e.employeeCode}){String(e._id) === String(picker.selfId) ? ' — You' : ''}
              </option>
            ))}
          </Select>
        )}
        <div className="flex items-center gap-2 lg:ml-auto">
          <div className="flex items-center h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="h-full px-2.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-800 dark:text-slate-100 min-w-[110px] text-center">{monthLabel(month)}</span>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={atCurrentMonth} aria-label="Next month" className="h-full px-2.5 text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button type="button" onClick={() => window.print()} disabled={!st} className="h-10 px-4 inline-flex items-center gap-2 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold shadow-sm disabled:opacity-50 cursor-pointer">
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-400">Loading attendance statement…</div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 p-6 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0" /> {error?.data?.message || 'Could not load the attendance statement.'}
        </div>
      ) : st ? (
        <div className="rounded-2xl border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-6">
          {/* Statement header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="inline-flex px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Monthly Attendance Statement
              </span>
              <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{monthLabel(st.month)}</p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:text-right">
              Generated {new Date(st.generatedAt).toLocaleString('en-GB', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>

          {/* Employee */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-4">
            <div className="flex items-center gap-4 min-w-0">
              <PersonAvatar name={st.employee.name} src={st.employee.avatar} size="2xl" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">{st.employee.name}</h3>
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">{st.employee.employeeCode}</span>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {st.employee.designation && <span className="inline-flex items-center gap-1"><Briefcase className="w-3.5 h-3.5 text-slate-400" />{st.employee.designation}</span>}
                  {st.employee.department && <span className="inline-flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-slate-400" />{st.employee.department}</span>}
                  {st.employee.email && <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-slate-400" />{st.employee.email}</span>}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-emerald-500" />
                {st.schedule.shiftName ? `${st.schedule.shiftName} · ` : ''}
                <span className="font-semibold text-slate-800 dark:text-slate-100">{st.schedule.startTime || '—'}–{st.schedule.endTime || '—'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                <CalendarOff className="w-3.5 h-3.5 text-slate-400" /> Weekly rest:
                <span className="font-semibold text-slate-800 dark:text-slate-100">{st.schedule.weeklyOffDays.join(', ') || 'None'}</span>
              </span>
            </div>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              icon={CalendarCheck}
              title="Present Days"
              value={st.summary.presentDays}
              unit="days"
              tone={TONES.emerald}
              footer={<>{st.summary.onTimeDays} on time · <span className="text-amber-600">{st.summary.lateDays} late</span>{st.summary.halfDays ? ` · ${st.summary.halfDays} half day` : ''}{st.summary.attendanceRate !== null ? ` · ${st.summary.attendanceRate}% attendance` : ''}</>}
            />
            <StatCard
              icon={CalendarOff}
              title="Weekly Rest Days"
              value={st.summary.weeklyOffDays}
              unit="days"
              tone={TONES.slate}
              footer={<>{st.schedule.weeklyOffDays.join(', ') || 'No fixed rest day'}{st.summary.restDaysWorked ? ` · ${st.summary.restDaysWorked} worked` : ''}{st.summary.holidays ? ` · ${st.summary.holidays} holiday` : ''}</>}
            />
            <StatCard
              icon={UserX}
              title="Leaves & Absences"
              value={st.summary.leaveDays + st.summary.absentDays}
              unit="days"
              tone={TONES.rose}
              footer={<><span className="text-sky-600">{st.summary.leaveDays} leave</span> · <span className="text-rose-600">{st.summary.absentDays} absent</span></>}
            />
            <StatCard
              icon={Timer}
              title="Productive Hours"
              value={fmtMin(st.summary.totalWorkMinutes)}
              tone={TONES.sky}
              footer={<>Overtime {fmtMin(st.summary.overtimeMinutes)}{st.summary.overtimeMinutes ? ` (${fmtMin(st.summary.approvedOvertimeMinutes)} approved)` : ''} · Break {fmtMin(st.summary.totalBreakMinutes)}</>}
            />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 print:hidden">
            <div className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Daily work hours</p>
                <span className="text-[11px] text-slate-500">Line = expected {fmtMin(st.schedule.expectedMinutes)}</span>
              </div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} axisLine={false} interval={0} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                      contentStyle={{ borderRadius: 12, border: '1px solid #EAECF0', fontSize: 12 }}
                      formatter={(v, _n, p) => [`${v} h`, p.payload.label]}
                      labelFormatter={(d) => `${d} ${monthLabel(st.month)}`}
                    />
                    <ReferenceLine y={st.schedule.expectedMinutes / 60} stroke="#00C471" strokeDasharray="4 4" />
                    <Bar dataKey="hours" radius={[4, 4, 0, 0]} maxBarSize={18}>
                      {chartData.map((d) => (
                        <Cell key={d.day} fill={STATUS[d.status]?.bar || '#94A3B8'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-white mb-2">Month breakdown</p>
              {mix.length === 0 ? (
                <p className="h-56 flex items-center justify-center text-xs text-slate-400">No days to show yet.</p>
              ) : (
                <>
                  <div className="h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={mix} dataKey="value" nameKey="key" innerRadius={42} outerRadius={64} paddingAngle={2} stroke="none">
                          {mix.map((m) => <Cell key={m.key} fill={STATUS[m.key].bar} />)}
                        </Pie>
                        <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #EAECF0', fontSize: 12 }} formatter={(v, k) => [`${v} days`, STATUS[k]?.label || k]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {mix.map((m) => (
                      <li key={m.key} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: STATUS[m.key].bar }} />{STATUS[m.key].label}</span>
                        <span className="font-semibold tabular-nums">{m.value}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>

          {/* Day-by-day */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[900px] text-xs">
              <thead className="bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Date & day</th>
                  <th className="px-4 py-3 text-left">First check in</th>
                  <th className="px-4 py-3 text-left">Last check out</th>
                  <th className="px-4 py-3 text-left">Break</th>
                  <th className="px-4 py-3 text-left">Overtime</th>
                  <th className="px-4 py-3 text-left">Total work</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {st.days.map((d) => {
                  const meta = STATUS[d.status] || STATUS.absent;
                  const clickable = d.sessions.length > 0;
                  return (
                    <tr
                      key={d.date}
                      onClick={() => clickable && setOpenDay(d)}
                      className={`align-middle ${clickable ? 'cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40' : ''} ${d.isFuture ? 'opacity-60' : ''}`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })}
                          {d.isWeeklyOff && <Chip className="bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:border-slate-700">Rest day</Chip>}
                        </p>
                        <p className="text-[11px] text-slate-500">{cap(d.dayName)}</p>
                      </td>
                      <td className="px-4 py-3">
                        {d.checkIn ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                            <LogIn className="w-3.5 h-3.5 text-emerald-500" />{fmtTime(d.checkIn)}
                            {d.lateMinutes > 0 && <Chip className={STATUS.late.chip}>Late +{fmtMin(d.lateMinutes)}</Chip>}
                          </span>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {d.checkOut ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100"><LogOut className="w-3.5 h-3.5 text-rose-500" />{fmtTime(d.checkOut)}</span>
                        ) : d.checkIn ? <span className="text-amber-600 font-medium">Not checked out</span> : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{d.breakMinutes ? fmtMin(d.breakMinutes) : <span className="text-slate-300">—</span>}</td>
                      <td className="px-4 py-3">
                        {d.overtimeMinutes ? (
                          <span className={d.overtimeApproved ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
                            {fmtMin(d.overtimeMinutes)} <span className="text-[10px] font-normal">{d.overtimeApproved ? 'approved' : 'pending'}</span>
                          </span>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {d.workMinutes ? (
                          <>
                            <p className="font-semibold text-slate-900 dark:text-white">{fmtMin(d.workMinutes)}</p>
                            {d.lowByMinutes > 0 && <p className="text-[10px] text-rose-600">−{fmtMin(d.lowByMinutes)} short</p>}
                          </>
                        ) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Chip className={meta.chip}>{meta.label}</Chip>
                          {d.restDayWork && <Chip className={STATUS.late.chip}>Rest-day work</Chip>}
                          {d.wfh && <Chip className={STATUS.on_leave.chip}>WFH</Chip>}
                          {d.leaveType && <Chip className={STATUS.on_leave.chip}>{d.leaveType}</Chip>}
                          {d.holidayName && <Chip className={STATUS.holiday.chip}>{d.holidayName}</Chip>}
                          {d.lowByMinutes > 0 && <Chip className={STATUS.absent.chip}>Low hours</Chip>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <SessionsModal day={openDay} employeeName={st?.employee.name} onClose={() => setOpenDay(null)} />
    </div>
  );
}

export default EmployeeStatementView;
