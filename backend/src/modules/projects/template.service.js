/**
 * @file template.service.js
 * @description Business logic, instantiation engines, and audit services for Project & Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Layer: Service / Domain Logic
 */

import mongoose from 'mongoose';
import { Template } from '../../models/template.model.js';
import { Project } from '../../models/project.model.js';
import { Task } from '../../models/task.model.js';
import { Milestone } from '../../models/milestone.model.js';
import { Client } from '../../models/client.model.js';
import { Department } from '../../models/department.model.js';
import { Team } from '../../models/team.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { recordAuditLog } from '../../services/audit.service.js';
import { broadcastCacheInvalidation } from '../../services/socket.service.js';
import { generateProjectCode } from './project.service.js';
import { generateTaskCode } from './task.service.js';

// =========================================================================
// CODE GENERATOR HELPER
// =========================================================================

export const generateTemplateCode = async (type = 'project') => {
  const prefix = type === 'project' ? 'TPL-PRJ' : 'TPL-TSK';
  const count = await Template.countDocuments({
    code: new RegExp(`^${prefix}-\\d+`, 'i')
  });
  const seq = String(count + 1).padStart(3, '0');
  const code = `${prefix}-${seq}`;

  // Double check uniqueness
  const exists = await Template.findOne({ code });
  if (exists) {
    return `${prefix}-${Date.now().toString().slice(-4)}`;
  }
  return code;
};

// =========================================================================
// CRUD SERVICES
// =========================================================================

export const createTemplate = async ({ templateData, user, ipAddress, userAgent }) => {
  let templateCode = templateData.code ? templateData.code.trim().toUpperCase() : '';
  if (!templateCode) {
    templateCode = await generateTemplateCode(templateData.type || 'project');
  }

  const existingCode = await Template.findOne({ code: templateCode, isDeleted: false });
  if (existingCode) {
    throw new ApiError(409, `Template with code "${templateCode}" already exists`);
  }

  const template = await Template.create({
    ...templateData,
    code: templateCode,
    createdById: user._id
  });

  await recordAuditLog({
    action: 'PROJECT_TEMPLATE_CREATED',
    performedBy: user._id,
    targetModel: 'Template',
    targetId: template._id,
    ipAddress,
    userAgent,
    details: { code: template.code, name: template.name, type: template.type }
  });

  broadcastCacheInvalidation(['Templates'], {
    action: 'CREATE',
    templateId: template._id
  });

  return template;
};

export const getTemplates = async ({ query = {}, user }) => {
  const filter = { isDeleted: false };

  if (query.type) {
    filter.type = query.type;
  }
  if (query.category && query.category !== 'All') {
    filter.category = query.category;
  }
  if (query.scope) {
    filter.scope = query.scope;
  }
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true' || query.isActive === true;
  }
  if (query.search) {
    const searchRegex = new RegExp(query.search.trim(), 'i');
    filter.$or = [
      { name: searchRegex },
      { code: searchRegex },
      { description: searchRegex },
      { tags: searchRegex }
    ];
  }

  const templates = await Template.find(filter)
    .populate('createdById', 'name firstName lastName email')
    .populate('departmentId', 'name')
    .populate('teamId', 'name code')
    .sort({ usageCount: -1, createdAt: -1 });

  return templates;
};

export const getTemplateById = async ({ id, user }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid template ID format');
  }

  const template = await Template.findOne({ _id: id, isDeleted: false })
    .populate('createdById', 'name firstName lastName email')
    .populate('departmentId', 'name')
    .populate('teamId', 'name code');

  if (!template) {
    throw new ApiError(404, 'Template not found or has been deleted');
  }

  return template;
};

export const updateTemplate = async ({ id, updateData, user, ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid template ID format');
  }

  const template = await Template.findOne({ _id: id, isDeleted: false });
  if (!template) {
    throw new ApiError(404, 'Template not found or has been deleted');
  }

  if (updateData.code && updateData.code.toUpperCase() !== template.code) {
    const codeConflict = await Template.findOne({
      code: updateData.code.trim().toUpperCase(),
      _id: { $ne: id },
      isDeleted: false
    });
    if (codeConflict) {
      throw new ApiError(409, `Template code "${updateData.code}" is already in use`);
    }
    updateData.code = updateData.code.trim().toUpperCase();
  }

  Object.assign(template, updateData, { updatedById: user._id });
  await template.save();

  await recordAuditLog({
    action: 'PROJECT_TEMPLATE_UPDATED',
    performedBy: user._id,
    targetModel: 'Template',
    targetId: template._id,
    ipAddress,
    userAgent,
    details: { code: template.code, name: template.name }
  });

  broadcastCacheInvalidation(['Templates'], {
    action: 'UPDATE',
    templateId: template._id
  });

  return template;
};

