/**
 * @file commentsApi.js
 * @description RTK Query API slice for Threaded Discussions, Comments, and Reactions.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-06)
 * - Cache Invalidation: 'Comments'
 */

import { baseApi } from '../../lib/baseApi.js';

export const commentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getComments: builder.query({
      query: (params = {}) => ({
        url: '/comments',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Comments', id: _id })),
              { type: 'Comments', id: 'LIST' }
            ]
          : [{ type: 'Comments', id: 'LIST' }]
    }),

    getCommentById: builder.query({
      query: (id) => `/comments/${id}`,
      providesTags: (result, error, id) => [{ type: 'Comments', id }]
    }),

    createComment: builder.mutation({
      query: (body) => ({
        url: '/comments',
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'Comments', id: 'LIST' }]
    }),

    updateComment: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/comments/${id}`,
        method: 'PUT',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Comments', id },
        { type: 'Comments', id: 'LIST' }
      ]
    }),

    deleteComment: builder.mutation({
      query: (id) => ({
        url: `/comments/${id}`,
        method: 'DELETE'
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Comments', id },
        { type: 'Comments', id: 'LIST' }
      ]
    }),

    toggleReaction: builder.mutation({
      query: ({ id, emoji }) => ({
        url: `/comments/${id}/reaction`,
        method: 'POST',
        body: { emoji }
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Comments', id },
        { type: 'Comments', id: 'LIST' }
      ]
    })
  })
});

export const {
  useGetCommentsQuery,
  useGetCommentByIdQuery,
  useCreateCommentMutation,
  useUpdateCommentMutation,
  useDeleteCommentMutation,
  useToggleReactionMutation
} = commentsApi;
