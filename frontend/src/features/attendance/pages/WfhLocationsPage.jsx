/**
 * @file WfhLocationsPage.jsx
 * @description WFH Approved Remote Locations Directory & Approval Management.
 *
 * SPECIFICATION:
 * - Module M14 (BUILD-GUIDE Section 17 · Row 14.4)
 */

import React, { useState } from 'react';
import {
  Home,
  Plus,
  MapPin,
  CheckCircle,
  XCircle,
  Clock,
  ShieldCheck,
  Trash2,
  Check,
  X,
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { ScreenSkeleton } from '../../../components/common/ScreenSkeleton.jsx';
import {
  useGetWfhLocationsQuery,
  useUpdateWfhLocationStatusMutation,
  useDeleteWfhLocationMutation
} from '../attendanceApi.js';
import { WfhLocationModal } from '../components/WfhLocationModal.jsx';
import { usePermission } from '../../../hooks/usePermission.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { toast } from 'sonner';
import { PersonAvatar } from '../../../components/common/Person.jsx';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog.jsx';

export const WfhLocationsPage = () => {
  const { can } = usePermission();
  const { isSuperAdmin, isHR } = useAuth();
  const canApprove = isSuperAdmin || isHR || can('attendance.approve');

  const [modalOpen, setModalOpen] = useState(false);
  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [decisionStatus, setDecisionStatus] = useState('approved');
  const [remarks, setRemarks] = useState('');

  const { data, isLoading, isFetching, refetch } = useGetWfhLocationsQuery();
  const [updateStatus, { isLoading: isUpdating }] = useUpdateWfhLocationStatusMutation();
  const [deleteLocation, { isLoading: isDeleting }] = useDeleteWfhLocationMutation();
  const [deleteTarget, setDeleteTarget] = useState(null);

  const locations = data?.data || [];
  useModalDismiss(decisionModalOpen, () => setDecisionModalOpen(false));

  const handleOpenDecision = (loc, status) => {
    setSelectedLocation(loc);
    setDecisionStatus(status);
    setRemarks('');
    setDecisionModalOpen(true);
  };

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    try {
      await updateStatus({
        id: selectedLocation._id,
        status: decisionStatus,
        remarks: remarks.trim()
      }).unwrap();

      toast.success(`WFH location ${decisionStatus === 'approved' ? 'approved' : 'rejected'}.`);
      setDecisionModalOpen(false);
      refetch();
    } catch (err) {
      toast.error(err.data?.message || err.message || 'Failed to update location status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteLocation(deleteTarget._id).unwrap();
      toast.success('Location removed successfully.');
      setDeleteTarget(null);
      refetch();
    } catch (err) {
      toast.error(err.data?.message || err.message || 'Failed to delete location.');
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-500" />
            Approved
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <XCircle className="w-3.5 h-3.5 text-rose-500" />
            Rejected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            Pending Approval
          </span>
        );
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            WFH Locations
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Register the places you work from at home. Once approved, WFH check-ins are verified against them.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 h-9 px-3.5 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Reload WFH locations"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-emerald-500' : ''}`} />
            <span>{isFetching ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 h-9 px-4 bg-[#00C471] hover:bg-[#049856] text-white text-xs font-semibold rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register WFH Location</span>
          </button>
        </div>
      </div>

      {/* Locations Grid / Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-6">
            <ScreenSkeleton
              variant="cards"
              title="WFH Geofence Locations"
              message="Fetching registered home residences and approved perimeter coordinates..."
              cards={3}
            />
          </div>
        ) : locations.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center">
              <MapPin className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
              No WFH locations registered
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              You haven't registered any remote work coordinates yet. Register your residence to clock in smoothly during approved WFH days.
            </p>
            <button
              onClick={() => setModalOpen(true)}
              className="mt-2 inline-flex items-center gap-1.5 h-9 px-4 bg-[#00C471] hover:bg-[#049856] text-white rounded-xl text-xs font-semibold shadow-sm cursor-pointer"
            >
              Add First Location
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap">
                  <th className="py-3 px-4">Location Name</th>
                  {canApprove && <th className="py-3 px-4">Employee</th>}
                  <th className="py-3 px-4">Address</th>
                  <th className="py-3 px-4">Coordinates & Radius</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                {locations.map((loc) => (
                  <tr key={loc._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center justify-center shrink-0">
                          <Home className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        </span>
                        <span className="truncate max-w-[180px]" title={loc.name}>{loc.name}</span>
                      </div>
                    </td>
                    {canApprove && (
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <PersonAvatar name={loc.employeeId?.name} src={loc.employeeId?.avatar} size="sm" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{loc.employeeId?.name || 'Employee'}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{loc.employeeId?.employeeCode || ''}</div>
                          </div>
                        </div>
                      </td>
                    )}
                    <td className="py-3.5 px-4 max-w-xs truncate text-slate-600 dark:text-slate-400" title={loc.address}>
                      {loc.address}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">
                      <div>{loc.latitude?.toFixed(4)}, {loc.longitude?.toFixed(4)}</div>
                      <div className="text-emerald-700 dark:text-emerald-400 font-medium font-sans">
                        Radius: {loc.radiusMeters || 100}m
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {getStatusBadge(loc.status)}
                      {loc.decisionRemarks && (
                        <div className="text-[10px] text-slate-400 mt-1 truncate max-w-xs">
                          "{loc.decisionRemarks}"
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {canApprove && loc.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleOpenDecision(loc, 'approved')}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-xl text-xs font-semibold text-white bg-[#00C471] hover:bg-[#049856] shadow-sm transition-colors cursor-pointer"
                              title="Approve location"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              onClick={() => handleOpenDecision(loc, 'rejected')}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-xl text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
                              title="Reject location"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setDeleteTarget(loc)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Delete location"
                          aria-label="Delete location"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete WFH location"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"${deleteTarget.employeeId?.name ? ` (${deleteTarget.employeeId.name})` : ''}? WFH check-ins will no longer be verified against this address. This cannot be undone.`
            : ''
        }
        confirmText="Delete location"
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Registration Modal */}
      <WfhLocationModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => refetch()}
      />

      {/* Approval / Rejection Decision Modal */}
      {decisionModalOpen && selectedLocation && (
        <div role="dialog" aria-modal="true" onClick={() => setDecisionModalOpen(false)} className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 border border-[#EAECF0] dark:border-slate-800 space-y-4 shadow-[0_10px_40px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.55)]">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className={`w-5 h-5 ${decisionStatus === 'approved' ? 'text-emerald-600' : 'text-rose-600'}`} />
              {decisionStatus === 'approved' ? 'Approve WFH Location' : 'Reject WFH Location'}
            </h3>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 text-xs space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">{selectedLocation.name}</p>
              <p className="text-slate-500 dark:text-slate-400">{selectedLocation.employeeId?.name || 'Employee'}</p>
              <p className="text-slate-500 dark:text-slate-400 break-words">{selectedLocation.address}</p>
            </div>

            <form onSubmit={handleConfirmDecision} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Remarks <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Verification comments or feedback..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDecisionModalOpen(false)}
                  className="h-9 px-4 rounded-xl font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className={`h-9 px-5 font-semibold text-white rounded-xl shadow-sm cursor-pointer disabled:opacity-50 transition-colors ${
                    decisionStatus === 'approved'
                      ? 'bg-[#00C471] hover:bg-[#049856]'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {isUpdating ? 'Saving...' : decisionStatus === 'approved' ? 'Approve location' : 'Reject location'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
export default WfhLocationsPage;

