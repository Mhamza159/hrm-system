/**
 * @file dependency.service.js
 * @description Directed Acyclic Graph (DAG) cycle detection and dependency enforcement engine.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Algorithm: Depth-First Search (DFS) Cycle Detection across task dependency relationships.
 * - Invariants:
 *   1. No self-dependencies: A task cannot depend on itself.
 *   2. No circular loops: If A depends on B, B cannot directly or transitively depend on A.
 *   3. Finish-to-Start (FS) enforcement: Dependent tasks cannot be completed until predecessors complete.
 */

import { Task } from '../../models/task.model.js';
import { ApiError } from '../../utils/ApiError.js';

/**
 * Validates that adding proposed dependencies to a task does NOT introduce a circular cycle.
 * @param {Object} params
 * @param {string|ObjectId} params.taskId - Current task being updated
 * @param {Array<string|ObjectId>} params.dependencyTaskIds - Array of task IDs this task will depend on
 */
export const validateNoCircularDependency = async ({ taskId, dependencyTaskIds = [] }) => {
  if (!dependencyTaskIds || dependencyTaskIds.length === 0) return;

  const currentTaskIdStr = String(taskId);

  // 1. Check self-dependency
  for (const depId of dependencyTaskIds) {
    if (String(depId) === currentTaskIdStr) {
      throw new ApiError(400, 'Circular dependency detected: A task cannot depend on itself.');
    }
  }

  // 2. Perform DFS traversal to ensure current task is not an ancestor of any dependency
  // If task A wants to depend on task B, but B already (transitively) depends on A, that's a cycle!
  const visited = new Set();

  const checkHasPathTo = async (startTaskId, targetTaskIdStr) => {
    if (String(startTaskId) === targetTaskIdStr) return true;
    if (visited.has(String(startTaskId))) return false;
    visited.add(String(startTaskId));

    const taskDoc = await Task.findOne(
      { _id: startTaskId, isDeleted: false },
      'dependencies'
    ).lean();

    if (!taskDoc || !taskDoc.dependencies || taskDoc.dependencies.length === 0) {
      return false;
    }

    for (const dep of taskDoc.dependencies) {
      const nextTaskId = dep.taskId || dep;
      if (String(nextTaskId) === targetTaskIdStr) {
        return true;
      }
      const hasPath = await checkHasPathTo(nextTaskId, targetTaskIdStr);
      if (hasPath) return true;
    }

    return false;
  };

  for (const depId of dependencyTaskIds) {
    visited.clear();
    const createsCycle = await checkHasPathTo(depId, currentTaskIdStr);
    if (createsCycle) {
      throw new ApiError(
        400,
        `Circular dependency detected: Task (${currentTaskIdStr}) is already a prerequisite for task (${depId}). Adding this dependency creates a closed cycle.`
      );
    }
  }
};

/**
 * Validates that all Finish-to-Start (FS) predecessor tasks are completed before this task can be marked completed.
 * @param {Object} taskDoc - Current task document with populated or raw dependencies
 */
export const validatePredecessorsCompleted = async (taskDoc) => {
  if (!taskDoc.dependencies || taskDoc.dependencies.length === 0) return;

  const fsDependencies = taskDoc.dependencies.filter(
    (d) => !d.type || d.type === 'FS'
  );

  if (fsDependencies.length === 0) return;

  const predecessorIds = fsDependencies.map((d) => d.taskId || d);

  const incompletePredecessors = await Task.find({
    _id: { $in: predecessorIds },
    // A cancelled predecessor will never complete, so it no longer blocks
    status: { $nin: ['completed', 'cancelled'] },
    isDeleted: false
  }).select('title taskCode status');

  if (incompletePredecessors.length > 0) {
    const list = incompletePredecessors
      .map((t) => `"${t.title}" (${t.taskCode}) [${t.status}]`)
      .join(', ');
    throw new ApiError(
      400,
      `Required predecessor dependencies have not been completed yet: ${list}. Complete or cancel them before marking this task done or sending it for review.`
    );
  }
};
