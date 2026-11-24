/**
 * @file ProjectTeamModal.jsx
 * @description Quick modal to assign, switch, or unassign a functional Squad/Team for a project.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Invariant: Squad reassignment never alters or deletes existing individual project members.
 */

import React, { useState, useEffect } from 'react';
import { X, Users, Shield, ArrowRight, Loader2, Info } from 'lucide-react';
import { useAssignProjectTeamMutation } from '../projectsApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { toast } from 'sonner';

export const ProjectTeamModal = ({ isOpen, onClose, project }) => {
  const [assignTeam, { isLoading }] = useAssignProjectTeamMutation();
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [reason, setReason] = useState('');

  const departmentId = project?.departmentId?._id || project?.departmentId;
  const { data: teamsRes, isLoading: isTeamsLoading } = useGetTeamsQuery(
    { departmentId, limit: 100 },
    { skip: !departmentId }
  );

  const availableTeams = teamsRes?.data || [];
  const currentTeam = project?.teamId;

  useEffect(() => {
    if (project) {
      setSelectedTeamId(project.teamId?._id || project.teamId || '');
      setReason('');
    }
  }, [project, isOpen]);

  if (!isOpen || !project) return null;

  const newlySelectedTeam = availableTeams.find((t) => t._id === selectedTeamId);

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      await assignTeam({
        id: project._id,
        teamId: selectedTeamId || null,
        reason: reason.trim()
      }).unwrap();

      toast.success(
        selectedTeamId
          ? `Squad "${newlySelectedTeam?.name || 'Squad'}" assigned to ${project.name}`
          : `Squad unassigned from ${project.name}`
      );
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update squad assignment');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-lg rounded-2xl bg-card border border-border shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Assign Squad to Project
              </h2>
              <p className="text-xs text-muted-foreground">
                {project.name} <span className="font-mono text-emerald-600 dark:text-emerald-400">({project.code})</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Current Assignment Status */}
          <div className="p-3 rounded-xl border border-border bg-muted/30 text-xs space-y-1">
            <span className="text-muted-foreground">Currently Assigned Squad:</span>
            <div className="font-medium text-foreground flex items-center gap-2">
              {currentTeam ? (
                <>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{currentTeam.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">({currentTeam.code})</span>
                  {currentTeam.leaderId && (
                    <span className="text-muted-foreground">· Lead: {currentTeam.leaderId.name}</span>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground italic">None (Independent member allocations only)</span>
              )}
            </div>
          </div>

          {/* Squad Picker */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Select New Squad / Functional Team
            </label>
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              disabled={isTeamsLoading}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            >
              <option value="">None / Unassigned (Remove Squad)</option>
              {availableTeams.map((team) => (
                <option key={team._id} value={team._id}>
                  {team.name} ({team.code}) {team.leaderId ? `· Lead: ${team.leaderId.name}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Selected Squad Details Chip */}
          {newlySelectedTeam && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-1">
              <div className="flex items-center gap-2 font-semibold text-emerald-600 dark:text-emerald-400">
                <Shield className="h-4 w-4" />
                <span>Squad Lead: {newlySelectedTeam.leaderId?.name || 'Unassigned'}</span>
              </div>
              <p className="text-muted-foreground">
                Roster: {newlySelectedTeam.members?.length || 0} active members will be associated with this project.
              </p>
            </div>
          )}

          {/* Reason Input */}
          <div>
            <label className="block text-xs font-medium text-foreground mb-1.5">
              Reason for Assignment / Transfer (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Q4 Sprint reallocation, squad capability match..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Independent Invariant Notice */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-700 dark:text-blue-300">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Independent Assignment Invariant:</strong> Changing or unassigning this squad will never delete, truncate, or invalidate existing individual member allocations or logged timesheet entries.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-input bg-background text-foreground hover:bg-muted transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Assignment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
