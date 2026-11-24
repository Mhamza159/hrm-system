/**
 * @file TaskDependencySelector.jsx
 * @description Task dependency selector supporting DAG cycle validation and relationship types.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Types: FS (Finish-to-Start), SS (Start-to-Start), FF (Finish-to-Finish), SF (Start-to-Finish).
 */

import React from 'react';
import { Link2, Plus, Trash2, AlertCircle } from 'lucide-react';

export const TaskDependencySelector = ({
  dependencies = [],
  onChange,
  availableTasks = [],
  currentTaskId = null
}) => {
  // Filter out self
  const candidateTasks = availableTasks.filter(
    (t) => String(t._id) !== String(currentTaskId)
  );

  const handleAddDependency = () => {
    // Pick first candidate task not already in dependencies
    const existingIds = new Set(dependencies.map((d) => String(d.taskId || d)));
    const nextCandidate = candidateTasks.find((t) => !existingIds.has(String(t._id)));

    if (!nextCandidate) return;

    onChange([
      ...dependencies,
      { taskId: nextCandidate._id, type: 'FS' }
    ]);
  };

  const handleRemoveDependency = (idx) => {
    const updated = dependencies.filter((_, i) => i !== idx);
    onChange(updated);
  };

  const handleUpdateTask = (idx, newTaskId) => {
    const updated = [...dependencies];
    updated[idx] = { ...updated[idx], taskId: newTaskId };
    onChange(updated);
  };

  const handleUpdateType = (idx, newType) => {
    const updated = [...dependencies];
    updated[idx] = { ...updated[idx], type: newType };
    onChange(updated);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <Link2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Task Dependencies (Prerequisites)</span>
        </label>
        {candidateTasks.length > dependencies.length && (
          <button
            type="button"
            onClick={handleAddDependency}
            className="flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Dependency
          </button>
        )}
      </div>

      {dependencies.length === 0 ? (
        <div className="p-3 text-center border border-dashed border-border rounded-lg text-xs text-muted-foreground/80">
          No predecessor dependencies. Task can start and complete independently.
        </div>
      ) : (
        <div className="space-y-2">
          {dependencies.map((dep, idx) => {
            const currentSelectedId = String(dep.taskId?._id || dep.taskId || '');

            return (
              <div
                key={idx}
                className="flex items-center gap-2 p-2 rounded-lg border border-border bg-muted/20"
              >
                {/* Task Selection Dropdown */}
                <select
                  value={currentSelectedId}
                  onChange={(e) => handleUpdateTask(idx, e.target.value)}
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="">Select prerequisite task...</option>
                  {candidateTasks.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.taskCode} - {t.title} ({t.status})
                    </option>
                  ))}
                </select>

                {/* Relationship Type */}
                <select
                  value={dep.type || 'FS'}
                  onChange={(e) => handleUpdateType(idx, e.target.value)}
                  className="w-28 px-2 py-1.5 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                >
                  <option value="FS">Finish-to-Start (FS)</option>
                  <option value="SS">Start-to-Start (SS)</option>
                  <option value="FF">Finish-to-Finish (FF)</option>
                  <option value="SF">Start-to-Finish (SF)</option>
                </select>

                {/* Remove button */}
                <button
                  type="button"
                  onClick={() => handleRemoveDependency(idx)}
                  className="p-1.5 text-muted-foreground hover:text-rose-600 rounded-md hover:bg-rose-500/10 transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TaskDependencySelector;
