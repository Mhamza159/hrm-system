/**
 * @file ProjectMembersModal.jsx
 * @description Modal for assigning team members, project roles, and custom billing rates.
 *
 * SPECIFICATION:
 * - Module: M22 Projects & Timesheets (BUILD-GUIDE Section 23 · Row 22.2)
 */

import React, { useState, useEffect } from 'react';
import { Users, UserPlus, Trash2, Loader2 } from 'lucide-react';
import { useAssignProjectMembersMutation } from '../projectsApi.js';
import { useGetEmployeesQuery } from '../../employees/employeesApi.js';
import { toast } from 'sonner';
import { Dialog, Field, btn, inputCls } from '../../../components/common/kit.jsx';
import { Select } from '../../../components/common/Select.jsx';

export const ProjectMembersModal = ({ isOpen, onClose, project = null }) => {
  const [assignMembers, { isLoading }] = useAssignProjectMembersMutation();
  const { data: employeesRes } = useGetEmployeesQuery({ limit: 150 });
  const allEmployees = Array.isArray(employeesRes?.data?.items)
    ? employeesRes.data.items
    : Array.isArray(employeesRes?.data)
    ? employeesRes.data
    : [];

  const [membersList, setMembersList] = useState([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedRole, setSelectedRole] = useState('Developer');
  const [customRateRupees, setCustomRateRupees] = useState('');

  useEffect(() => {
    if (project?.members) {
      setMembersList(
        project.members.map((m) => ({
          employeeId: m.employeeId?._id || m.employeeId,
          name: m.employeeId?.name || 'Assigned Member',
          email: m.employeeId?.email || '',
          projectRole: m.projectRole || 'Developer',
          customHourlyRateRupees: m.customHourlyRatePaisa ? (m.customHourlyRatePaisa / 100).toString() : '0'
        }))
      );
    } else {
      setMembersList([]);
    }
    setSelectedEmpId('');
    setSelectedRole('Developer');
    setCustomRateRupees('');
  }, [project, isOpen]);

  const handleAddMember = () => {
    if (!selectedEmpId) {
      toast.error('Please select an employee to add to the team');
      return;
    }

    if (membersList.some((m) => m.employeeId === selectedEmpId)) {
      toast.error('This employee is already assigned to the project');
      return;
    }

    const empObj = allEmployees.find((e) => e._id === selectedEmpId);
    setMembersList([
      ...membersList,
      {
        employeeId: selectedEmpId,
        name: empObj?.name || 'Selected Employee',
        email: empObj?.email || '',
        projectRole: selectedRole,
        customHourlyRateRupees: customRateRupees || '0'
      }
    ]);

    setSelectedEmpId('');
    setSelectedRole('Developer');
    setCustomRateRupees('');
  };

  const handleRemoveMember = (empId) => {
    setMembersList(membersList.filter((m) => m.employeeId !== empId));
  };

  const handleSave = async () => {
    const payload = membersList.map((m) => ({
      employeeId: m.employeeId,
      projectRole: m.projectRole,
      customHourlyRatePaisa: Math.round(Number(m.customHourlyRateRupees || 0) * 100)
    }));

    try {
      await assignMembers({ id: project._id, members: payload }).unwrap();
      toast.success(`Assigned ${payload.length} member(s) to project "${project.code}"`);
      onClose();
    } catch (err) {
      toast.error(err?.data?.message || 'Failed to update project team');
    }
  };

  return (
    <Dialog width="max-w-4xl" height="h-[85vh]"
      open={isOpen && !!project}
      onClose={onClose}
      busy={isLoading}
      icon={Users}
      title={`Team: ${project?.name || ''}`}
      subtitle={`${project?.code || ''} · Only members on the team can log time to this project.`}
     
      footer={
        <>
          <button type="button" onClick={onClose} disabled={isLoading} className={btn.quiet}>
            Cancel
          </button>
          <button type="button" onClick={handleSave} disabled={isLoading} className={btn.primary}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            Save team
          </button>
        </>
      }
    >
      <div className="space-y-6">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1A3125] dark:bg-[#0A110D]">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <UserPlus className="h-4 w-4 text-[#00C471]" />
            Add a member
          </h3>
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <Field label="Employee" htmlFor="pm-employee">
                <Select id="pm-employee" value={selectedEmpId} onChange={(e) => setSelectedEmpId(e.target.value)} className={inputCls}>
                  <option value="">Select employee…</option>
                  {allEmployees.map((emp) => (
                    <option key={emp._id} value={emp._id}>
                      {emp.name} ({emp.designationId?.title || emp.employeeCode || emp.employeeId || 'Staff'})
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="sm:col-span-3">
              <Field label="Role" htmlFor="pm-role">
                <Select id="pm-role" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} className={inputCls}>
                  <option value="Developer">Developer</option>
                  <option value="Lead">Lead</option>
                  <option value="QA">QA</option>
                  <option value="Designer">Designer</option>
                  <option value="DevOps">DevOps</option>
                  <option value="Consultant">Consultant</option>
                </Select>
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Rate (PKR/hr)" htmlFor="pm-rate" optional>
                <input id="pm-rate" type="number" min="0" placeholder="0" value={customRateRupees} onChange={(e) => setCustomRateRupees(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <button type="button" onClick={handleAddMember} className={`${btn.primary} h-10 w-full`}>
                Add
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Leave the rate empty to use the project's standard rate.</p>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">On this project ({membersList.length})</h3>
          {membersList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-[#1A3125] dark:text-slate-400">
              No members yet. Add someone above.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#1A3125]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600 dark:border-[#1A3125] dark:bg-[#0A110D] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Member</th>
                    <th className="px-4 py-2.5 font-semibold">Role</th>
                    <th className="px-4 py-2.5 font-semibold">Rate</th>
                    <th className="px-4 py-2.5 text-right font-semibold">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1A3125]">
                  {membersList.map((m) => (
                    <tr key={m.employeeId} className="hover:bg-slate-50 dark:hover:bg-[#13221B]">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-white">{m.name}</div>
                        {m.email && <div className="text-xs text-slate-500 dark:text-slate-400">{m.email}</div>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-[#00C471]/15 dark:text-emerald-300">
                          {m.projectRole}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                        {Number(m.customHourlyRateRupees) > 0 ? (
                          <span className="font-medium text-slate-900 dark:text-white">PKR {Number(m.customHourlyRateRupees).toLocaleString()}/hr</span>
                        ) : (
                          'Standard rate'
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.employeeId)}
                          aria-label={`Remove ${m.name}`}
                          className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Dialog>
  );
};
