/**
 * @file attritionApi.js
 * @description RTK Query endpoints for Attrition Prediction (M17). Backend: /api/v1/attrition (PBAC scoped).
 * Tags: AttritionScore (scores, insight, actions per employee), AttritionAnalytics (summary, departments,
 * trends, backtest, model, actions list).
 */

import { baseApi } from '../../lib/baseApi.js';

const ANALYTICS = ['SUMMARY', 'DEPARTMENTS', 'TRENDS', 'ACTIONS', 'BACKTEST'].map((id) => ({ type: 'AttritionAnalytics', id }));

export const attritionApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAttritionSummary: builder.query({
      query: () => '/attrition/summary',
      transformResponse: (r) => r.data,
      providesTags: [{ type: 'AttritionAnalytics', id: 'SUMMARY' }]
    }),

    getAttritionScores: builder.query({
      query: (params) => ({ url: '/attrition/scores', params }),
      providesTags: (result) => [
        ...(result?.data || []).map(({ _id }) => ({ type: 'AttritionScore', id: _id })),
        { type: 'AttritionScore', id: 'LIST' }
      ]
    }),

    /** id: score id or employee id */
    getAttritionScoreById: builder.query({
      query: (id) => `/attrition/scores/${id}`,
      transformResponse: (r) => r.data,
      providesTags: (result, error, id) => [{ type: 'AttritionScore', id }, { type: 'AttritionScore', id: result?._id }]
    }),

    getAttritionInsight: builder.query({
      query: (id) => `/attrition/scores/${id}/insight`,
      transformResponse: (r) => r.data,
      providesTags: (result, error, id) => [{ type: 'AttritionScore', id: `INSIGHT_${id}` }]
    }),

    regenerateAttritionInsight: builder.mutation({
      query: (id) => ({ url: `/attrition/scores/${id}/insight`, method: 'POST' }),
      transformResponse: (r) => r.data,
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(attritionApi.util.upsertQueryData('getAttritionInsight', id, data));
        } catch {
          /* error toast handled by the caller */
        }
      }
    }),

    getDepartmentRiskAnalytics: builder.query({
      query: () => '/attrition/departments',
      transformResponse: (r) => r.data,
      providesTags: [{ type: 'AttritionAnalytics', id: 'DEPARTMENTS' }]
    }),

    /** params: { employeeId?, departmentId?, weeks? } */
    getAttritionTrends: builder.query({
      query: (params) => ({ url: '/attrition/trends', params }),
      transformResponse: (r) => r.data,
      providesTags: [{ type: 'AttritionAnalytics', id: 'TRENDS' }]
    }),

    recalculateAttritionScores: builder.mutation({
      query: () => ({ url: '/attrition/calculate', method: 'POST' }),
      transformResponse: (r) => r.data,
      invalidatesTags: [{ type: 'AttritionScore', id: 'LIST' }, 'AttritionScore', ...ANALYTICS]
    }),

    /** params: { status?, ownerId?, overdue?, employeeId?, page?, limit? } */
    getRetentionActions: builder.query({
      query: (params) => ({ url: '/attrition/actions', params }),
      providesTags: [{ type: 'AttritionAnalytics', id: 'ACTIONS' }]
    }),

    /** { id (score id), type, note, ownerId?, dueDate?, source? } */
    createRetentionAction: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/attrition/scores/${id}/actions`, method: 'POST', body }),
      transformResponse: (r) => r.data,
      invalidatesTags: (result, error, { id }) => [{ type: 'AttritionScore', id }, { type: 'AttritionScore', id: 'LIST' }, ...ANALYTICS]
    }),

    /** { id (action id), status?, outcome?, dueDate?, ownerId?, note? } */
    updateRetentionAction: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/attrition/actions/${id}`, method: 'PATCH', body }),
      transformResponse: (r) => r.data,
      invalidatesTags: ['AttritionScore', ...ANALYTICS]
    }),

    getActionOwners: builder.query({
      query: () => '/attrition/owners',
      transformResponse: (r) => r.data
    }),

    getAttritionModel: builder.query({
      query: () => '/attrition/model',
      transformResponse: (r) => r.data,
      providesTags: [{ type: 'AttritionAnalytics', id: 'MODEL' }]
    }),

    updateAttritionModel: builder.mutation({
      query: (body) => ({ url: '/attrition/model', method: 'PUT', body }),
      transformResponse: (r) => r.data,
      invalidatesTags: [{ type: 'AttritionAnalytics', id: 'MODEL' }]
    }),

    getAttritionBacktest: builder.query({
      query: () => '/attrition/backtest',
      transformResponse: (r) => r.data,
      providesTags: [{ type: 'AttritionAnalytics', id: 'BACKTEST' }]
    })
  })
});

export const {
  useGetAttritionSummaryQuery,
  useGetAttritionScoresQuery,
  useGetAttritionScoreByIdQuery,
  useGetAttritionInsightQuery,
  useRegenerateAttritionInsightMutation,
  useGetDepartmentRiskAnalyticsQuery,
  useGetAttritionTrendsQuery,
  useRecalculateAttritionScoresMutation,
  useGetRetentionActionsQuery,
  useCreateRetentionActionMutation,
  useUpdateRetentionActionMutation,
  useGetActionOwnersQuery,
  useGetAttritionModelQuery,
  useUpdateAttritionModelMutation,
  useGetAttritionBacktestQuery
} = attritionApi;
