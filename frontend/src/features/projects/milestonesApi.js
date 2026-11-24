/**
 * @file milestonesApi.js
 * @description RTK Query API slice for Project Milestones and delivery stages.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-10)
 * - Cache Invalidation: 'Milestones', 'Projects'
 */

import { baseApi } from '../../lib/baseApi.js';

export const milestonesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMilestones: builder.query({
      query: (projectId) => `/projects/${projectId}/milestones`,
      providesTags: (result, error, projectId) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Milestones', id: _id })),
              { type: 'Milestones', id: `PROJECT_${projectId}` },
              { type: 'Milestones', id: 'LIST' }
            ]
          : [{ type: 'Milestones', id: 'LIST' }]
    }),

    getMilestoneById: builder.query({
      query: (id) => `/milestones/${id}`,
      providesTags: (result, error, id) => [{ type: 'Milestones', id }]
    }),

    createMilestone: builder.mutation({
      query: ({ projectId, ...body }) => ({
        url: `/projects/${projectId}/milestones`,
        method: 'POST',
        body
      }),
      invalidatesTags: (result, error, { projectId }) => [
        { type: 'Milestones', id: `PROJECT_${projectId}` },
        { type: 'Milestones', id: 'LIST' },
        { type: 'Projects', id: projectId },
        { type: 'Projects', id: 'LIST' }
      ]
    }),

    updateMilestone: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/milestones/${id}`,
        method: 'PUT',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Milestones', id },
        { type: 'Milestones', id: 'LIST' },
        { type: 'Projects', id: 'LIST' }
      ]
    }),

    deleteMilestone: builder.mutation({
      query: (id) => ({
        url: `/milestones/${id}`,
        method: 'DELETE'
      }),
      invalidatesTags: [
        { type: 'Milestones', id: 'LIST' },
        { type: 'Projects', id: 'LIST' }
      ]
    })
  })
});

export const {
  useGetMilestonesQuery,
  useGetMilestoneByIdQuery,
  useCreateMilestoneMutation,
  useUpdateMilestoneMutation,
  useDeleteMilestoneMutation
} = milestonesApi;
