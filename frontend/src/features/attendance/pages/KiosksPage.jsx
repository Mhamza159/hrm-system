/**
 * @file KiosksPage.jsx
 * @description Office Attendance Kiosk Terminals Management Page (BUILD-GUIDE Section 18 · Row 13.1).
 *
 * SPECIFICATION:
 * - Module: M13 Dynamic QR Code Attendance
 * - Protected by: attendance.kiosk.manage (Super Admin, HR Manager)
 */

import React, { useState } from 'react';
import {
  useNavigate } from 'react-router-dom';
import {
  Monitor,
  Plus,
  Search,
  ExternalLink,
  Edit,
  Trash2,
  Activity,
  CheckCircle2,
  XCircle,
  QrCode,
  ShieldAlert,
  ArrowRightLeft,
  ArrowDownRight,
  ArrowUpRight,
  RefreshCw
} from 'lucide-react';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import {
  useGetKiosksQuery,
  useDeleteKioskMutation,
  useUpdateKioskMutation
} from '../attendanceApi.js';
import { KioskModal } from '../components/KioskModal.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { toast } from 'sonner';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const KiosksPage = () => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const { isSuperAdmin, isHR } = useAuth();
  const hasKioskManage = isSuperAdmin || isHR || can('attendance.kiosk.manage');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKiosk, setEditingKiosk] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const { data, isLoading, isFetching, refetch } = useGetKiosksQuery({
    search: search.trim() || undefined,
    type: typeFilter !== 'all' ? typeFilter : undefined
  }, { pollingInterval: 60000 });

  const [deleteKiosk, { isLoading: isDeleting }] = useDeleteKioskMutation();
  const [updateKiosk] = useUpdateKioskMutation();

  const kiosks = data?.data || [];

  const handleOpenCreate = () => {
    setEditingKiosk(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (kiosk) => {
    setEditingKiosk(kiosk);
    setModalOpen(true);
  };

  const handleDelete = async () => {
    const kiosk = deleteTarget;
    if (!kiosk) return;
    try {
      await deleteKiosk(kiosk._id).unwrap();
      toast.success(`Kiosk '${kiosk.name}' removed successfully.`);
      setDeleteTarget(null);
      refetch();
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Failed to remove kiosk.');
    }
  };

  const handleToggleStatus = async (kiosk) => {
    try {
      await updateKiosk({
        id: kiosk._id,
        isActive: !kiosk.isActive
      }).unwrap();
      toast.success(`Kiosk ${kiosk.name} is now ${!kiosk.isActive ? 'Active' : 'Inactive'}.`);
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to toggle kiosk status.');
    }
  };

  const lastSeen = (at) => {
    if (!at) return 'Never connected';
    const mins = Math.floor((Date.now() - new Date(at).getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
    return new Date(at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  };

  const isKioskOnline = (lastHeartbeatAt) => {
    if (!lastHeartbeatAt) return false;
    const diffMs = Date.now() - new Date(lastHeartbeatAt).getTime();
    return diffMs <= 2 * 60 * 1000; // online if heartbeat within 2 minutes
  };

  const renderTypeBadge = (type) => {
    switch (type) {
      case 'entry':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
            <ArrowDownRight className="w-3 h-3" />
            <span>Entry Only</span>
          </span>
        );
      case 'exit':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
            <ArrowUpRight className="w-3 h-3" />
            <span>Exit Only</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <ArrowRightLeft className="w-3 h-3" />
            <span>Entry & Exit</span>
          </span>
        );
    }
  };

  if (!hasKioskManage) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-2xl p-6 text-center">
          <ShieldAlert className="w-12 h-12 text-amber-600 dark:text-amber-400 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Access Denied</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Managing dynamic attendance kiosks requires the <code className="font-mono text-xs">attendance.kiosk.manage</code> permission. Please contact your system administrator.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Kiosk Terminals</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Register office screens and open their rotating QR display. Employees scan it to check in or out.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 h-9 px-3.5 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Reload kiosks"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-emerald-500' : ''}`} />
            <span>{isFetching ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 h-9 px-4 bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register New Kiosk</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="pointer-events-none w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by terminal name, code, or floor description..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all"
          />
        </div>

        <div>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all cursor-pointer"
          >
            <option value="all">All Direction Types</option>
            <option value="both">Both (Entry & Exit)</option>
            <option value="entry">Entry Only</option>
            <option value="exit">Exit Only</option>
          </Select>
        </div>
      </div>

      {/* Kiosks Table / Cards */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-6">
            <ScreenSkeleton
              variant="cards"
              title="Hardware Terminals"
              message="Querying turnstiles, biometric tablets, and QR kiosk displays..."
              cards={4}
            />
          </div>
        ) : kiosks.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <Monitor className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">No Kiosks Registered Yet</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Add your first office attendance tablet or screen to generate secure rotating QR codes.
            </p>
            <button
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#00C471] hover:bg-[#049856] rounded-xl shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Kiosk</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 text-[11px] uppercase tracking-wider font-semibold whitespace-nowrap">
                  <th className="py-3.5 px-4">Terminal & Code</th>
                  <th className="py-3.5 px-4">Direction</th>
                  <th className="py-3.5 px-4">Location</th>
                  <th className="py-3.5 px-4">Heartbeat</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {kiosks.map((kiosk) => {
                  const online = isKioskOnline(kiosk.lastHeartbeatAt);
                  return (
                    <tr
                      key={kiosk._id}
                      className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <QrCode className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{kiosk.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">{kiosk.code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">{renderTypeBadge(kiosk.type)}</td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                        {kiosk.locationDescription || <span className="text-slate-400 italic">Not specified</span>}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          />
                          <span className={`text-[11px] ${online ? 'text-emerald-600 font-semibold' : 'text-slate-500'}`}>
                            {online ? 'Online' : 'Offline'}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5 pl-3.5" title={kiosk.lastHeartbeatAt ? new Date(kiosk.lastHeartbeatAt).toLocaleString() : ''}>
                          {lastSeen(kiosk.lastHeartbeatAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          onClick={() => handleToggleStatus(kiosk)}
                          title={kiosk.isActive ? 'Click to disable this kiosk' : 'Click to enable this kiosk'}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                            kiosk.isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                          }`}
                        >
                          {kiosk.isActive ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          <span>{kiosk.isActive ? 'Active' : 'Disabled'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => window.open(`/attendance/kiosks/${kiosk._id}/display`, '_blank')}
                            title={kiosk.isActive ? 'Open the QR display for this kiosk' : 'Enable the kiosk to open its display'}
                            disabled={!kiosk.isActive}
                            className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-[#00C471] hover:bg-[#049856] rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Display</span>
                          </button>
                          <button
                            onClick={() => handleOpenEdit(kiosk)}
                            title="Edit kiosk"
                            aria-label="Edit kiosk"
                            className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(kiosk)}
                            title="Delete kiosk"
                            aria-label="Delete kiosk"
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete kiosk"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (${deleteTarget.code})? Its QR display stops working immediately and employees can no longer punch at this terminal. Past attendance recorded here is kept.`
            : ''
        }
        confirmText="Delete kiosk"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />

      <KioskModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        kiosk={editingKiosk}
        onSuccess={refetch}
      />
    </div>
  );
};

