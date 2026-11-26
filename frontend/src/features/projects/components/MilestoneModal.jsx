/**
 * @file MilestoneModal.jsx
 * @description Centered dialog modal for creating and updating project milestones.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Design: ELVARA Emerald / Linear Dark Craft, hairline borders, responsive centered layout.
 */

import React, { useState, useEffect } from 'react';
import { X, Flag, Calendar, Hash, FileText, CheckCircle2 } from 'lucide-react';
import { useCreateMilestoneMutation, useUpdateMilestoneMutation } from '../milestonesApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const MilestoneModal = ({
  isOpen,
  onClose,
  projectId,
  milestone = null
}) => {
  useModalDismiss(isOpen, onClose);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [order, setOrder] = useState(0);
  const [status, setStatus] = useState('pending');

  const [createMilestone, { isLoading: isCreating }] = useCreateMilestoneMutation();
  const [updateMilestone, { isLoading: isUpdating }] = useUpdateMilestoneMutation();

  useEffect(() => {
    if (milestone) {
      setName(milestone.name || '');
      setCode(milestone.code || '');
      setDescription(milestone.description || '');
      setDueDate(milestone.dueDate ? new Date(milestone.dueDate).toISOString().slice(0, 10) : '');
      setOrder(milestone.order || 0);
      setStatus(milestone.status || 'pending');
    } else {
      setName('');
      setCode('');
      setDescription('');
      setDueDate('');
      setOrder(0);
      setStatus('pending');
    }
  }, [milestone, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error('Milestone name is required');
      return;
    }
    if (!code.trim()) {
      toast.error('Milestone code is required');
      return;
    }
    if (!dueDate) {
      toast.error('Target due date is required');
      return;
    }

    try {
      if (milestone) {
        await updateMilestone({
          id: milestone._id,
          name: name.trim(),
          code: code.trim().toUpperCase(),
          description: description.trim(),
          dueDate,
          order: Number(order) || 0,
          status
        }).unwrap();
        toast.success(`Milestone "${name}" updated successfully`);
      } else {
        await createMilestone({
          projectId,
          name: name.trim(),
          code: code.trim().toUpperCase(),
          description: description.trim(),
          dueDate,
          order: Number(order) || 0
        }).unwrap();
        toast.success(`Milestone "${name}" created successfully`);
      }
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to save milestone');
    }
  };

  const isSubmitting = isCreating || isUpdating;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-6 py-4 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Flag className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                {milestone ? 'Edit Milestone' : 'New Project Milestone'}
              </h3>
              <p className="text-xs text-muted-foreground">
                Define critical delivery targets and key phase checkpoints
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Milestone Name */}
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-semibold text-foreground">
                Milestone Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Beta Release 1.0"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                required
              />
            </div>

            {/* Code */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Milestone Code <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Hash className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="e.g. MLS-01"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                  required
                />
              </div>
            </div>

            {/* Target Due Date */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Target Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                  required
                />
              </div>
            </div>

            {/* Sequence Order */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Sort Sequence Order
              </label>
              <input
                type="number"
                min="0"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              />
            </div>

            {/* Status (if editing) */}
            {milestone && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="achieved">Achieved</option>
                  <option value="missed">Missed</option>
                </select>
              </div>
            )}
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Description & Acceptance Criteria
            </label>
            <textarea
              rows="3"
              placeholder="Key deliverable requirements for this milestone..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-border/80">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-border hover:bg-muted text-foreground transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{milestone ? 'Update Milestone' : 'Create Milestone'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MilestoneModal;
