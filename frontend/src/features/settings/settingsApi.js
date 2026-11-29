/**
 * @file settingsApi.js
 * @description RTK Query endpoint definitions for Module M2 Company Settings.
 * 
 * SPECIFICATION & FEATURES:
 * - Slice 2.1: getSettings -> GET /settings
 * - Slice 2.1: getSettingByKey -> GET /settings/:key
 * - Slice 2.1: updateSetting -> PATCH /settings/:key
 * - Slice 2.2: uploadLogo -> POST /settings/company/logo
 * - Slice 2.10: getBackupStatus -> GET /settings/backup-status
 * - Slice 2.10: triggerBackup -> POST /settings/backup-now
 * - Slice 2.11: getPublicPolicies -> GET /settings/public-policies
 */

import { baseApi } from '../../lib/baseApi.js';

export const settingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // 2.1: Retrieve all settings in consolidated payload
    getSettings: builder.query({
      query: () => '/settings',
      providesTags: ['Settings']
    }),

    // 2.1: Retrieve single setting key
    getSettingByKey: builder.query({
      query: (key) => `/settings/${key}`,
      providesTags: (result, error, key) => [{ type: 'Settings', id: key }]
    }),

    // 2.1 - 2.9: Update specific setting key
    updateSetting: builder.mutation({
      query: ({ key, value, description }) => ({
        url: `/settings/${key}`,
        method: 'PATCH',
        body: { value, description }
      }),
      invalidatesTags: (result, error, { key }) => [
        'Settings',
        { type: 'Settings', id: key },
        'Policies'
      ]
    }),

    // 2.2: Upload company logo (multipart/form-data)
    uploadLogo: builder.mutation({
      query: (formData) => ({
        url: '/settings/company/logo',
        method: 'POST',
        body: formData
      }),
      invalidatesTags: ['Settings', { type: 'Settings', id: 'company' }, 'Policies']
    }),

    // 2.2: Remove company logo
    deleteLogo: builder.mutation({
      query: () => ({
        url: '/settings/company/logo',
        method: 'DELETE'
      }),
      invalidatesTags: ['Settings', { type: 'Settings', id: 'company' }, 'Policies']
    }),

    // 2.10: Inspect database backup status and metrics
    getBackupStatus: builder.query({
      query: () => '/settings/backup-status',
      providesTags: ['Settings']
    }),

    // 2.10: Trigger manual database backup snapshot (Super Admin only)
    triggerBackup: builder.mutation({
      query: () => ({
        url: '/settings/backup-now',
        method: 'POST'
      }),
      invalidatesTags: ['Settings', 'Backups']
    }),

    // 2.10: Retrieve list of generated database backup archives
    getBackupsList: builder.query({
      query: () => '/settings/backups',
      providesTags: ['Backups']
    }),

    // 2.10: Verify backup archive structure and integrity
    verifyBackupIntegrity: builder.mutation({
      query: (filename) => ({
        url: '/settings/backups/verify-integrity',
        method: 'POST',
        body: { filename }
      })
    }),

    // Unauthenticated public branding for Login & Recruitment
    getPublicBranding: builder.query({
      query: () => '/settings/public-branding',
      providesTags: ['Policies']
    }),

    // 2.11: Retrieve sanitized public company policies for all staff
    getPublicPolicies: builder.query({
      query: () => '/settings/public-policies',
      providesTags: ['Policies']
    }),

    // Email & WhatsApp delivery credentials (Super Admin; secrets are masked server-side)
    getDeliveryChannels: builder.query({
      query: () => '/settings/integrations/delivery',
      providesTags: [{ type: 'Settings', id: 'deliveryChannels' }]
    }),

    updateDeliveryChannels: builder.mutation({
      query: (body) => ({ url: '/settings/integrations/delivery', method: 'PUT', body }),
      invalidatesTags: [{ type: 'Settings', id: 'deliveryChannels' }]
    }),

    testEmailDelivery: builder.mutation({
      query: (body) => ({ url: '/settings/integrations/delivery/test-email', method: 'POST', body })
    }),

    testWhatsAppDelivery: builder.mutation({
      query: (body) => ({ url: '/settings/integrations/delivery/test-whatsapp', method: 'POST', body })
    })
  })
});

export const {
  useGetSettingsQuery,
  useGetSettingByKeyQuery,
  useUpdateSettingMutation,
  useUploadLogoMutation,
  useDeleteLogoMutation,
  useGetBackupStatusQuery,
  useGetBackupsListQuery,
  useTriggerBackupMutation,
  useVerifyBackupIntegrityMutation,
  useGetPublicBrandingQuery,
  useGetPublicPoliciesQuery,
  useGetDeliveryChannelsQuery,
  useUpdateDeliveryChannelsMutation,
  useTestEmailDeliveryMutation,
  useTestWhatsAppDeliveryMutation
} = settingsApi;
