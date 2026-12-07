/**
 * @file HolidaysPage.jsx
 * @description Public holidays: everyone sees the active calendar; leave.settings:all (and Super Admin)
 * can add, edit, archive, restore, permanently delete and seed official holidays.
 */

import React, { useState, useMemo } from 'react';
import { toast } from 'sonner';
import {
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Trash2,
  Moon,
  Sparkles,
  CalendarDays,
  CalendarCheck2,
  List,
  LayoutGrid,
  Search,
  X,
  RefreshCw,
  ChevronDown
} from 'lucide-react';
import { PageHeader } from '../../../components/common/PageHeader.jsx';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import { StatCard } from '../../../components/common/StatCard.jsx';
import { DataTable } from '../../../components/common/DataTable.jsx';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import {
  useGetHolidaysQuery,
  useDeleteHolidayMutation,
  useRestoreHolidayMutation,
  usePermanentDeleteHolidayMutation,
  useSeedHolidaysMutation
} from '../leavesApi.js';
import { HolidayModal } from '../components/HolidayModal.jsx';
import {
  DateStamp,
  HolidayTypeBadge,
  LunarBadge,
  HolidaySummary,
  formatHolidayDate,
  weekdayOf,
  whenLabel,
  daysUntil
} from '../components/HolidayParts.jsx';
import { cn } from '../../../lib/utils.js';
import { Select } from '../../../components/common/Select.jsx';

const LUNAR_DATES_YEAR = 2026; // keep in sync with backend seed/holidays.seed.js

const iconBtn =
  'w-8 h-8 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer disabled:opacity-50';

