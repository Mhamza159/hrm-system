/**
 * @file searchApi.js
 * @description RTK Query API slice for Unified Cross-Entity Omnisearch.
 * 
 * SPECIFICATION:
 * - Module: M22 Project & Team Management (Phase 42 Plan 42-08)
 */

import { baseApi } from '../../lib/baseApi.js';

export const searchApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    globalSearch: builder.query({
      query: (params = {}) => ({
        url: '/projects/search/global',
        params
      })
    })
  })
});

export const { useGlobalSearchQuery, useLazyGlobalSearchQuery } = searchApi;
