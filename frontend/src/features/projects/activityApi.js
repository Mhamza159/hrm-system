/**
 * @file activityApi.js
 * @description RTK Query API slice for Project, Task, and Team Activity Audit Streams.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-07)
 */

import { baseApi } from '../../lib/baseApi.js';

export const activityApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProjectActivities: builder.query({
      query: ({ id, ...params }) => ({
        url: `/projects/${id}/activities`,
        params
      }),
      providesTags: (result, error, { id }) => [
        { type: 'Activities', id: `PROJECT_${id}` },
        { type: 'Activities', id: 'LIST' }
      ]
    }),

    getTaskActivities: builder.query({
      query: ({ id, ...params }) => ({
        url: `/tasks/${id}/activities`,
        params
      }),
      providesTags: (result, error, { id }) => [
        { type: 'Activities', id: `TASK_${id}` },
        { type: 'Activities', id: 'LIST' }
      ]
    }),

    getTeamActivities: builder.query({
      query: ({ id, ...params }) => ({
        url: `/teams/${id}/activities`,
        params
      }),
      providesTags: (result, error, { id }) => [
        { type: 'Activities', id: `TEAM_${id}` },
        { type: 'Activities', id: 'LIST' }
      ]
    })
  })
});

export const {
  useGetProjectActivitiesQuery,
  useGetTaskActivitiesQuery,
  useGetTeamActivitiesQuery
} = activityApi;
