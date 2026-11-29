/**
 * @file MyTeamCard.jsx
 * @description Executive Overview Card for an employee's assigned squad.
 * 
 * SPECIFICATION & CAPABILITIES:
 * - Design System: Elvara Emerald (#00C471) adhering to DESIGN.md
 * - Role Spotlight: Displays Leader (👑), Senior, Specialist, or Member badge
 * - Teammate Preview: Overlapping avatar stack with +N overflow count
 * - Metrics: Assigned Projects, Pending Personal Tasks, Headcount
 * - Interactive Selection: Smooth active card state with emerald border
 */

import React from 'react';
import {
  Users,
  Crown,
  Briefcase,
  CheckCircle2,
  Building2,
  ChevronRight,
  ShieldCheck,
  UserCheck
} from 'lucide-react';

export const MyTeamCard = ({ squad, isSelected, onSelect }) => {
  const {
    _id,
    code,
    name,
    departmentId,
    leaderId,
    members = [],
    isLeader,
    myRole,
    stats = {}
  } = squad;

  const activeMembers = members.filter((m) => m.status === 'active');
  const previewMembers = activeMembers.slice(0, 4);
  const extraMembersCount = activeMembers.length - previewMembers.length;

  return (
    <div
      onClick={() => onSelect?.(_id)}
      className={`group relative p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
        isSelected
          ? 'bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06] border-emerald-500 shadow-sm shadow-emerald-500/10 ring-1 ring-emerald-500/30'
          : 'bg-white dark:bg-[#0F111A] border-slate-200 dark:border-[#1E2235] hover:border-emerald-500/40 hover:shadow-xs'
      }`}
    >
      <div>
        {/* Top Header: Code, Dept, and Role Badge */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
              {code}
            </span>
            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              <Building2 className="w-3 h-3 shrink-0" />
              <span className="truncate">{departmentId?.name || 'Department'}</span>
            </div>
          </div>

          {/* User's Responsibility Badge */}
          {isLeader ? (
            <span className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25 flex items-center gap-1">
              <Crown className="w-2.5 h-2.5" />
              <span>SQUAD LEADER</span>
            </span>
          ) : (
            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/60 flex items-center gap-1">
              <UserCheck className="w-2.5 h-2.5 text-emerald-500" />
              <span>{myRole || 'Member'}</span>
            </span>
          )}
        </div>

        {/* Squad Title */}
        <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors line-clamp-1 mb-2">
          {name}
        </h3>

        {/* Squad Leader Spotlight */}
        <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-[#121420] border border-slate-100 dark:border-[#1E2235]/60 mb-3">
          {leaderId?.avatar ? (
            <img
              src={leaderId.avatar}
              alt={leaderId.name}
              className="w-7 h-7 rounded-full object-cover border border-amber-500/30 shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center text-xs font-bold shrink-0">
              {leaderId?.name ? leaderId.name.slice(0, 2).toUpperCase() : 'LD'}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 flex items-center gap-1">
              <span>Leader</span>
              {isLeader && <span className="text-emerald-500 font-extrabold">(You)</span>}
            </div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
              {leaderId?.name || 'Unassigned Leader'}
            </div>
          </div>
        </div>

        {/* Teammates Avatar Stack */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center -space-x-1.5 overflow-hidden">
            {previewMembers.map((m) => {
              const emp = m.employeeId || {};
              return emp.avatar ? (
                <img
                  key={emp._id || Math.random()}
                  src={emp.avatar}
                  alt={emp.name}
                  title={`${emp.name} (${m.role || 'Member'})`}
                  className="w-6 h-6 rounded-full object-cover border-2 border-white dark:border-[#0F111A] shrink-0"
                />
              ) : (
                <div
                  key={emp._id || Math.random()}
                  title={`${emp.name} (${m.role || 'Member'})`}
                  className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-800 border-2 border-white dark:border-[#0F111A] text-[9px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0"
                >
                  {emp.name ? emp.name.slice(0, 1).toUpperCase() : 'M'}
                </div>
              );
            })}
            {extraMembersCount > 0 && (
              <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-white dark:border-[#0F111A] text-[9px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                +{extraMembersCount}
              </div>
            )}
          </div>
          <span className="text-[11px] font-medium text-slate-400">
            {stats.totalMembers || activeMembers.length} Teammates
          </span>
        </div>
      </div>

      {/* Footer Metrics & Selection Indicator */}
      <div className="pt-2.5 border-t border-slate-100 dark:border-[#1E2235] flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-3 text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1 font-medium" title="Assigned Projects">
            <Briefcase className="w-3.5 h-3.5 text-blue-500" />
            <span className="font-mono">{stats.totalProjects || 0}</span>
          </span>
          <span className="flex items-center gap-1 font-medium" title="My Pending Tasks">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            <span className="font-mono">{stats.myPendingTasks || 0} My Tasks</span>
          </span>
        </div>

        <span
          className={`flex items-center gap-0.5 text-xs font-bold transition-transform ${
            isSelected
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-400 group-hover:text-emerald-500 group-hover:translate-x-0.5'
          }`}
        >
          {isSelected ? 'Active' : 'Open'}
          <ChevronRight className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
};

export default MyTeamCard;
