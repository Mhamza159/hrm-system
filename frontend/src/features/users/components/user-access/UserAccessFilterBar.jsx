/**
 * @file UserAccessFilterBar.jsx
 * @description Enterprise Multi-Criteria Filter Suite for User Access Explorer.
 * Strictly adheres to docs/UI-REFERENCE.md (Elvara Forest & Emerald Enterprise Craft).
 */

import React, { useState, useEffect } from 'react';
import {
  Search,
  Filter,
  X,
  Shield,
  Building2,
  CheckCircle2,
  XCircle,
  Lock,
  KeyRound
} from 'lucide-react';
import { FilterSelect } from '../../../../components/common/FilterSelect.jsx';

const ACCESS_TYPES = [
  { value: 'all', label: 'All Access Types' },
  { value: 'assigned', label: 'Assigned Roles Only' },
  { value: 'unassigned', label: 'Unassigned (No Roles)' }
];

export function UserAccessFilterBar({
  search,
  onSearchChange,
  roles = [],
  selectedRoleId,
  onRoleChange,
  departments = [],
  selectedDepartmentId,
  onDepartmentChange,
  selectedStatus,
  onStatusChange,
  selectedAccessStatus,
  onAccessStatusChange,
  onResetFilters
}) {
  const [localSearch, setLocalSearch] = useState(search);

  // Debounce search update
  useEffect(() => {
    const timer = setTimeout(() => {
      onSearchChange(localSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearch, onSearchChange]);

  useEffect(() => {
    setLocalSearch(search);
  }, [search]);

  // Count active filters
  const activeFiltersCount =
    (search ? 1 : 0) +
    (selectedRoleId !== 'all' ? 1 : 0) +
    (selectedDepartmentId !== 'all' ? 1 : 0) +
    (selectedStatus !== 'all' ? 1 : 0) +
    (selectedAccessStatus !== 'all' ? 1 : 0);

  return (
    <div className="bg-white dark:bg-[#111D17] rounded-2xl border border-slate-200 dark:border-[#1A3125] p-4 shadow-xs space-y-3.5">
      {/* Top Filter Controls Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search by name, email, employee code..."
            className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#0A110D] border border-slate-200 dark:border-[#1A3125] text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00C471]/30 focus:border-[#00C471]"
          />
          {localSearch && (
            <button
              type="button"
              onClick={() => {
                setLocalSearch('');
                onSearchChange('');
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <FilterSelect
          label="Filter by role"
          icon={Shield}
          value={selectedRoleId}
          onChange={onRoleChange}
          options={[{ value: 'all', label: 'All Roles' }, ...(Array.isArray(roles) ? roles.filter(Boolean).map((r) => ({ value: r._id, label: r.name })) : [])]}
        />
        <FilterSelect
          label="Filter by department"
          icon={Building2}
          value={selectedDepartmentId}
          onChange={onDepartmentChange}
          options={[{ value: 'all', label: 'All Departments' }, ...(Array.isArray(departments) ? departments.filter(Boolean).map((d) => ({ value: d._id, label: d.name })) : [])]}
        />
        <FilterSelect
          label="Filter by access type"
          icon={KeyRound}
          value={selectedAccessStatus}
          onChange={onAccessStatusChange}
          options={ACCESS_TYPES}
        />
      </div>

      {/* Bottom Segmented Chips Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-slate-100 dark:border-[#1A3125]">
        {/* Account Status Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
            <Filter className="w-3 h-3" /> Status:
          </span>

          {[
            { id: 'all', label: 'All Accounts' },
            { id: 'active', label: 'Active', icon: CheckCircle2, color: 'text-emerald-500' },
            { id: 'inactive', label: 'Deactivated', icon: XCircle, color: 'text-slate-400' },
            { id: 'locked', label: 'Locked Out', icon: Lock, color: 'text-amber-500' }
          ].map((chip) => {
            const isSelected = selectedStatus === chip.id;
            const Icon = chip.icon;
            return (
              <button
                type="button"
                key={chip.id}
                onClick={() => onStatusChange(chip.id)}
                aria-pressed={isSelected}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00C471]/40 ${
                  isSelected
                    ? 'bg-[#00C471] text-white border-[#00C471] hover:bg-[#049856] hover:border-[#049856]'
                    : 'bg-slate-50 dark:bg-[#0A110D] border-slate-200 dark:border-[#1A3125] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#13221B]'
                }`}
              >
                {Icon && <Icon className={`w-3 h-3 ${isSelected ? 'text-white' : chip.color || ''}`} />}
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Clear Filters Button */}
        {activeFiltersCount > 0 && (
          <button
            type="button"
            onClick={onResetFilters}
            className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 flex items-center gap-1 transition-colors cursor-pointer ml-auto"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset Filters ({activeFiltersCount})</span>
          </button>
        )}
      </div>
    </div>
  );
}
