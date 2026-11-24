/**
 * @file templatesApi.js
 * @description RTK Query slice for Project & Task Templates.
 * 
 * SPECIFICATION:
 * - Module: M22 Projects & Teams (Plan 42-11: Reusable Project & Task Templates Infrastructure)
 * - Cache Invalidation: 'Templates', 'Projects', 'Tasks', 'Milestones'
 */

import { baseApi } from '../../lib/baseApi.js';

export const templatesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getTemplates: builder.query({
      query: (params = {}) => ({
        url: '/projects/templates',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Templates', id: _id })),
              { type: 'Templates', id: 'LIST' }
            ]
          : [{ type: 'Templates', id: 'LIST' }]
    }),

    getTemplateById: builder.query({
      query: (id) => `/projects/templates/${id}`,
      providesTags: (result, error, id) => [{ type: 'Templates', id }]
    }),

    createTemplate: builder.mutation({
      query: (body) => ({
        url: '/projects/templates',
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'Templates', id: 'LIST' }]
    }),

    updateTemplate: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/projects/templates/${id}`,
        method: 'PUT',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Templates', id },
        { type: 'Templates', id: 'LIST' }
      ]
    }),

    deleteTemplate: builder.mutation({
      query: (id) => ({
        url: `/projects/templates/${id}`,
        method: 'DELETE'
      }),
      invalidatesTags: [{ type: 'Templates', id: 'LIST' }]
    }),

    instantiateProject: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/projects/templates/${id}/instantiate-project`,
        method: 'POST',
        body
      }),
      invalidatesTags: [
        { type: 'Templates', id: 'LIST' },
        { type: 'Projects', id: 'LIST' },
        { type: 'Tasks', id: 'LIST' },
        { type: 'Milestones', id: 'LIST' }
      ]
    }),

    instantiateTask: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/projects/templates/${id}/instantiate-task`,
        method: 'POST',
        body
      }),
      invalidatesTags: [
        { type: 'Templates', id: 'LIST' },
        { type: 'Tasks', id: 'LIST' }
      ]
    }),

    saveProjectAsTemplate: builder.mutation({
      query: ({ projectId, ...body }) => ({
        url: `/projects/templates/from-project/${projectId}`,
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'Templates', id: 'LIST' }]
    }),

    saveTaskAsTemplate: builder.mutation({
      query: ({ taskId, ...body }) => ({
        url: `/projects/templates/from-task/${taskId}`,
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'Templates', id: 'LIST' }]
    })
  })
});

export const {
  useGetTemplatesQuery,
  useGetTemplateByIdQuery,
  useCreateTemplateMutation,
  useUpdateTemplateMutation,
  useDeleteTemplateMutation,
  useInstantiateProjectMutation,
  useInstantiateTaskMutation,
  useSaveProjectAsTemplateMutation,
  useSaveTaskAsTemplateMutation
} = templatesApi;
