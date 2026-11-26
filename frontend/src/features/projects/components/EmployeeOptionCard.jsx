/**
 * @file EmployeeOptionCard.jsx
 * @description Shared rich employee identification card and search helpers for Team & Project modals.
 */

import React from 'react';
import { Building2, Crown } from 'lucide-react';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { RoleBadge } from '../../../components/common/RoleBadge.jsx';
import { StatusBadge } from '../../../components/common/StatusBadge.jsx';
import { DesignationBadge } from '../../../components/common/DesignationBadge.jsx';

export const getEmployeeRoleName = (emp) => emp?.userId?.roles?.[0]?.name || 'Employee';

export const matchesEmployeeQuery = (emp, rawQuery) => {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const fields = [
    emp.name,
    emp.employeeCode,
    emp.designationId?.title,
    emp.departmentId?.name,
    emp.departmentId?.code,
    getEmployeeRoleName(emp),
    emp.status
  ];
  return fields.some((f) => String(f || '').toLowerCase().includes(q));
};

export function EmployeeOptionCard({
  emp,
  selected = false,
  isLeader = false,
  leaderLabel = 'Team Lead',
  rightSlot = null,
  onClick
}) {
  const roleName = getEmployeeRoleName(emp);
  const designation = emp.designationId?.title || 'Staff';
  const department = emp.departmentId?.name || 'Unassigned';

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`flex items-start justify-between gap-3 p-3 rounded-2xl border transition-all ${
        onClick ? 'cursor-pointer' : ''
      } ${
        selected
          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/70'
          : 'bg-white dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 hover:border-emerald-300/70 dark:hover:border-emerald-800/70'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <PersonAvatar name={emp.name} src={emp.avatar || emp.userId?.avatar} size="md" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {emp.name}
            </span>
            {isLeader && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <Crown className="w-2.5 h-2.5" /> {leaderLabel}
              </span>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
              {emp.employeeCode || 'NO-ID'}
            </span>
            {' · '}
            {designation}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60">
              <Building2 className="w-2.5 h-2.5" />
              {department}
            </span>
            <DesignationBadge designation={emp.designationId} size="sm" />
            <RoleBadge role={roleName} size="sm" />
            <StatusBadge status={emp.status || 'Active'} />
          </div>
        </div>
      </div>

      {rightSlot && <div className="shrink-0 self-center">{rightSlot}</div>}
    </div>
  );
}
