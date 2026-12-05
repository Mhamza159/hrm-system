/**
 * @file teamsApi.js
 * @description RTK Query Endpoints for Team Management Module.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (BUILD-GUIDE Section 23 · Phase 42)
 * - Layer: Frontend API Service (RTK Query)
 */

import { baseApi } from '../../lib/baseApi.js';

export const teamsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getTeams: builder.query({
      query: (params = {}) => ({
        url: '/teams',
        method: 'GET',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Team', id: _id })),
              { type: 'Team', id: 'LIST' }
            ]
          : [{ type: 'Team', id: 'LIST' }]
    }),

    getTeamById: builder.query({
      query: (id) => ({
        url: `/teams/${id}`,
        method: 'GET'
      }),
      providesTags: (result, error, id) => [{ type: 'Team', id }]
    }),

    getTeamDashboard: builder.query({
      query: (id) => ({
        url: `/teams/${id}/dashboard`,
        method: 'GET'
      }),
      providesTags: (result, error, id) => [{ type: 'Team', id: `DASHBOARD_${id}` }]
    }),

    getMyTeams: builder.query({
      query: () => ({
        url: '/teams/my-teams',
        method: 'GET'
      }),
      providesTags: [{ type: 'Team', id: 'MY_TEAMS' }]
    }),

    getMyTeamOverview: builder.query({
      query: () => ({
        url: '/teams/my-overview',
        method: 'GET'
      }),
      providesTags: [
        { type: 'Team', id: 'MY_OVERVIEW' },
        { type: 'Team', id: 'MY_TEAMS' }
      ]
    }),

    getMyTeamTasks: builder.query({
      query: (teamId) => ({
        url: `/teams/${teamId}/my-team-tasks`,
        method: 'GET'
      }),
      providesTags: (result, error, teamId) => [{ type: 'Team', id: `TASKS_${teamId}` }]
    }),

    createTeam: builder.mutation({
      query: (body) => ({
        url: '/teams',
        method: 'POST',
        body
      }),
      invalidatesTags: [
        { type: 'Team', id: 'LIST' },
        { type: 'Team', id: 'MY_TEAMS' },
        { type: 'Projects', id: 'LIST' }
      ]
    }),

    updateTeam: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/teams/${id}`,
        method: 'PATCH',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Team', id },
        { type: 'Team', id: 'LIST' },
        { type: 'Team', id: 'MY_TEAMS' },
        { type: 'Team', id: `DASHBOARD_${id}` }
      ]
    }),

    manageTeamMembership: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/teams/${id}/membership`,
        method: 'POST',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Team', id },
        { type: 'Team', id: 'LIST' },
        { type: 'Team', id: 'MY_TEAMS' },
        { type: 'Team', id: `DASHBOARD_${id}` }
      ]
    }),

    archiveTeam: builder.mutation({
      query: ({ id, reason }) => ({
        url: `/teams/${id}/archive`,
        method: 'PATCH',
        body: { reason }
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Team', id },
        { type: 'Team', id: 'LIST' },
        { type: 'Team', id: 'MY_TEAMS' },
        { type: 'Team', id: `DASHBOARD_${id}` }
      ]
    }),

    restoreTeam: builder.mutation({
      query: ({ id }) => ({
        url: `/teams/${id}/restore`,
        method: 'PATCH'
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Team', id },
        { type: 'Team', id: 'LIST' },
        { type: 'Team', id: 'MY_TEAMS' },
        { type: 'Team', id: `DASHBOARD_${id}` }
      ]
    })
  })
});

export const {
  useGetTeamsQuery,
  useGetTeamByIdQuery,
  useGetTeamDashboardQuery,
  useGetMyTeamsQuery,
  useGetMyTeamOverviewQuery,
  useGetMyTeamTasksQuery,
  useCreateTeamMutation,
  useUpdateTeamMutation,
  useManageTeamMembershipMutation,
  useArchiveTeamMutation,
  useRestoreTeamMutation
} = teamsApi;