export const deleteTemplate = async ({ id, user, ipAddress, userAgent }) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid template ID format');
  }

  const template = await Template.findOne({ _id: id, isDeleted: false });
  if (!template) {
    throw new ApiError(404, 'Template not found or has already been deleted');
  }

  template.isDeleted = true;
  await template.save();

  await recordAuditLog({
    action: 'PROJECT_TEMPLATE_DELETED',
    performedBy: user._id,
    targetModel: 'Template',
    targetId: template._id,
    ipAddress,
    userAgent,
    details: { code: template.code, name: template.name }
  });

  broadcastCacheInvalidation(['Templates'], {
    action: 'DELETE',
    templateId: template._id
  });

  return { message: 'Template successfully deleted' };
};

// =========================================================================
// INSTANTIATION ENGINES
// =========================================================================

/**
 * Spawns a complete Project charter from a project template:
 * - Calculates start and end dates from defaultDurationDays.
 * - Creates milestones with computed target due dates.
 * - Creates tasks with relative day offsets and subtasks linked to milestones.
 */
export const instantiateProjectFromTemplate = async ({
  templateId,
  projectInput,
  user,
  ipAddress,
  userAgent
}) => {
  if (!mongoose.isValidObjectId(templateId)) {
    throw new ApiError(400, 'Invalid template ID format');
  }

  const template = await Template.findOne({ _id: templateId, isDeleted: false });
  if (!template) {
    throw new ApiError(404, 'Template not found or has been deleted');
  }
  if (template.type !== 'project') {
    throw new ApiError(400, `Template "${template.name}" is a task template, not a project template`);
  }

  const [clientExists, departmentExists] = await Promise.all([
    Client.findOne({ _id: projectInput.clientId, isDeleted: false }),
    Department.findOne({ _id: projectInput.departmentId, isDeleted: false })
  ]);

  if (!clientExists) {
    throw new ApiError(404, 'Selected client does not exist or has been deleted');
  }
  if (!departmentExists) {
    throw new ApiError(404, 'Selected department does not exist or has been deleted');
  }

  const startDate = new Date(projectInput.startDate);
  if (isNaN(startDate.getTime())) {
    throw new ApiError(400, 'Invalid startDate provided');
  }

  const durationDays = template.projectData?.defaultDurationDays || 30;
  const endDate = new Date(startDate.getTime() + durationDays * 86400000);

  const projectCode = projectInput.code
    ? projectInput.code.trim().toUpperCase()
    : await generateProjectCode();

  // 1. Create Project
  const project = await Project.create({
    name: projectInput.name.trim(),
    code: projectCode,
    description: projectInput.description || template.description || '',
    clientId: projectInput.clientId,
    departmentId: projectInput.departmentId,
    teamId: projectInput.teamId || template.teamId || null,
    managerId: projectInput.managerId,
    priority: projectInput.priority || template.projectData?.priority || 'medium',
    startDate,
    endDate,
    status: 'planning',
    progress: 0,
    progressMode: 'auto',
    billingType: 'hourly',
    members: []
  });

  // 2. Instantiate Milestones
  const milestoneMap = new Map(); // milestoneName -> createdMilestone
  const templateMilestones = template.projectData?.milestones || [];
  const createdMilestones = [];

  for (let i = 0; i < templateMilestones.length; i++) {
    const tm = templateMilestones[i];
    const msDueDate = new Date(startDate.getTime() + (tm.dayOffset || 0) * 86400000);
    const msCode = `MLS-${project.code}-${String(i + 1).padStart(2, '0')}`;

    const milestone = await Milestone.create({
      name: tm.name,
      code: msCode,
      description: tm.description || '',
      projectId: project._id,
      dueDate: msDueDate,
      status: 'pending',
      order: i,
      progress: 0
    });

    milestoneMap.set(tm.name.toLowerCase().trim(), milestone._id);
    createdMilestones.push(milestone);
  }

  // 3. Instantiate Tasks
  const templateTasks = template.projectData?.tasks || [];
  const createdTasks = [];

  for (const tt of templateTasks) {
    const taskStartDate = new Date(startDate.getTime() + (tt.dayOffset || 0) * 86400000);
    const taskDueDate = new Date(taskStartDate.getTime() + (tt.durationDays || 7) * 86400000);
    const taskCode = await generateTaskCode(project._id);

    let milestoneId = null;
    if (tt.milestoneName) {
      milestoneId = milestoneMap.get(tt.milestoneName.toLowerCase().trim()) || null;
    }

    const subtasks = (tt.subtasks || []).map((st) => ({
      title: st.title,
      description: st.description || '',
      completed: false
    }));

    const task = await Task.create({
      title: tt.title,
      taskCode,
      description: tt.description || '',
      projectId: project._id,
      teamId: project.teamId,
      reporterId: user._id || project.managerId,
      priority: tt.priority || 'medium',
      status: 'todo',
      startDate: taskStartDate,
      dueDate: taskDueDate,
      estimatedHours: tt.estimatedHours || 0,
      milestoneId,
      subtasks,
      assignees: []
    });

    createdTasks.push(task);
  }

  // 4. Increment usage counter
  template.usageCount += 1;
  await template.save();

  await recordAuditLog({
    action: 'PROJECT_INSTANTIATED_FROM_TEMPLATE',
    performedBy: user._id,
    targetModel: 'Project',
    targetId: project._id,
    ipAddress,
    userAgent,
    details: {
      templateId: template._id,
      templateCode: template.code,
      projectCode: project.code,
      milestonesCount: createdMilestones.length,
      tasksCount: createdTasks.length
    }
  });

  broadcastCacheInvalidation(['Projects', 'Tasks', 'Milestones', 'Templates'], {
    action: 'INSTANTIATE_PROJECT',
    projectId: project._id
  });

  return {
    project,
    milestones: createdMilestones,
    tasks: createdTasks,
    template: { id: template._id, code: template.code, name: template.name }
  };
};

