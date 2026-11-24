/**
 * @file TemplatesPage.jsx
 * @description Catalog and management console for reusable Project and Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Design: Elvara Emerald / Linear Dark Craft (#0B0F17, #111827, #1E293B, #10B981)
 */

import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Search,
  FolderKanban,
  CheckSquare,
  Sparkles,
  Calendar,
  Clock,
  MoreVertical,
  Play,
  Edit2,
  Trash2,
  Tag,
  Loader2,
  Users
} from 'lucide-react';
import {
  useGetTemplatesQuery,
  useDeleteTemplateMutation
} from '../templatesApi.js';
import { TemplateModal } from '../components/TemplateModal.jsx';
import { InstantiateProjectModal } from '../components/InstantiateProjectModal.jsx';
import { Can } from '../../../components/common/Can.jsx';
import { toast } from 'sonner';

export const TemplatesPage = () => {
  const [selectedType, setSelectedType] = useState('all'); // 'all' | 'project' | 'task'
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');

  const queryParams = {};
  if (selectedType !== 'all') queryParams.type = selectedType;
  if (selectedCategory !== 'All') queryParams.category = selectedCategory;
  if (search.trim()) queryParams.search = search.trim();

  const { data: templatesData, isLoading, refetch } = useGetTemplatesQuery(queryParams);
  const [deleteTemplate] = useDeleteTemplateMutation();

  const templates = templatesData?.data || [];

  // Modals state
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [instantiateTemplate, setInstantiateTemplate] = useState(null);

  const categories = [
    'All',
    'Software Development',
    'Design Sprint',
    'HR Onboarding',
    'Marketing',
    'Infrastructure',
    'General'
  ];

  const handleEdit = (tpl) => {
    setEditingTemplate(tpl);
    setIsTemplateModalOpen(true);
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete template "${name}"?`)) return;
    try {
      await deleteTemplate(id).unwrap();
      toast.success('Template deleted successfully');
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to delete template');
    }
  };

  return (
    <div className="min-h-screen bg-[#090A0F] text-slate-100 p-6 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#1E2235]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100">Project & Task Templates</h1>
              <p className="text-xs text-slate-400">
                Standardize charters, sprints, delivery pipelines, and task checklists
              </p>
            </div>
          </div>
        </div>

        <Can I="project.manage">
          <button
            onClick={() => {
              setEditingTemplate(null);
              setIsTemplateModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-emerald-950/40 transition-all cursor-pointer self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            Create Template
          </button>
        </Can>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Type Switcher Pills */}
        <div className="flex items-center gap-1.5 p-1 bg-[#0F111A] border border-[#1E2235] rounded-lg">
          <button
            onClick={() => setSelectedType('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              selectedType === 'all'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All Templates ({templates.length})
          </button>
          <button
            onClick={() => setSelectedType('project')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              selectedType === 'project'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" /> Project Charters
          </button>
          <button
            onClick={() => setSelectedType('task')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              selectedType === 'task'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" /> Task Checklists
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates, tags, codes..."
            className="w-full pl-9 pr-3 py-1.5 bg-[#0F111A] border border-[#1E2235] rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1 rounded-full whitespace-nowrap transition-all ${
              selectedCategory === cat
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-medium'
                : 'bg-[#0F111A] text-slate-400 hover:text-slate-200 border border-[#1E2235]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Templates Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin mr-2 text-emerald-400" />
          Loading organization templates...
        </div>
      ) : templates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 border border-dashed border-[#1E2235] rounded-xl bg-[#0F111A]/40 text-center">
          <Layers className="w-10 h-10 text-slate-600 mb-3" />
          <h3 className="text-sm font-semibold text-slate-300">No Templates Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mt-1">
            Create reusable project charters and checklist blueprints to accelerate execution.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {templates.map((tpl) => {
            const isProject = tpl.type === 'project';
            const milestonesCount = tpl.projectData?.milestones?.length || 0;
            const tasksCount = tpl.projectData?.tasks?.length || 0;
            const checklistCount =
              tpl.taskData?.checklist?.length || tpl.taskData?.subtasks?.length || 0;

            return (
              <div
                key={tpl._id}
                className="group flex flex-col justify-between p-5 bg-[#0F111A] border border-[#1E2235] rounded-xl hover:border-emerald-500/40 transition-all shadow-lg hover:shadow-emerald-950/20"
              >
                <div>
                  {/* Top Badges & Actions */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-medium border ${
                          isProject
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20'
                        }`}
                      >
                        {isProject ? <FolderKanban className="w-3 h-3" /> : <CheckSquare className="w-3 h-3" />}
                        {isProject ? 'Project' : 'Task'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {tpl.code}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <Can I="project.manage">
                        <button
                          onClick={() => handleEdit(tpl)}
                          className="p-1 text-slate-400 hover:text-slate-100 hover:bg-[#1E2235] rounded"
                          title="Edit Template"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(tpl._id, tpl.name)}
                          className="p-1 text-slate-400 hover:text-rose-400 hover:bg-[#1E2235] rounded"
                          title="Delete Template"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </Can>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <h3 className="text-sm font-semibold text-slate-100 group-hover:text-emerald-400 transition-colors">
                    {tpl.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                    {tpl.description || 'Standardized template for fast deployment.'}
                  </p>

                  {/* Content Metrics */}
                  <div className="mt-4 pt-3 border-t border-[#1E2235]/60 flex items-center justify-between text-[11px] text-slate-400">
                    {isProject ? (
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                          {tpl.projectData?.defaultDurationDays || 30}d
                        </span>
                        <span>•</span>
                        <span>{milestonesCount} Milestones</span>
                        <span>•</span>
                        <span>{tasksCount} Tasks</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-indigo-400" />
                          {tpl.taskData?.estimatedHours || 0}h
                        </span>
                        <span>•</span>
                        <span>{checklistCount} Checklist Items</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer */}
                <div className="mt-5 pt-3 border-t border-[#1E2235] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[#161926] text-slate-400 border border-[#1E2235]">
                      {tpl.category}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {tpl.usageCount || 0} used
                    </span>
                  </div>

                  {isProject ? (
                    <Can I="project.manage">
                      <button
                        onClick={() => setInstantiateTemplate(tpl)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-lg text-xs font-medium transition-all"
                      >
                        <Play className="w-3.5 h-3.5 fill-emerald-400" /> Use Template
                      </button>
                    </Can>
                  ) : (
                    <span className="text-[11px] text-slate-400 font-mono">
                      Checklist Available
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <TemplateModal
        isOpen={isTemplateModalOpen}
        onClose={() => {
          setIsTemplateModalOpen(false);
          setEditingTemplate(null);
        }}
        template={editingTemplate}
      />

      <InstantiateProjectModal
        isOpen={!!instantiateTemplate}
        onClose={() => setInstantiateTemplate(null)}
        template={instantiateTemplate}
      />
    </div>
  );
};

export default TemplatesPage;
