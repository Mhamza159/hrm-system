/**
 * @file assetApi.js
 * @description RTK Query Endpoints for Module M23 Asset Management.
 * 
 * SPECIFICATION:
 * - Module: M23 Asset Management (BUILD-GUIDE Section 20 · Rows 23.1 to 23.6)
 * - Cache tags: 'Assets', 'Asset', 'AssetRequests'
 */

import { baseApi } from '../../lib/baseApi.js';

export const assetApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // 23.1: Get paginated assets list
    getAssets: builder.query({
      query: (params = {}) => ({
        url: '/assets',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'Asset', id: _id })),
              { type: 'Assets', id: 'LIST' }
            ]
          : [{ type: 'Assets', id: 'LIST' }]
    }),

    // 23.1: Get single asset by ID
    getAssetById: builder.query({
      query: (id) => `/assets/${id}`,
      providesTags: (result, error, id) => [{ type: 'Asset', id }]
    }),

    // 23.1: Create/register new asset
    createAsset: builder.mutation({
      query: (body) => ({
        url: '/assets',
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'Assets', id: 'LIST' }]
    }),

    // 23.1: Update asset attributes
    updateAsset: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/assets/${id}`,
        method: 'PUT',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' }
      ]
    }),

    // 23.1: Soft-delete asset
    deleteAsset: builder.mutation({
      query: (id) => ({
        url: `/assets/${id}`,
        method: 'DELETE'
      }),
      invalidatesTags: [{ type: 'Assets', id: 'LIST' }]
    }),

    // Restore archived asset back to active inventory
    restoreAsset: builder.mutation({
      query: (id) => ({
        url: `/assets/${id}/restore`,
        method: 'POST'
      }),
      invalidatesTags: [{ type: 'Assets', id: 'LIST' }]
    }),

    // Permanently delete asset from database
    permanentDeleteAsset: builder.mutation({
      query: (id) => ({
        url: `/assets/${id}/permanent`,
        method: 'DELETE'
      }),
      invalidatesTags: [{ type: 'Assets', id: 'LIST' }]
    }),

    // 23.2: Assign asset to custodian
    assignAsset: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/assets/${id}/assign`,
        method: 'POST',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' },
        'AssetRequests'
      ]
    }),

    // 23.2: Return asset to inventory
    returnAsset: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/assets/${id}/return`,
        method: 'POST',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' }
      ]
    }),

    // 23.4: Send asset for repair
    sendAssetForRepair: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/assets/${id}/repairs`,
        method: 'POST',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' }
      ]
    }),

    // 23.4: Update / complete repair
    updateAssetRepair: builder.mutation({
      query: ({ id, repairId, ...body }) => ({
        url: `/assets/${id}/repairs/${repairId}`,
        method: 'PATCH',
        body
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' }
      ]
    }),

    // 23.6: Employee Self-Service "My Assets"
    getMyAssets: builder.query({
      query: () => '/assets/my',
      // Also the list tag: any change to the register (hand over, return, repair, allocate) refreshes it
      providesTags: ['Assets', { type: 'Assets', id: 'LIST' }]
    }),

    // 23.6: Report issue on assigned asset
    reportAssetIssue: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/assets/${id}/issue`,
        method: 'POST',
        body
      }),
      // 'Assets' refreshes My Assets, which shows the report straight away
      invalidatesTags: (result, error, { id }) => [
        { type: 'Asset', id },
        { type: 'Assets', id: 'LIST' },
        'Assets'
      ]
    }),

    // 23.5: Get asset requisitions
    getAssetRequests: builder.query({
      query: () => '/assets/requests',
      providesTags: ['AssetRequests']
    }),

    // 23.5: Create asset requisition
    createAssetRequest: builder.mutation({
      query: (body) => ({
        url: '/assets/requests',
        method: 'POST',
        body
      }),
      invalidatesTags: ['AssetRequests']
    }),

    // 23.5: Approve asset requisition and allocate asset
    approveAssetRequest: builder.mutation({
      query: ({ id, allocatedAssetId }) => ({
        url: `/assets/requests/${id}/approve`,
        method: 'POST',
        body: { allocatedAssetId }
      }),
      invalidatesTags: ['AssetRequests', { type: 'Assets', id: 'LIST' }]
    }),

    // 23.5: Reject asset requisition
    rejectAssetRequest: builder.mutation({
      query: ({ id, rejectionReason }) => ({
        url: `/assets/requests/${id}/reject`,
        method: 'POST',
        body: { rejectionReason }
      }),
      invalidatesTags: ['AssetRequests']
    }),

    // 23.3: Manual trigger for asset expiry check
    triggerExpiryCheck: builder.mutation({
      query: () => ({
        url: '/assets/check-expiry',
        method: 'POST'
      }),
      invalidatesTags: [{ type: 'Assets', id: 'LIST' }]
    }),

    // Register analytics: value, utilisation, types, expiries, repair spend
    getAssetSummary: builder.query({
      query: () => '/assets/summary',
      // Shares the list tag, so every change to the register refreshes the figures too
      providesTags: [{ type: 'Assets', id: 'LIST' }, { type: 'Assets', id: 'SUMMARY' }]
    }),

    // Retire or mark lost
    disposeAsset: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/assets/${id}/dispose`, method: 'POST', body }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Asset', id }, { type: 'Assets', id: 'LIST' }, { type: 'Assets', id: 'SUMMARY' }, 'Assets']
    }),

    // Bring a retired or lost asset back into service
    reinstateAsset: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/assets/${id}/reinstate`, method: 'POST', body }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Asset', id }, { type: 'Assets', id: 'LIST' }, { type: 'Assets', id: 'SUMMARY' }]
    }),

    // HR acknowledges or resolves a reported issue
    resolveAssetIssue: builder.mutation({
      query: ({ id, issueId, ...body }) => ({ url: `/assets/${id}/issues/${issueId}`, method: 'PATCH', body }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Asset', id }, { type: 'Assets', id: 'LIST' }, { type: 'Assets', id: 'SUMMARY' }, 'Assets']
    }),

    // The requester withdraws a pending request
    cancelAssetRequest: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/assets/requests/${id}/cancel`, method: 'POST', body }),
      invalidatesTags: ['AssetRequests']
    })
  })
});

export const {
  useGetAssetsQuery,
  useGetAssetByIdQuery,
  useCreateAssetMutation,
  useUpdateAssetMutation,
  useDeleteAssetMutation,
  useRestoreAssetMutation,
  usePermanentDeleteAssetMutation,
  useAssignAssetMutation,
  useReturnAssetMutation,
  useSendAssetForRepairMutation,
  useUpdateAssetRepairMutation,
  useGetMyAssetsQuery,
  useReportAssetIssueMutation,
  useGetAssetRequestsQuery,
  useCreateAssetRequestMutation,
  useApproveAssetRequestMutation,
  useRejectAssetRequestMutation,
  useTriggerExpiryCheckMutation,
  useGetAssetSummaryQuery,
  useDisposeAssetMutation,
  useReinstateAssetMutation,
  useResolveAssetIssueMutation,
  useCancelAssetRequestMutation
} = assetApi;

