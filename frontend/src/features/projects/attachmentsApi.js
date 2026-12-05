/**
 * @file attachmentsApi.js
 * @description RTK Query API slice for 4-Level Unified Attachment Management & Versioning.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-05)
 * - Cache Invalidation: 'Attachments'
 */

import { baseApi } from '../../lib/baseApi.js';

const asObjectUrl = async (response) =>
  response.ok ? URL.createObjectURL(await response.blob()) : response.json().catch(() => ({ message: 'Could not open the file.' }));

export const attachmentsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAttachments: builder.query({
      query: (params = {}) => ({
        url: '/attachments',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Attachments', id: _id })),
              { type: 'Attachments', id: 'LIST' }
            ]
          : [{ type: 'Attachments', id: 'LIST' }]
    }),

    // Files are private: fetched with the session and handed out as a short-lived blob URL
    getAttachmentFileUrl: builder.query({
      query: (id) => ({ url: `/attachments/${id}/file`, responseHandler: asObjectUrl }),
      keepUnusedDataFor: 0
    }),

    getAttachmentById: builder.query({
      query: (id) => `/attachments/${id}`,
      providesTags: (result, error, id) => [{ type: 'Attachments', id }]
    }),

    uploadAttachment: builder.mutation({
      query: (formData) => ({
        url: '/attachments/upload',
        method: 'POST',
        body: formData
      }),
      invalidatesTags: [{ type: 'Attachments', id: 'LIST' }]
    }),

    uploadNewVersion: builder.mutation({
      query: ({ id, formData }) => ({
        url: `/attachments/${id}/version`,
        method: 'POST',
        body: formData
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Attachments', id },
        { type: 'Attachments', id: 'LIST' }
      ]
    }),

    deleteAttachment: builder.mutation({
      query: (id) => ({
        url: `/attachments/${id}`,
        method: 'DELETE'
      }),
      invalidatesTags: (result, error, id) => [
        { type: 'Attachments', id },
        { type: 'Attachments', id: 'LIST' }
      ]
    })
  })
});

export const {
  useGetAttachmentsQuery,
  useGetAttachmentByIdQuery,
  useLazyGetAttachmentFileUrlQuery,
  useUploadAttachmentMutation,
  useUploadNewVersionMutation,
  useDeleteAttachmentMutation
} = attachmentsApi;
