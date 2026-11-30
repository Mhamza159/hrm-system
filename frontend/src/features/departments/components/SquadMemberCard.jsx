/**
 * @file SquadMemberCard.jsx
 * @description Squad roster card for My Team: avatar, squad role, designation, department,
 * assigned shift, code, email and squad joining date.
 */

import React from 'react';
import { Briefcase, Building, Clock, Crown, Mail, CalendarDays } from 'lucide-react';

const initialsOf = (name = '') =>
  name.split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'TM';

export const formatShift = (shift) =>
  shift ? `${shift.name || 'Shift'} · ${shift.startTime || '--:--'}–${shift.endTime || '--:--'}` : null;

export const SquadMemberCard = ({ member, isLeader }) => {
  const emp = member?.employeeId || {};
  const shiftLabel = formatShift(emp.shiftId);

  const rows = [
    { icon: Briefcase, label: emp.designationId?.title || 'No designation' },
    { icon: Building, label: emp.departmentId?.name || 'No department' },
    { icon: Clock, label: shiftLabel || 'No shift assigned', muted: !shiftLabel }
  ];

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-[#1A3125] bg-white dark:bg-[#111D17] p-4 shadow-2xs hover:border-emerald-500/40 transition-colors">
      <div className="flex items-start gap-3">
        {emp.avatar ? (
          <img src={emp.avatar} alt={emp.name} className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
        ) : (
          <div className="h-12 w-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center text-sm font-bold shrink-0">
            {initialsOf(emp.name)}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{emp.name || 'Team member'}</h4>
            {isLeader ? (
              <span className="inline-flex items-center gap-1 shrink-0 rounded-md border border-amber-500/20 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                <Crown className="h-3 w-3" /> Leader
              </span>
            ) : (
              <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                {member?.role || 'Member'}
              </span>
            )}
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{emp.employeeCode || '—'}</p>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5 text-xs">
        {rows.map(({ icon: Icon, label, muted }) => (
          <li key={label} className={`flex items-center gap-2 truncate ${muted ? 'italic text-slate-400' : 'text-slate-600 dark:text-slate-300'}`}>
            <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{label}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1A3125] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        {emp.email ? (
          <a href={`mailto:${emp.email}`} className="flex items-center gap-1.5 min-w-0 hover:text-emerald-600" title={emp.email}>
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{emp.email}</span>
          </a>
        ) : (
          <span />
        )}
        {member?.joinedAt && (
          <span className="flex items-center gap-1 shrink-0" title="Joined this squad">
            <CalendarDays className="h-3.5 w-3.5" />
            {new Date(member.joinedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </span>
        )}
      </div>
    </div>
  );
};
