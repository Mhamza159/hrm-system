/**
 * @file performanceApi.js
 * @description RTK Query API slice for Module M19 Performance & Appraisal.
 * Cache tags: 'KpiTemplates', 'ReviewCycles', 'Reviews', 'PerformanceProgress'.
 * Every review write invalidates whole tag types (lists, details, progress,
 * analytics, peer inbox, history) so no screen goes stale after a decision.
 */

import { baseApi } from '../../lib/baseApi.js';

// Reviews feed cycle stats, progress, analytics and history, so refresh them together
const REVIEW_WRITE_TAGS = ['Reviews', 'ReviewCycles', 'PerformanceProgress'];
const CYCLE_WRITE_TAGS = ['ReviewCycles', 'Reviews', 'PerformanceProgress'];
const TEMPLATE_WRITE_TAGS = ['KpiTemplates'];

export const performanceApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // KPI templates
    getKpiTemplates: builder.query({
      query: (params = {}) => ({ url: '/performance/templates', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'KpiTemplates', id: _id })),
        { type: 'KpiTemplates', id: 'LIST' }
      ]
    }),
    getKpiTemplateById: builder.query({
      query: (id) => `/performance/templates/${id}`,
      providesTags: (result, error, id) => [{ type: 'KpiTemplates', id }]
    }),
    getTemplateCoverage: builder.query({
      query: () => '/performance/templates/coverage',
      providesTags: [{ type: 'KpiTemplates', id: 'COVERAGE' }]
    }),
    createKpiTemplate: builder.mutation({
      query: (body) => ({ url: '/performance/templates', method: 'POST', body }),
      invalidatesTags: TEMPLATE_WRITE_TAGS
    }),
    updateKpiTemplate: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/templates/${id}`, method: 'PUT', body }),
      invalidatesTags: TEMPLATE_WRITE_TAGS
    }),
    duplicateKpiTemplate: builder.mutation({
      query: (id) => ({ url: `/performance/templates/${id}/duplicate`, method: 'POST' }),
      invalidatesTags: TEMPLATE_WRITE_TAGS
    }),
    deleteKpiTemplate: builder.mutation({
      query: (id) => ({ url: `/performance/templates/${id}`, method: 'DELETE' }),
      invalidatesTags: TEMPLATE_WRITE_TAGS
    }),

    // Review cycles
    getReviewCycles: builder.query({
      query: (params = {}) => ({ url: '/performance/cycles', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'ReviewCycles', id: _id })),
        { type: 'ReviewCycles', id: 'LIST' }
      ]
    }),
    getReviewCycleById: builder.query({
      query: (id) => `/performance/cycles/${id}`,
      providesTags: (result, error, id) => [{ type: 'ReviewCycles', id }]
    }),
    createReviewCycle: builder.mutation({
      query: (body) => ({ url: '/performance/cycles', method: 'POST', body }),
      invalidatesTags: CYCLE_WRITE_TAGS
    }),
    updateReviewCycle: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/cycles/${id}`, method: 'PUT', body }),
      invalidatesTags: CYCLE_WRITE_TAGS
    }),
    deleteReviewCycle: builder.mutation({
      query: (id) => ({ url: `/performance/cycles/${id}`, method: 'DELETE' }),
      invalidatesTags: CYCLE_WRITE_TAGS
    }),
    launchReviewCycle: builder.mutation({
      query: (id) => ({ url: `/performance/cycles/${id}/launch`, method: 'POST' }),
      // Launch creates reviews and changes template usage counts
      invalidatesTags: [...CYCLE_WRITE_TAGS, 'KpiTemplates']
    }),
    updateCycleStatus: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/cycles/${id}/status`, method: 'PATCH', body }),
      invalidatesTags: CYCLE_WRITE_TAGS
    }),
    remindCycle: builder.mutation({
      query: (id) => ({ url: `/performance/cycles/${id}/remind`, method: 'POST' })
    }),
    getCycleProgress: builder.query({
      query: (cycleId) => `/performance/cycles/${cycleId}/progress`,
      providesTags: (result, error, cycleId) => [{ type: 'PerformanceProgress', id: cycleId }]
    }),
    getCycleAnalytics: builder.query({
      query: (cycleId) => `/performance/cycles/${cycleId}/analytics`,
      providesTags: (result, error, cycleId) => [{ type: 'PerformanceProgress', id: `ANALYTICS-${cycleId}` }]
    }),

    // Reviews
    getReviews: builder.query({
      query: (params = {}) => ({ url: '/performance/reviews', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'Reviews', id: _id })),
        { type: 'Reviews', id: 'LIST' }
      ]
    }),
    getReviewById: builder.query({
      query: (id) => `/performance/reviews/${id}`,
      providesTags: (result, error, id) => [{ type: 'Reviews', id }]
    }),
    updateGoals: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/reviews/${id}/goals`, method: 'PATCH', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),
    submitSelfReview: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/reviews/${id}/self`, method: 'PATCH', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),
    submitManagerReview: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/reviews/${id}/manager`, method: 'PATCH', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),
    finalizeReview: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/reviews/${id}/finalize`, method: 'PATCH', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),

    // 360 peer feedback
    requestPeerFeedback: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/performance/reviews/${id}/peer-request`, method: 'POST', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),
    getMyPeerRequests: builder.query({
      query: () => '/performance/peer-feedback/mine',
      providesTags: [{ type: 'Reviews', id: 'PEER-INBOX' }]
    }),
    submitPeerFeedback: builder.mutation({
      query: ({ requestId, ...body }) => ({ url: `/performance/peer-feedback/${requestId}`, method: 'POST', body }),
      invalidatesTags: REVIEW_WRITE_TAGS
    }),

    // History
    getEmployeePerformanceHistory: builder.query({
      query: (employeeId) => `/performance/employees/${employeeId}/history`,
      providesTags: (result, error, employeeId) => [{ type: 'Reviews', id: `EMP-${employeeId}` }]
    })
  })
});

export const {
  useGetKpiTemplatesQuery,
  useGetKpiTemplateByIdQuery,
  useGetTemplateCoverageQuery,
  useCreateKpiTemplateMutation,
  useUpdateKpiTemplateMutation,
  useDuplicateKpiTemplateMutation,
  useDeleteKpiTemplateMutation,
  useGetReviewCyclesQuery,
  useGetReviewCycleByIdQuery,
  useCreateReviewCycleMutation,
  useUpdateReviewCycleMutation,
  useDeleteReviewCycleMutation,
  useLaunchReviewCycleMutation,
  useUpdateCycleStatusMutation,
  useRemindCycleMutation,
  useGetCycleProgressQuery,
  useGetCycleAnalyticsQuery,
  useGetReviewsQuery,
  useGetReviewByIdQuery,
  useUpdateGoalsMutation,
  useSubmitSelfReviewMutation,
  useSubmitManagerReviewMutation,
  useFinalizeReviewMutation,
  useRequestPeerFeedbackMutation,
  useGetMyPeerRequestsQuery,
  useSubmitPeerFeedbackMutation,
  useGetEmployeePerformanceHistoryQuery
} = performanceApi;