export function HolidaysPage() {
  const { canScope } = usePermission();
  // Same rule as the API: holiday management needs leave.settings with company-wide scope
  const canManage = canScope('leave.settings', 'all');

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewMode, setViewMode] = useState('table');
  const [tab, setTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedHoliday, setSelectedHoliday] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showSeedConfirm, setShowSeedConfirm] = useState(false);

  // currentData: switching year must not show the previous year's holidays while loading
  const { currentData: response, isFetching, refetch } = useGetHolidaysQuery({ year: selectedYear });
  const isLoading = isFetching && !response;
  const all = response?.data || [];

  const [archiveHoliday, { isLoading: isArchiving }] = useDeleteHolidayMutation();
  const [restoreHoliday, { isLoading: isRestoring }] = useRestoreHolidayMutation();
  const [permanentDeleteHoliday, { isLoading: isDeleting }] = usePermanentDeleteHolidayMutation();
  const [seedHolidays, { isLoading: isSeeding }] = useSeedHolidaysMutation();

  const active = all.filter((h) => h.isActive !== false);
  const archived = all.filter((h) => h.isActive === false);
  const counts = {
    all: active.length,
    gazetted: active.filter((h) => h.type === 'gazetted').length,
    optional: active.filter((h) => h.type === 'optional').length,
    restricted: active.filter((h) => h.type === 'restricted').length,
    lunar: active.filter((h) => h.isLunar).length,
    archive: archived.length
  };

  const nextHoliday = useMemo(
    () =>
      active
        .filter((h) => daysUntil(h.date) >= 0)
        .sort((a, b) => new Date(a.date) - new Date(b.date))[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [all]
  );

  const tabs = [
    { id: 'all', label: 'All', on: 'bg-[#00C471] text-white' },
    { id: 'gazetted', label: 'Gazetted', on: 'bg-emerald-700 text-white' },
    { id: 'optional', label: 'Optional', on: 'bg-amber-500 text-white' },
    { id: 'restricted', label: 'Restricted', on: 'bg-sky-600 text-white' },
    { id: 'lunar', label: 'Lunar', on: 'bg-violet-600 text-white' },
    ...(canManage ? [{ id: 'archive', label: 'Archive', on: 'bg-slate-700 text-white dark:bg-slate-600' }] : [])
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'all';

  const visible = useMemo(() => {
    const source = activeTab === 'archive' ? archived : active;
    const q = searchQuery.trim().toLowerCase();
    return source.filter((h) => {
      if (activeTab === 'lunar' && !h.isLunar) return false;
      if (['gazetted', 'optional', 'restricted'].includes(activeTab) && h.type !== activeTab) return false;
      if (!q) return true;
      return [h.name, h.description, h.type, formatHolidayDate(h.date), weekdayOf(h.date)]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, activeTab, searchQuery]);

  const run = async (promise, success, close) => {
    try {
      await promise.unwrap();
      toast.success(success);
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Something went wrong');
    } finally {
      close();
    }
  };

  const handleSeed = async () => {
    try {
      const res = await seedHolidays({ year: selectedYear }).unwrap();
      toast.success(res?.message || `Official holidays added for ${selectedYear}`, { duration: 8000 });
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Could not add official holidays');
    } finally {
      setShowSeedConfirm(false);
    }
  };

  const openEdit = (h) => {
    setSelectedHoliday(h);
    setIsModalOpen(true);
  };

  const renderActions = (h) => {
    if (!canManage) return null;
    return h.isActive === false ? (
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setRestoreTarget(h)}
          className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Restore
        </button>
        <button
          type="button"
          onClick={() => setDeleteTarget(h)}
          aria-label={`Delete ${h.name} permanently`}
          title="Delete permanently"
          className={cn(iconBtn, 'border-rose-200 dark:border-rose-800/60 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : (
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => openEdit(h)}
          aria-label={`Edit ${h.name}`}
          title="Edit"
          className={cn(iconBtn, 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40')}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setArchiveTarget(h)}
          aria-label={`Archive ${h.name}`}
          title="Archive"
          className={cn(iconBtn, 'border-slate-200 dark:border-slate-700 text-amber-600 hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40')}
        >
          <Archive className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const WhenChip = ({ h }) => {
    if (h.isActive === false) {
      return <span className="inline-flex px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-500">Archived</span>;
    }
    const d = daysUntil(h.date);
    return (
      <span
        className={cn(
          'inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap',
          d === 0 ? 'bg-[#00C471] text-white' : d > 0 && d <= 14 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : d > 0 ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' : 'text-slate-400'
        )}
      >
        {whenLabel(h.date)}
      </span>
    );
  };

  const columns = [
    {
      header: 'Date',
      width: '90px',
      accessor: (h) => <DateStamp date={h.date} muted={h.isActive === false || daysUntil(h.date) < 0} />
    },
    {
      header: 'Holiday',
      accessor: (h) => (
        <div className="min-w-0 max-w-md">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">{h.name}</span>
            {h.isLunar && <LunarBadge />}
          </div>
          {h.description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1" title={h.description}>{h.description}</p>}
        </div>
      )
    },
    { header: 'Type', width: '130px', accessor: (h) => <HolidayTypeBadge type={h.type} /> },
    { header: activeTab === 'archive' ? 'Status' : 'When', width: '120px', accessor: (h) => <WhenChip h={h} /> },
    ...(canManage ? [{ header: 'Actions', align: 'right', width: '120px', accessor: renderActions }] : [])
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Public Holidays"
        subtitle="Company days off. Active holidays are skipped in leave, attendance and payroll."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Year"
                className="appearance-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl pl-3 pr-8 h-9 hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 shadow-xs cursor-pointer"
              >
                {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                  <option key={yr} value={yr}>Year {yr}</option>
                ))}
              </Select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-emerald-500/60 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin text-emerald-500')} />
              Refresh
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setShowSeedConfirm(true)}
                  disabled={isSeeding}
                  className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:border-emerald-500/60 shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                  Add official holidays
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedHoliday(null);
                    setIsModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#00C471] hover:bg-[#049856] text-white text-xs font-bold shadow-sm cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add holiday
                </button>
              </>
            )}
          </div>
        }
      />

      {isLoading ? (
        <ScreenSkeleton variant="table" title="Public Holidays" message="Loading the holiday calendar…" rows={5} />
      ) : (
        <>
          {/* Summary: the next day off leads, counts support it */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="md:col-span-2 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/40 dark:to-slate-900 p-5 flex items-center gap-4 shadow-xs">
              {nextHoliday ? (
                <>
                  <DateStamp date={nextHoliday.date} size="lg" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Next day off · {whenLabel(nextHoliday.date)}</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white truncate">{nextHoliday.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {weekdayOf(nextHoliday.date)}, {formatHolidayDate(nextHoliday.date)}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <span className="w-12 h-12 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 text-[#00C471] flex items-center justify-center shrink-0">
                    <CalendarCheck2 className="w-6 h-6" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">No more holidays in {selectedYear}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Pick next year to see upcoming days off.</p>
                  </div>
                </>
              )}
            </div>
            <StatCard
              icon={CalendarDays}
              label={`Days off in ${selectedYear}`}
              value={counts.all}
              caption={`${counts.gazetted} gazetted · ${counts.optional + counts.restricted} optional/restricted`}
              variant="emerald"
            />
            <StatCard
              icon={Moon}
              label="Lunar dates"
              value={counts.lunar}
              caption="Confirm after moon sighting"
              variant="purple"
            />
          </section>

          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div role="tablist" aria-label="Holiday type" className="flex items-center gap-1 overflow-x-auto scrollbar-none p-1 bg-slate-100/80 dark:bg-slate-800/60 rounded-xl">
                {tabs.map((t) => {
                  const on = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => setTab(t.id)}
                      className={cn(
                        'flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer',
                        on ? cn(t.on, 'shadow-xs') : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-slate-800'
                      )}
                    >
                      {t.label}
                      <span className={cn('min-w-5 px-1.5 rounded-full text-[10px] font-bold tabular-nums leading-4', on ? 'bg-white/25 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300')}>
                        {counts[t.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, date or day"
                    aria-label="Search holidays"
                    className="w-full h-9 pl-9 pr-8 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 shrink-0">
                  {[
                    { id: 'table', icon: List, label: 'Table view' },
                    { id: 'card', icon: LayoutGrid, label: 'Card view' }
                  ].map(({ id, icon: Icon, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setViewMode(id)}
                      aria-label={label}
                      aria-pressed={viewMode === id}
                      className={cn(
                        'w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer',
                        viewMode === id ? 'bg-white dark:bg-slate-900 text-[#00C471] shadow-xs' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {visible.length === 0 ? (
              <div className="py-16 text-center">
                <span className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-[#00C471] flex items-center justify-center">
                  <CalendarDays className="w-6 h-6" />
                </span>
                <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  {searchQuery ? `Nothing matches "${searchQuery}"` : activeTab === 'archive' ? 'The archive is empty' : `No holidays here for ${selectedYear}`}
                </h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {searchQuery
                    ? 'Try a holiday name, a month like "Mar" or a day like "Friday".'
                    : canManage && activeTab === 'all'
                    ? 'Use "Add official holidays" for Pakistan’s gazetted days, or add one yourself.'
                    : 'Holidays your HR team adds will show up here.'}
                </p>
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="mt-3 h-8 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    Clear search
                  </button>
                )}
              </div>
            ) : viewMode === 'table' ? (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <DataTable columns={columns} data={visible} showSearch={false} minWidth={760} />
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {visible.map((h) => (
                  <article key={h._id} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3 hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors">
                    <div className="flex items-start gap-3">
                      <DateStamp date={h.date} muted={h.isActive === false || daysUntil(h.date) < 0} />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{h.name}</h3>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <HolidayTypeBadge type={h.type} />
                          {h.isLunar && <LunarBadge />}
                        </div>
                      </div>
                      <WhenChip h={h} />
                    </div>
                    {h.description && <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">{h.description}</p>}
                    {canManage && <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800">{renderActions(h)}</div>}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {isModalOpen && (
        <HolidayModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedHoliday(null);
          }}
          holiday={selectedHoliday}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        icon={Archive}
        confirmVariant="warning"
        title="Archive this holiday?"
        message="It becomes a normal working day: leave will be deducted for it, attendance will expect people in, and payroll will count it. You can restore it from the Archive tab."
        details={<HolidaySummary holiday={archiveTarget} />}
        confirmText="Archive holiday"
        isLoading={isArchiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => run(archiveHoliday(archiveTarget._id), `'${archiveTarget.name}' archived`, () => setArchiveTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        icon={RotateCcw}
        title="Restore this holiday?"
        message="It goes back on the calendar and is skipped again in leave, attendance and payroll."
        details={<HolidaySummary holiday={restoreTarget} />}
        confirmText="Restore holiday"
        isLoading={isRestoring}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => run(restoreHoliday(restoreTarget._id), `'${restoreTarget.name}' restored`, () => setRestoreTarget(null))}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        icon={Trash2}
        confirmVariant="danger"
        title="Delete this holiday forever?"
        message="The record is removed for good and cannot be restored. Past payroll and leave already calculated are not changed."
        details={<HolidaySummary holiday={deleteTarget} />}
        requireText="DELETE"
        confirmText="Delete forever"
        isLoading={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => run(permanentDeleteHoliday(deleteTarget._id), `'${deleteTarget.name}' deleted`, () => setDeleteTarget(null))}
      />

      <ConfirmDialog
        isOpen={showSeedConfirm}
        icon={Sparkles}
        title={`Add Pakistan’s official holidays for ${selectedYear}?`}
        message={
          selectedYear === LUNAR_DATES_YEAR
            ? 'Adds the gazetted and optional holidays, including estimated Eid, Ashura and Milad dates. Holidays already on the calendar are skipped.'
            : `Adds the fixed-date holidays (Kashmir Day, Pakistan Day, Labour Day, Independence Day and others). Eid, Ashura and Milad are not added for ${selectedYear}: their dates depend on moon sighting, so add them yourself once announced. Holidays already on the calendar are skipped.`
        }
        confirmText="Add holidays"
        isLoading={isSeeding}
        onCancel={() => setShowSeedConfirm(false)}
        onConfirm={handleSeed}
      />
    </div>
  );
}

export default HolidaysPage;
