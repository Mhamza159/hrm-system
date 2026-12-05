/**
 * @file analytics.service.js
 * @description Executive Analytical Intelligence Engine for Module M22 (Projects & Teams).
 * 
 * SPECIFICATION & CAPABILITIES:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: Service Layer (Analytics & Aggregations)
 * - 6 Key Executive Widgets:
 *   1. Project Health & Status Breakdown (counts, on-time delivery %, avg progress %)
 *   2. Task Velocity & Completion Rollup (stage distribution, velocity, overdue, cycle time)
 *   3. Resource Workload & Capacity Heatmap (active load per assignee, >5 overload warnings, squad rollup)
 *   4. Milestone Achievement Rate (milestone status breakdown, pacing score, upcoming milestones <14d)
 *   5. Priority Risk Radar (High & Urgent tasks grouped by deadline proximity: critical <24h, 24-48h, 2-7d, overdue)
 *   6. Hours & Workload Estimation (estimated vs logged hours, utilization ratio, billable split)
 * - Scope & Security: CASL-based scoping ('all' | 'department' | 'team' | 'own')
 */

import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Milestone } from '../../models/milestone.model.js';
import { Timesheet } from '../../models/timesheet.model.js';
import { Employee } from '../../models/employee.model.js';
import { Team } from '../../models/team.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { isUserSuperAdmin } from '../../utils/hrApprovalGuard.js';

/**
 * Resolves the employee ID associated with a user account.
 */
const resolveEmployeeId = async (user) => {
  if (user?.employeeId?._id) return user.employeeId._id;
  if (user?.employeeId) return user.employeeId;
  const emp = await Employee.findOne({ userId: user?._id, isDeleted: false }).select('_id departmentId').lean();
  return emp?._id || null;
};

/**
 * Builds project query filter based on CASL permission scope and query filters.
 */
export const buildProjectScopeFilter = async ({ user, scope = 'all', departmentId, teamId }) => {
  const filter = { isDeleted: false };

  if (scope === 'own' || scope === 'team') {
    const empId = await resolveEmployeeId(user);
    let teamIds = [];
    if (empId) {
      // Removed members (status inactive) and archived teams give no view
      const userTeams = await Team.find({
        $or: [{ leaderId: empId }, { members: { $elemMatch: { employeeId: empId, status: 'active' } } }],
        status: 'active',
        isDeleted: false
      }).select('_id').lean();
      teamIds = userTeams.map((t) => t._id);
    }

    if (teamId) {
      const isAuthorizedTeam = teamIds.some((tid) => tid.toString() === teamId.toString());
      if (!isAuthorizedTeam) {
        throw new ApiError(403, 'Unauthorized: Cannot view analytics outside your assigned teams');
      }
      filter.teamId = teamId;
    } else {
      const orConditions = [{ managerId: user._id }];
      if (empId) {
        orConditions.push({ 'members.employeeId': empId });
      }
      if (teamIds.length > 0) {
        orConditions.push({ teamId: { $in: teamIds } });
      }
      filter.$or = orConditions;
    }
  } else if (scope === 'department') {
    const emp = await Employee.findOne({ userId: user._id, isDeleted: false }).select('departmentId').lean();
    if (!emp?.departmentId) {
      throw new ApiError(403, 'User is not assigned to any department');
    }
    if (departmentId && departmentId.toString() !== emp.departmentId.toString()) {
      throw new ApiError(403, 'Unauthorized: Cannot view analytics outside your assigned department');
    }
    filter.departmentId = emp.departmentId;
    if (teamId) {
      filter.teamId = teamId;
    }
  } else if (scope === 'all') {
    if (departmentId) {
      filter.departmentId = departmentId;
    }
    if (teamId) {
      filter.teamId = teamId;
    }
  }

  return filter;
};

/**
 * Computes the 6 Executive Dashboard Widgets for scoped projects.
 * 
 * @param {Object} options
 * @param {string} [options.timeframe='30d'] - '7d' | '30d' | 'quarter' | 'year'
 * @param {string} [options.departmentId] - Optional Department ObjectId filter
 * @param {string} [options.teamId] - Optional Team ObjectId filter
 * @param {Object} options.user - Authenticated user context
 * @param {string} [options.scope='all'] - CASL permission scope
 * @returns {Promise<Object>} Aggregated 6-widget metrics
 */