/**
 * Spawns an actionable Task from a task checklist template
 */
export const instantiateTaskFromTemplate = async ({
  templateId,
  taskInput,
  user,
  ipAddress,
  userAgent
}) => {
  if (!mongoose.isValidObjectId(templateId)) {
    throw new ApiError(400, 'Invalid template ID format');
  }

  const template = await Template.findOne({ _id: templateId, isDeleted: false });
  if (!template) {
    throw new ApiError(404, 'Template not found or has been deleted');
  }

  const project = await Project.findOne({ _id: taskInput.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Selected project does not exist or has been deleted');
  }

  const taskTitle = taskInput.title ? taskInput.title.trim() : template.name;
  const taskCode = await generateTaskCode(project._id);

  let subtasks = [];
  if (template.taskData?.subtasks && template.taskData.subtasks.length > 0) {
    subtasks = template.taskData.subtasks.map((st) => ({
      title: st.title,
      description: st.description || '',
      completed: false
    }));
  } else if (template.taskData?.checklist && template.taskData.checklist.length > 0) {
    subtasks = template.taskData.checklist.map((item) => ({
      title: item,
      description: '',
      completed: false
    }));
  }

  const startDate = taskInput.startDate ? new Date(taskInput.startDate) : new Date();
  const dueDate = taskInput.dueDate
    ? new Date(taskInput.dueDate)
    : new Date(startDate.getTime() + 7 * 86400000);

  const task = await Task.create({
    title: taskTitle,
    taskCode,
    description: template.description || '',
    projectId: project._id,
    teamId: taskInput.teamId || project.teamId,
    reporterId: user._id || project.managerId,
    milestoneId: taskInput.milestoneId || null,
    priority: taskInput.priority || template.taskData?.priority || 'medium',
    status: 'todo',
    startDate,
    dueDate,
    estimatedHours: template.taskData?.estimatedHours || 0,
    assignees: taskInput.assignees || [],
    subtasks
  });

  template.usageCount += 1;
  await template.save();

  await recordAuditLog({
    action: 'TASK_INSTANTIATED_FROM_TEMPLATE',
    performedBy: user._id,
    targetModel: 'Task',
    targetId: task._id,
    ipAddress,
    userAgent,
    details: {
      templateId: template._id,
      templateCode: template.code,
      taskCode: task.taskCode
    }
  });

  broadcastCacheInvalidation(['Tasks', 'Templates'], {
    action: 'INSTANTIATE_TASK',
    taskId: task._id
  });

  return task;
};

// =========================================================================
// SAVE AS TEMPLATE SHORTCUTS
// =========================================================================

export const saveProjectAsTemplate = async ({
  projectId,
  templateInput,
  user,
  ipAddress,
  userAgent
}) => {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new ApiError(400, 'Invalid project ID format');
  }

  const project = await Project.findOne({ _id: projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found or has been deleted');
  }

  const [milestones, tasks] = await Promise.all([
    Milestone.find({ projectId, isDeleted: false }).sort({ order: 1 }),
    Task.find({ projectId, isDeleted: false }).populate('milestoneId', 'name')
  ]);

  const baseDate = project.startDate || new Date();
  const baseTime = baseDate.getTime();

  // Convert milestones to relative day offset
  const templateMilestones = milestones.map((m) => {
    const msTime = m.dueDate ? new Date(m.dueDate).getTime() : baseTime;
    const dayOffset = Math.max(0, Math.round((msTime - baseTime) / 86400000));
    return {
      name: m.name,
      dayOffset,
      description: m.description || ''
    };
  });

  // Convert tasks to relative day offsets & duration
  const templateTasks = tasks.map((t) => {
    const tStart = t.startDate ? new Date(t.startDate).getTime() : baseTime;
    const tDue = t.dueDate ? new Date(t.dueDate).getTime() : tStart + 7 * 86400000;
    const dayOffset = Math.max(0, Math.round((tStart - baseTime) / 86400000));
    const durationDays = Math.max(1, Math.round((tDue - tStart) / 86400000));

    return {
      title: t.title,
      description: t.description || '',
      priority: t.priority || 'medium',
      dayOffset,
      durationDays,
      estimatedHours: t.estimatedHours || 0,
      milestoneName: t.milestoneId?.name || '',
      subtasks: (t.subtasks || []).map((st) => ({
        title: st.title,
        description: st.description || ''
      }))
    };
  });

  const durationDays = project.endDate
    ? Math.max(1, Math.round((new Date(project.endDate).getTime() - baseTime) / 86400000))
    : 30;

  const templateCode = await generateTemplateCode('project');

  const template = await Template.create({
    name: templateInput.name.trim(),
    code: templateCode,
    description: templateInput.description || project.description || '',
    type: 'project',
    category: templateInput.category || 'Software Development',
    scope: templateInput.scope || 'global',
    departmentId: templateInput.scope === 'department' ? project.departmentId : null,
    teamId: templateInput.scope === 'team' ? project.teamId : null,
    projectData: {
      defaultDurationDays: durationDays,
      priority: project.priority || 'medium',
      milestones: templateMilestones,
      tasks: templateTasks
    },
    createdById: user._id
  });

  await recordAuditLog({
    action: 'PROJECT_SAVED_AS_TEMPLATE',
    performedBy: user._id,
    targetModel: 'Template',
    targetId: template._id,
    ipAddress,
    userAgent,
    details: { projectId, templateCode: template.code }
  });

  broadcastCacheInvalidation(['Templates'], {
    action: 'CREATE',
    templateId: template._id
  });

  return template;
};

export const saveTaskAsTemplate = async ({
  taskId,
  templateInput,
  user,
  ipAddress,
  userAgent
}) => {
  if (!mongoose.isValidObjectId(taskId)) {
    throw new ApiError(400, 'Invalid task ID format');
  }

  const task = await Task.findOne({ _id: taskId, isDeleted: false });
  if (!task) {
    throw new ApiError(404, 'Task not found or has been deleted');
  }

  const templateCode = await generateTemplateCode('task');

  const subtasks = (task.subtasks || []).map((st) => ({
    title: st.title,
    description: st.description || ''
  }));

  const template = await Template.create({
    name: templateInput.name.trim(),
    code: templateCode,
    description: templateInput.description || task.description || '',
    type: 'task',
    category: templateInput.category || 'General',
    scope: templateInput.scope || 'global',
    taskData: {
      priority: task.priority || 'medium',
      estimatedHours: task.estimatedHours || 0,
      subtasks,
      checklist: subtasks.map((st) => st.title)
    },
    createdById: user._id
  });

  await recordAuditLog({
    action: 'TASK_SAVED_AS_TEMPLATE',
    performedBy: user._id,
    targetModel: 'Template',
    targetId: template._id,
    ipAddress,
    userAgent,
    details: { taskId, templateCode: template.code }
  });

  broadcastCacheInvalidation(['Templates'], {
    action: 'CREATE',
    templateId: template._id
  });

  return template;
};
