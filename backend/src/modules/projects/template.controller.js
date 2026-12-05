/**
 * @file template.controller.js
 * @description Controller endpoints for Project & Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Layer: HTTP Controller Layer
 */

import * as templateService from './template.service.js';

export const createTemplateHandler = async (req, res, next) => {
  try {
    const template = await templateService.createTemplate({
      templateData: req.body,
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Template created successfully',
      data: template
    });
  } catch (error) {
    next(error);
  }
};

export const getTemplatesHandler = async (req, res, next) => {
  try {
    const templates = await templateService.getTemplates({
      query: req.query,
      scope: req.permissionScope || 'all',
      user: req.user
    });
    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: 'Templates retrieved successfully',
      data: templates
    });
  } catch (error) {
    next(error);
  }
};

export const getTemplateByIdHandler = async (req, res, next) => {
  try {
    const template = await templateService.getTemplateById({
      id: req.params.id,
      user: req.user
    });
    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: 'Template retrieved successfully',
      data: template
    });
  } catch (error) {
    next(error);
  }
};

export const updateTemplateHandler = async (req, res, next) => {
  try {
    const template = await templateService.updateTemplate({
      id: req.params.id,
      updateData: req.body,
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: 'Template updated successfully',
      data: template
    });
  } catch (error) {
    next(error);
  }
};

export const deleteTemplateHandler = async (req, res, next) => {
  try {
    const result = await templateService.deleteTemplate({
      id: req.params.id,
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: result.message,
      data: null
    });
  } catch (error) {
    next(error);
  }
};

export const instantiateProjectHandler = async (req, res, next) => {
  try {
    const result = await templateService.instantiateProjectFromTemplate({
      templateId: req.params.id,
      projectInput: req.body,
      scope: req.permissionScope || 'all',
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Project successfully instantiated from template',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

export const instantiateTaskHandler = async (req, res, next) => {
  try {
    const task = await templateService.instantiateTaskFromTemplate({
      templateId: req.params.id,
      taskInput: req.body,
      scope: req.permissionScope || 'all',
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Task successfully instantiated from template',
      data: task
    });
  } catch (error) {
    next(error);
  }
};

export const saveProjectAsTemplateHandler = async (req, res, next) => {
  try {
    const template = await templateService.saveProjectAsTemplate({
      projectId: req.params.projectId,
      templateInput: req.body,
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Project successfully saved as template',
      data: template
    });
  } catch (error) {
    next(error);
  }
};

export const saveTaskAsTemplateHandler = async (req, res, next) => {
  try {
    const template = await templateService.saveTaskAsTemplate({
      taskId: req.params.taskId,
      templateInput: req.body,
      user: req.user,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Task successfully saved as template',
      data: template
    });
  } catch (error) {
    next(error);
  }
};