export const getProjectsDashboardMetrics = async ({
  timeframe = '30d',
  departmentId,
  teamId,
  user,
  scope = 'all'
}) => {
  const now = new Date();

  // 1. Calculate timeframe start boundary
  let timeframeStartDate;
  switch (timeframe) {
    case '7d':
      timeframeStartDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case 'quarter':
      timeframeStartDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      break;
    case 'year':
      timeframeStartDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
      break;
    case '30d':
    default:
      timeframeStartDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
  }

  // 2. Resolve scoped projects
  const projectFilter = await buildProjectScopeFilter({ user, scope, departmentId, teamId });
  const scopedProjects = await Project.find(projectFilter)
    .select('_id name code status progress startDate endDate budgetPaisa departmentId teamId actualEndDate updatedAt')
    .populate('departmentId', 'name code')
    .populate('teamId', 'name code')
    .lean();

  const scopedProjectIds = scopedProjects.map((p) => p._id);

  // -------------------------------------------------------------------------
  // WIDGET 1: Project Health & Status Breakdown
  // -------------------------------------------------------------------------
  const statusDistribution = {
    draft: 0,
    planning: 0,
    active: 0,
    in_progress: 0,
    on_hold: 0,
    completed: 0,
    cancelled: 0,
    archived: 0
  };

  scopedProjects.forEach((p) => {
    if (statusDistribution[p.status] !== undefined) {
      statusDistribution[p.status]++;
    }
  });

  const completedProjects = scopedProjects.filter((p) => p.status === 'completed');
  const onTimeCompletedCount = completedProjects.filter((p) => {
    if (!p.endDate) return true;
    const finalDate = p.actualEndDate || p.updatedAt;
    return finalDate ? new Date(finalDate) <= new Date(p.endDate) : true;
  }).length;

  // No completed project yet means no delivery record: null, not a made-up 100%
  const onTimeDeliveryRate =
    completedProjects.length > 0
      ? Math.round((onTimeCompletedCount / completedProjects.length) * 100)
      : null;

  const nonArchivedProjects = scopedProjects.filter(
    (p) => !['completed', 'cancelled', 'archived'].includes(p.status)
  );
  const avgProgress =
    nonArchivedProjects.length > 0
      ? Math.round(
          nonArchivedProjects.reduce((acc, p) => acc + (p.progress || 0), 0) /
            nonArchivedProjects.length
        )
      : 0;

  const widget1Health = {
    totalProjects: scopedProjects.length,
    statusDistribution,
    onTimeDeliveryRate,
    avgProgress,
    activeProjectsCount: nonArchivedProjects.length
  };

  // -------------------------------------------------------------------------
  // WIDGET 2: Task Velocity & Completion Rollup
  // -------------------------------------------------------------------------
  const taskFilter = {
    isDeleted: false,
    projectId: { $in: scopedProjectIds }
  };

  const scopedTasks = await Task.find(taskFilter)
    .select(
      '_id title taskCode status priority dueDate startDate createdAt completedAt updatedAt estimatedHours progress assigneeIds milestoneId projectId'
    )
    .populate('assigneeIds', 'name firstName lastName employeeCode avatar email')
    .lean();

  // Every task status, so the stages add up to the total ('review' kept for older clients)
  const stageDistribution = {
    todo: 0,
    in_progress: 0,
    in_review: 0,
    blocked: 0,
    completed: 0,
    cancelled: 0
  };

  scopedTasks.forEach((t) => {
    if (stageDistribution[t.status] !== undefined) {
      stageDistribution[t.status]++;
    }
  });
  stageDistribution.review = stageDistribution.in_review;
  const isOpen = (t) => !['completed', 'cancelled'].includes(t.status);

  const completedInTimeframe = scopedTasks.filter((t) => {
    if (t.status !== 'completed') return false;
    const completionDate = t.completedAt || t.updatedAt;
    return completionDate && new Date(completionDate) >= timeframeStartDate;
  }).length;

  const overdueTasks = scopedTasks.filter(
    (t) => isOpen(t) && t.dueDate && new Date(t.dueDate) < now
  );
  const overdueCount = overdueTasks.length;

  // Average cycle time in days for completed tasks
  const completedTasksWithDates = scopedTasks.filter(
    (t) => t.status === 'completed' && (t.completedAt || t.updatedAt) && t.createdAt
  );

  let avgCycleTimeDays = 0;
  if (completedTasksWithDates.length > 0) {
    const totalDays = completedTasksWithDates.reduce((acc, t) => {
      const finish = new Date(t.completedAt || t.updatedAt).getTime();
      const start = new Date(t.createdAt).getTime();
      const diffDays = Math.max(0, (finish - start) / (1000 * 60 * 60 * 24));
      return acc + diffDays;
    }, 0);
    avgCycleTimeDays = Number((totalDays / completedTasksWithDates.length).toFixed(1));
  }

  const widget2Velocity = {
    totalTasks: scopedTasks.length,
    stageDistribution,
    completedInTimeframe,
    overdueCount,
    avgCycleTimeDays
  };

  // -------------------------------------------------------------------------
  // WIDGET 3: Resource Workload & Capacity Heatmap
  // -------------------------------------------------------------------------
  const activeTasks = scopedTasks.filter(isOpen);
  const assigneeWorkloadMap = new Map();

  activeTasks.forEach((task) => {
    (task.assigneeIds || []).forEach((assignee) => {
      if (!assignee?._id) return;
      const idStr = assignee._id.toString();
      if (!assigneeWorkloadMap.has(idStr)) {
        assigneeWorkloadMap.set(idStr, {
          assigneeId: assignee._id,
          name: assignee.name || `${assignee.firstName || ''} ${assignee.lastName || ''}`.trim() || 'Staff Member',
          employeeCode: assignee.employeeCode || '',
          avatar: assignee.avatar || '',
          email: assignee.email || '',
          activeTasksCount: 0,
          urgentTasksCount: 0,
          estimatedHours: 0
        });
      }
      const record = assigneeWorkloadMap.get(idStr);
      record.activeTasksCount++;
      if (task.priority === 'urgent' || task.priority === 'high') {
        record.urgentTasksCount++;
      }
      record.estimatedHours += task.estimatedHours || 0;
    });
  });

  const memberWorkloads = Array.from(assigneeWorkloadMap.values())
    .map((member) => ({
      ...member,
      isOverloaded: member.activeTasksCount > 5,
      isUnderAllocated: member.activeTasksCount <= 1,
      isBalanced: member.activeTasksCount >= 2 && member.activeTasksCount <= 5
    }))
    .sort((a, b) => b.activeTasksCount - a.activeTasksCount);

  const overloadedCount = memberWorkloads.filter((m) => m.isOverloaded).length;
  const underAllocatedCount = memberWorkloads.filter((m) => m.isUnderAllocated).length;
  const balancedCount = memberWorkloads.filter((m) => m.isBalanced).length;

  const widget3Workload = {
    totalActiveAssignees: memberWorkloads.length,
    overloadedCount,
    underAllocatedCount,
    balancedCount,
    members: memberWorkloads
  };

  // -------------------------------------------------------------------------
  // WIDGET 4: Milestone Achievement Rate
  // -------------------------------------------------------------------------
  const scopedMilestones = await Milestone.find({
    projectId: { $in: scopedProjectIds },
    isDeleted: false
  })
    .select('_id name code status dueDate achievedAt projectId order')
    .populate('projectId', 'name code')
    .sort({ dueDate: 1 })
    .lean();

  const milestoneDistribution = {
    pending: 0,
    in_progress: 0,
    achieved: 0,
    missed: 0
  };

  scopedMilestones.forEach((m) => {
    if (milestoneDistribution[m.status] !== undefined) {
      milestoneDistribution[m.status]++;
    }
  });

  const onPaceMilestones = scopedMilestones.filter((m) => {
    if (m.status === 'achieved') return true;
    return m.dueDate && new Date(m.dueDate) >= now;
  }).length;

  const pacingScore =
    scopedMilestones.length > 0
      ? Math.round((onPaceMilestones / scopedMilestones.length) * 100)
      : null;
  // Past their date and not achieved, whatever their stored status says
  const overdueMilestones = scopedMilestones.filter(
    (m) => m.status !== 'achieved' && m.dueDate && new Date(m.dueDate) < now
  ).length;

  const fourteenDaysFromNow = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const upcomingMilestones = scopedMilestones
    .filter(
      (m) =>
        m.status !== 'achieved' &&
        m.dueDate &&
        new Date(m.dueDate) >= now &&
        new Date(m.dueDate) <= fourteenDaysFromNow
    )
    .slice(0, 5);

  const widget4Milestones = {
    totalMilestones: scopedMilestones.length,
    statusDistribution: milestoneDistribution,
    pacingScore,
    overdueMilestones,
    upcomingMilestones
  };

  // -------------------------------------------------------------------------
  // WIDGET 5: Priority Risk Radar
  // -------------------------------------------------------------------------
  const highRiskTasks = scopedTasks.filter(
    (t) => ['high', 'urgent'].includes(t.priority) && isOpen(t)
  );

  const twentyFourHours = 24 * 60 * 60 * 1000;
  const fortyEightHours = 48 * 60 * 60 * 1000;
  const sevenDays = 7 * 24 * 60 * 60 * 1000;

  const criticalTasks = [];
  const highProximityTasks = [];
  const upcomingRiskTasks = [];
  const overdueRiskTasks = [];

  highRiskTasks.forEach((t) => {
    if (!t.dueDate) return;
    const dueTime = new Date(t.dueDate).getTime();
    const diff = dueTime - now.getTime();

    if (diff < 0) {
      overdueRiskTasks.push(t);
    } else if (diff < twentyFourHours) {
      criticalTasks.push(t);
    } else if (diff < fortyEightHours) {
      highProximityTasks.push(t);
    } else if (diff <= sevenDays) {
      upcomingRiskTasks.push(t);
    }
  });

  // Sort risk categories by dueDate ascending so closest deadlines appear first
  const sortByDueDate = (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
  overdueRiskTasks.sort(sortByDueDate);
  criticalTasks.sort(sortByDueDate);
  highProximityTasks.sort(sortByDueDate);

  const widget5RiskRadar = {
    totalRiskTasks: highRiskTasks.length,
    criticalCount: criticalTasks.length,
    highRiskCount: highProximityTasks.length,
    upcomingCount: upcomingRiskTasks.length,
    overdueCount: overdueRiskTasks.length,
    topRiskItems: [...overdueRiskTasks, ...criticalTasks, ...highProximityTasks].slice(0, 6)
  };

  // -------------------------------------------------------------------------
  // WIDGET 6: Hours & Workload Estimation
  // -------------------------------------------------------------------------
  const totalEstimatedHours = Number(
    scopedTasks.reduce((sum, t) => sum + (t.estimatedHours || 0), 0).toFixed(1)
  );

  // STRICT INVARIANT: Only APPROVED, non-deleted timesheets represent actual logged work.
  // Draft and pending submitted timesheets must not inflate project progress or actual burn.
  const timesheetAgg = await Timesheet.aggregate([
    {
      $match: {
        projectId: { $in: scopedProjectIds },
        status: 'approved',
        isDeleted: false
      }
    },
    {
      $group: {
        _id: null,
        totalLoggedHours: { $sum: '$hours' },
        loggedInTimeframe: { $sum: { $cond: [{ $gte: ['$date', timeframeStartDate] }, '$hours', 0] } },
        billableHours: {
          $sum: { $cond: ['$isBillable', '$hours', 0] }
        },
        nonBillableHours: {
          $sum: { $cond: ['$isBillable', 0, '$hours'] }
        }
      }
    }
  ]);

  const totalLoggedHours = Number((timesheetAgg[0]?.totalLoggedHours || 0).toFixed(1));
  const billableHours = Number((timesheetAgg[0]?.billableHours || 0).toFixed(1));
  const nonBillableHours = Number((timesheetAgg[0]?.nonBillableHours || 0).toFixed(1));
  const loggedInTimeframe = Number((timesheetAgg[0]?.loggedInTimeframe || 0).toFixed(1));

  const utilizationRate =
    totalEstimatedHours > 0
      ? Number(((totalLoggedHours / totalEstimatedHours) * 100).toFixed(1))
      : 0;

  const varianceHours = Number((totalEstimatedHours - totalLoggedHours).toFixed(1));

  const widget6Hours = {
    totalEstimatedHours,
    totalLoggedHours,
    billableHours,
    nonBillableHours,
    loggedInTimeframe,
    utilizationRate,
    varianceHours
  };

  // Aggregate Executive Payload
  return {
    timeframe,
    health: widget1Health,
    velocity: widget2Velocity,
    workload: widget3Workload,
    milestones: widget4Milestones,
    riskRadar: widget5RiskRadar,
    hours: widget6Hours,
    projects: scopedProjects.map((p) => ({
      _id: p._id,
      name: p.name,
      code: p.code,
      status: p.status,
      progress: p.progress,
      startDate: p.startDate,
      endDate: p.endDate,
      // Budgets only for company-wide or department viewers, as on the project endpoints
      ...((scope === 'all' || scope === 'department' || isUserSuperAdmin(user)) && { budgetPaisa: p.budgetPaisa || 0 }),
      department: p.departmentId?.name || null,
      team: p.teamId?.name || null
    }))
  };
};
