/**
 * @file onboardingApi.js
 * @description RTK Query slice for the employee lifecycle (M18): templates, onboarding, my tasks,
 * resignations, exit clearance, exit interviews and the lifecycle overview.
 * Lifecycle records feed each other (a decision opens a clearance, a task moves the overview), so
 * every write refreshes the whole lifecycle tag set.
 */

import { baseApi } from '../../lib/baseApi.js';

const LIFECYCLE_TAGS = ['Checklists', 'ChecklistTasks', 'Resignations', 'ExitInterviews', 'ChecklistTemplates'];

export const onboardingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // Overview
    getLifecycleOverview: builder.query({
      query: () => '/onboarding/overview',
      providesTags: [{ type: 'Checklists', id: 'OVERVIEW' }]
    }),

    // Templates
    getChecklistTemplates: builder.query({
      query: (params = {}) => ({ url: '/onboarding/templates', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'ChecklistTemplates', id: _id })),
        { type: 'ChecklistTemplates', id: 'LIST' }
      ]
    }),
    getChecklistTemplateById: builder.query({
      query: (id) => `/onboarding/templates/${id}`,
      providesTags: (result, error, id) => [{ type: 'ChecklistTemplates', id }]
    }),
    createChecklistTemplate: builder.mutation({
      query: (body) => ({ url: '/onboarding/templates', method: 'POST', body }),
      invalidatesTags: ['ChecklistTemplates']
    }),
    updateChecklistTemplate: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/onboarding/templates/${id}`, method: 'PUT', body }),
      invalidatesTags: ['ChecklistTemplates']
    }),
    duplicateChecklistTemplate: builder.mutation({
      query: (id) => ({ url: `/onboarding/templates/${id}/duplicate`, method: 'POST' }),
      invalidatesTags: ['ChecklistTemplates']
    }),
    deleteChecklistTemplate: builder.mutation({
      query: (id) => ({ url: `/onboarding/templates/${id}`, method: 'DELETE' }),
      invalidatesTags: ['ChecklistTemplates']
    }),

    // Onboarding checklists
    getOnboardings: builder.query({
      query: (params = {}) => ({ url: '/onboarding', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'Checklists', id: _id })),
        { type: 'Checklists', id: 'LIST' }
      ]
    }),
    getOnboardingById: builder.query({
      query: (id) => `/onboarding/${id}`,
      providesTags: (result, error, id) => [{ type: 'Checklists', id }]
    }),
    resendWelcomeEmail: builder.mutation({
      query: (id) => ({ url: `/onboarding/${id}/welcome-email`, method: 'POST' })
    }),
    /** kind: 'onboarding' | 'offboarding' picks the router the checklist belongs to */
    addChecklistTask: builder.mutation({
      query: ({ id, kind = 'onboarding', ...body }) => ({ url: `/${kind}/${id}/tasks`, method: 'POST', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    cancelChecklist: builder.mutation({
      query: ({ id, kind = 'onboarding', reason }) => ({ url: `/${kind}/${id}/cancel`, method: 'PATCH', body: { reason } }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    remindChecklist: builder.mutation({
      query: ({ id, kind = 'onboarding' }) => ({ url: `/${kind}/${id}/remind`, method: 'POST' })
    }),

    // Tasks
    getMyTasks: builder.query({
      query: () => '/onboarding/tasks/my',
      providesTags: [{ type: 'ChecklistTasks', id: 'MY_LIST' }]
    }),
    completeTask: builder.mutation({
      query: ({ taskId, ...body }) => ({ url: `/onboarding/tasks/${taskId}/complete`, method: 'PATCH', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    reopenTask: builder.mutation({
      query: (taskId) => ({ url: `/onboarding/tasks/${taskId}/reopen`, method: 'PATCH' }),
      invalidatesTags: LIFECYCLE_TAGS
    }),

    // Resignations
    getMyResignation: builder.query({
      query: () => '/resignations/my',
      providesTags: [{ type: 'Resignations', id: 'MY' }]
    }),
    getResignations: builder.query({
      query: (params = {}) => ({ url: '/resignations', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'Resignations', id: _id })),
        { type: 'Resignations', id: 'LIST' }
      ]
    }),
    submitResignation: builder.mutation({
      query: (body) => ({ url: '/resignations', method: 'POST', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    withdrawResignation: builder.mutation({
      query: (id) => ({ url: `/resignations/${id}/withdraw`, method: 'PATCH' }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    decideResignation: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/resignations/${id}/decide`, method: 'PATCH', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),

    // Exit clearance
    getOffboardings: builder.query({
      query: (params = {}) => ({ url: '/offboarding', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'Checklists', id: _id })),
        { type: 'Checklists', id: 'OFFBOARD_LIST' }
      ]
    }),
    getOffboardingById: builder.query({
      query: (id) => `/offboarding/${id}`,
      providesTags: (result, error, id) => [{ type: 'Checklists', id }]
    }),
    signoffExitClearance: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/offboarding/${id}/clear`, method: 'POST', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    getSettlementSummary: builder.query({
      query: (id) => `/offboarding/${id}/settlement-summary`,
      providesTags: (result, error, id) => [{ type: 'Checklists', id: `SETTLE-${id}` }]
    }),
    triggerDeactivation: builder.mutation({
      query: () => ({ url: '/offboarding/trigger-deactivation', method: 'POST' }),
      invalidatesTags: LIFECYCLE_TAGS
    }),

    // Exit interviews
    submitExitInterview: builder.mutation({
      query: (body) => ({ url: '/exit-interviews', method: 'POST', body }),
      invalidatesTags: LIFECYCLE_TAGS
    }),
    getExitInterview: builder.query({
      query: (resignationId) => `/exit-interviews/${resignationId}`,
      providesTags: (result, error, resignationId) => [{ type: 'ExitInterviews', id: resignationId }]
    })
  })
});

/**
 * Downloads an experience or relieving letter with the caller's token (a plain link has none).
 * @returns {Promise<void>} rejects with the server's message
 */
export async function downloadServiceLetter({ employeeId, type, accessToken, fileName }) {
  const res = await fetch(`/api/v1/employees/${employeeId}/letters/${type}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    credentials: 'include'
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Download failed (${res.status})`);
  }
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: fileName || `${type}_letter.pdf` }).click();
  URL.revokeObjectURL(url);
}

export const {
  useGetLifecycleOverviewQuery,
  useGetChecklistTemplatesQuery,
  useGetChecklistTemplateByIdQuery,
  useCreateChecklistTemplateMutation,
  useUpdateChecklistTemplateMutation,
  useDuplicateChecklistTemplateMutation,
  useDeleteChecklistTemplateMutation,
  useGetOnboardingsQuery,
  useGetOnboardingByIdQuery,
  useResendWelcomeEmailMutation,
  useAddChecklistTaskMutation,
  useCancelChecklistMutation,
  useRemindChecklistMutation,
  useGetMyTasksQuery,
  useCompleteTaskMutation,
  useReopenTaskMutation,
  useGetMyResignationQuery,
  useGetResignationsQuery,
  useSubmitResignationMutation,
  useWithdrawResignationMutation,
  useDecideResignationMutation,
  useGetOffboardingsQuery,
  useGetOffboardingByIdQuery,
  useSignoffExitClearanceMutation,
  useGetSettlementSummaryQuery,
  useTriggerDeactivationMutation,
  useSubmitExitInterviewMutation,
  useGetExitInterviewQuery
} = onboardingApi;
