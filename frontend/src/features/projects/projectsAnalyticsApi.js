/**
 * @file projectsAnalyticsApi.js
 * @description RTK Query slice for Executive 6-Widget Dashboard & Data Exchange.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42 Plan 42-12)
 * - Layer: API Client Layer (RTK Query)
 */

import { baseApi } from '../../lib/baseApi.js';

export const projectsAnalyticsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProjectsDashboard: builder.query({
      query: (params = {}) => ({
        url: '/projects/analytics/dashboard',
        params
      }),
      providesTags: [{ type: 'ProjectsDashboard', id: 'SUMMARY' }]
    }),

    importProjects: builder.mutation({
      query: (formData) => ({
        url: '/projects/import',
        method: 'POST',
        body: formData
      }),
      invalidatesTags: [
        { type: 'Projects', id: 'LIST' },
        { type: 'ProjectsDashboard', id: 'SUMMARY' }
      ]
    }),

    importTasks: builder.mutation({
      query: (formData) => ({
        url: '/tasks/import',
        method: 'POST',
        body: formData
      }),
      invalidatesTags: [
        { type: 'Tasks', id: 'LIST' },
        { type: 'ProjectsDashboard', id: 'SUMMARY' }
      ]
    })
  })
});

export const {
  useGetProjectsDashboardQuery,
  useImportProjectsMutation,
  useImportTasksMutation
} = projectsAnalyticsApi;
