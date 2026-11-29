/**
 * @file InstantiateProjectModal.jsx
 * @description Centered modal for spawning a new Project from a Project Template.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Auto-creates project charter, milestones with computed day offsets, and tasks with subtasks.
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  FolderKanban,
  Calendar,
  User,
  Building2,
  Users,
  Briefcase,
  Flag,
  Sparkles,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import { useInstantiateProjectMutation } from '../templatesApi.js';
import { useGetClientsQuery } from '../projectsApi.js';
import { useGetDepartmentsQuery } from '../../departments/departmentsApi.js';
import { useGetTeamsQuery } from '../teamsApi.js';
import { useGetUsersQuery } from '../../users/usersApi.js';
import { toast } from 'sonner';
import { useModalDismiss } from '../../../hooks/useModalDismiss.js';

export const InstantiateProjectModal = ({ isOpen, onClose, template }) => {
  useModalDismiss(isOpen, onClose);
  const [instantiateProject, { isLoading: isSpawning }] = useInstantiateProjectMutation();

  const { data: clientsData } = useGetClientsQuery({}, { skip: !isOpen });
  const { data: departmentsData } = useGetDepartmentsQuery({}, { skip: !isOpen });
  const { data: teamsData } = useGetTeamsQuery({}, { skip: !isOpen });
  const { data: usersData } = useGetUsersQuery({ limit: 100 }, { skip: !isOpen });

  const clients = clientsData?.data || [];
  const departments = departmentsData?.data || [];
  const teams = teamsData?.data || [];
  const users = usersData?.data || [];

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [clientId, setClientId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [priority, setPriority] = useState('medium');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (template && isOpen) {
      setName(`Project - ${template.name}`);
      setCode('');
      setPriority(template.projectData?.priority || 'medium');
      setDescription(template.description || '');
      setStartDate(new Date().toISOString().slice(0, 10));

      if (clients.length > 0 && !clientId) setClientId(clients[0]._id);
      if (departments.length > 0 && !departmentId) setDepartmentId(departments[0]._id);
      if (users.length > 0 && !managerId) setManagerId(users[0]._id);
    }
  }, [template, isOpen, clients.length, departments.length, users.length]);

  if (!isOpen || !template) return null;

  const milestonesCount = template.projectData?.milestones?.length || 0;
  const tasksCount = template.projectData?.tasks?.length || 0;
  const durationDays = template.projectData?.defaultDurationDays || 30;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Project name is required');
      return;
    }
    if (!clientId) {
      toast.error('Client is required');
      return;
    }
    if (!departmentId) {
      toast.error('Department is required');
      return;
    }
    if (!managerId) {
      toast.error('Project manager is required');
      return;
    }

    try {
      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase() || undefined,
        clientId,
        departmentId,
        teamId: teamId || undefined,
        managerId,
        startDate,
        priority,
        description: description.trim()
      };

      await instantiateProject({ id: template._id, ...payload }).unwrap();
      toast.success(`Project instantiated with ${milestonesCount} milestones and ${tasksCount} tasks!`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to instantiate project');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#0F111A] border border-[#1E2235] rounded-xl shadow-2xl text-slate-100 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E2235] bg-[#161926]/50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Start Project from Template
              </h2>
              <p className="text-xs text-slate-400">
                Template: <span className="text-emerald-400 font-medium">{template.name}</span> ({template.code})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 transition-colors rounded-lg hover:text-slate-100 hover:bg-[#1E2235]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Template Quick Stats Banner */}
        <div className="px-6 py-3 bg-[#090A0F] border-b border-[#1E2235] flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Calendar className="w-3.5 h-3.5 text-emerald-400" /> {durationDays} Days Duration
            </span>
            <span className="flex items-center gap-1.5 text-slate-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> {milestonesCount} Milestones
            </span>
            <span className="flex items-center gap-1.5 text-slate-300">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> {tasksCount} Tasks
            </span>
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono text-[11px]">
            Auto-Calculated Schedules
          </span>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Project Name <span className="text-emerald-400">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Project Code (Optional, auto-generated if blank)
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PRJ-2026-042"
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/50 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" /> Start Date <span className="text-emerald-400">*</span>
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-emerald-400" /> Client <span className="text-emerald-400">*</span>
              </label>
              <select
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                required
              >
                <option value="">Select Client...</option>
                {clients.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Department <span className="text-emerald-400">*</span>
              </label>
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                required
              >
                <option value="">Select Department...</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-400" /> Squad / Team (Optional)
              </label>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
              >
                <option value="">None / Assign Later</option>
                {teams.map((t) => (
                  <option key={t._id} value={t._id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-emerald-400" /> Project Manager <span className="text-emerald-400">*</span>
              </label>
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
                required
              >
                <option value="">Select Manager...</option>
                {users.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.firstName || u.name} {u.lastName || ''} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1.5">
                <Flag className="w-3.5 h-3.5 text-emerald-400" /> Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">Project Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 bg-[#090A0F] border border-[#1E2235] rounded-lg text-sm text-slate-100 focus:outline-none focus:border-emerald-500/50 resize-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1E2235]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSpawning}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSpawning}
              className="flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all shadow-lg shadow-emerald-950/40 disabled:opacity-50"
            >
              {isSpawning && <Loader2 className="w-4 h-4 animate-spin" />}
              Launch Project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default InstantiateProjectModal;
