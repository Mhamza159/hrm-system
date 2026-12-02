/**
 * @file payrollApi.js
 * @description RTK Query endpoints for Module M9 Payroll & Statutory Compliance.
 */

import { baseApi } from '../../lib/baseApi.js';

export const payrollApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    // 9.1: Salary Structures
    getSalaryStructures: builder.query({
      query: (params) => ({
        url: '/salary-structures',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'SalaryStructure', id: _id })),
              { type: 'SalaryStructure', id: 'LIST' }
            ]
          : [{ type: 'SalaryStructure', id: 'LIST' }]
    }),

    // Payroll cost of active structures + employees with no salary (shares the LIST tag so assign/revise refresh it)
    getSalarySummary: builder.query({
      query: () => '/salary-structures/summary',
      providesTags: [{ type: 'SalaryStructure', id: 'LIST' }]
    }),

    getEmployeeSalaryStructure: builder.query({
      query: (employeeId) => `/salary-structures/employee/${employeeId}`,
      providesTags: (result, error, id) => [{ type: 'SalaryStructure', id }]
    }),

    createSalaryStructure: builder.mutation({
      query: (body) => ({
        url: '/salary-structures',
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'SalaryStructure', id: 'LIST' }]
    }),

    reviseSalaryStructure: builder.mutation({
      query: ({ employeeId, ...body }) => ({
        url: `/salary-structures/employee/${employeeId}`,
        method: 'PUT',
        body
      }),
      invalidatesTags: (result, error, { employeeId }) => [
        { type: 'SalaryStructure', id: employeeId },
        { type: 'SalaryStructure', id: 'LIST' }
      ]
    }),

    // 9.7: Payroll Runs
    getPayrollRuns: builder.query({
      query: (params) => ({
        url: '/payroll/runs',
        params
      }),
      providesTags: (result) =>
        result?.data
          ? [
              ...result.data.map(({ _id }) => ({ type: 'PayrollRun', id: _id })),
              { type: 'PayrollRun', id: 'LIST' }
            ]
          : [{ type: 'PayrollRun', id: 'LIST' }]
    }),

    getPayrollRunById: builder.query({
      query: ({ id, ...params }) => ({
        url: `/payroll/runs/${id}`,
        params
      }),
      providesTags: (result, error, { id }) => [
        { type: 'PayrollRun', id },
        { type: 'Payslip', id: 'LIST' }
      ]
    }),

    // Salary slip document (company, employee, pay details, YTD); identifiers come masked
    getPayslipView: builder.query({
      query: (slipId) => `/payslips/${slipId}`,
      providesTags: (result, error, slipId) => [{ type: 'Payslip', id: slipId }]
    }),

    getPayslipTemplate: builder.query({
      query: () => '/payroll/payslip-template'
    }),

    generatePayrollRun: builder.mutation({
      query: (body) => ({
        url: '/payroll/runs/generate',
        method: 'POST',
        body
      }),
      invalidatesTags: [{ type: 'PayrollRun', id: 'LIST' }]
    }),

    adjustPayslip: builder.mutation({
      query: ({ runId, slipId, ...body }) => ({
        url: `/payroll/runs/${runId}/payslips/${slipId}`,
        method: 'PATCH',
        body
      }),
      invalidatesTags: (result, error, { runId, slipId }) => [
        { type: 'PayrollRun', id: runId },
        { type: 'Payslip', id: slipId },
        { type: 'Payslip', id: 'LIST' }
      ]
    }),

    approvePayrollRun: builder.mutation({
      query: (runId) => ({
        url: `/payroll/runs/${runId}/approve`,
        method: 'PATCH'
      }),
      invalidatesTags: (result, error, runId) => [
        { type: 'PayrollRun', id: runId },
        { type: 'PayrollRun', id: 'LIST' },
        { type: 'Payslip', id: 'LIST' }
      ]
    }),

    markPayrollPaid: builder.mutation({
      query: ({ runId, ...body }) => ({
        url: `/payroll/runs/${runId}/mark-paid`,
        method: 'PATCH',
        body
      }),
      invalidatesTags: (result, error, { runId }) => [
        { type: 'PayrollRun', id: runId },
        { type: 'PayrollRun', id: 'LIST' },
        { type: 'Payslip', id: 'LIST' }
      ]
    }),

    deletePayrollRun: builder.mutation({
      query: (runId) => ({
        url: `/payroll/runs/${runId}`,
        method: 'DELETE'
      }),
      invalidatesTags: [
        { type: 'PayrollRun', id: 'LIST' },
        { type: 'Payslip', id: 'LIST' },
        'PrePayrollAudit'
      ]
    }),

    restorePayrollRun: builder.mutation({
      query: (runId) => ({
        url: `/payroll/runs/${runId}/restore`,
        method: 'POST'
      }),
      invalidatesTags: [
        { type: 'PayrollRun', id: 'LIST' },
        { type: 'Payslip', id: 'LIST' },
        'PrePayrollAudit'
      ]
    }),

    permanentDeletePayrollRun: builder.mutation({
      query: (runId) => ({
        url: `/payroll/runs/${runId}/permanent`,
        method: 'DELETE'
      }),
      invalidatesTags: [
        { type: 'PayrollRun', id: 'LIST' },
        { type: 'Payslip', id: 'LIST' },
        'PrePayrollAudit'
      ]
    }),

    // 9.11: My Payslips
    getMyPayslips: builder.query({
      query: (params) => ({
        url: '/payslips/my',
        params
      }),
      providesTags: ['MyPayslips']
    }),

    // Full & final settlements (server computes every amount)
    getSettlementEligible: builder.query({
      query: () => '/final-settlements/eligible',
      providesTags: [{ type: 'FinalSettlement', id: 'ELIGIBLE' }]
    }),
    getSettlements: builder.query({
      query: (params) => ({ url: '/final-settlements', params }),
      providesTags: [{ type: 'FinalSettlement', id: 'LIST' }]
    }),
    getSettlement: builder.query({
      query: (id) => `/final-settlements/${id}`,
      providesTags: (r, e, id) => [{ type: 'FinalSettlement', id }]
    }),
    getMySettlements: builder.query({
      query: () => '/final-settlements/mine',
      providesTags: [{ type: 'FinalSettlement', id: 'MINE' }]
    }),
    createSettlement: builder.mutation({
      query: (body) => ({ url: '/final-settlements', method: 'POST', body }),
      invalidatesTags: [{ type: 'FinalSettlement', id: 'LIST' }, { type: 'FinalSettlement', id: 'ELIGIBLE' }]
    }),
    settlementAction: builder.mutation({
      // action: recalculate | adjustments | submit | approve | return | reject | hold | resume | cancel | pay
      query: ({ id, action, ...body }) => ({ url: `/final-settlements/${id}/${action}`, method: 'POST', body }),
      invalidatesTags: (r, e, { id }) => [{ type: 'FinalSettlement', id }, { type: 'FinalSettlement', id: 'LIST' }, { type: 'FinalSettlement', id: 'ELIGIBLE' }]
    }),
    removeSettlementAdjustment: builder.mutation({
      query: ({ id, lineId }) => ({ url: `/final-settlements/${id}/adjustments/${lineId}`, method: 'DELETE' }),
      invalidatesTags: (r, e, { id }) => [{ type: 'FinalSettlement', id }, { type: 'FinalSettlement', id: 'LIST' }]
    }),

    // Payroll reports over a month range (released slips only); runs/payslip changes refresh them
    getPayrollReportSummary: builder.query({
      query: (params) => ({ url: '/reports/payroll/summary', params }),
      providesTags: [{ type: 'PayrollRun', id: 'LIST' }]
    }),
    getPayrollRegister: builder.query({
      query: (params) => ({ url: '/reports/payroll/register', params }),
      providesTags: [{ type: 'PayrollRun', id: 'LIST' }]
    }),
    getStatutoryReport: builder.query({
      query: (params) => ({ url: '/reports/payroll/statutory', params }),
      providesTags: [{ type: 'PayrollRun', id: 'LIST' }]
    }),

    // Pre-Payroll Attendance & Leave Audit Preview
    getPrePayrollAudit: builder.query({
      query: (params) => ({
        url: '/payroll/pre-audit',
        params
      }),
      providesTags: ['PrePayrollAudit']
    })
  })
});

export const {
  useGetSalaryStructuresQuery,
  useGetEmployeeSalaryStructureQuery,
  useGetSalarySummaryQuery,
  useCreateSalaryStructureMutation,
  useReviseSalaryStructureMutation,
  useGetPayrollRunsQuery,
  useGetPayrollRunByIdQuery,
  useGeneratePayrollRunMutation,
  useAdjustPayslipMutation,
  useApprovePayrollRunMutation,
  useMarkPayrollPaidMutation,
  useDeletePayrollRunMutation,
  useRestorePayrollRunMutation,
  usePermanentDeletePayrollRunMutation,
  useGetMyPayslipsQuery,
  useGetSettlementEligibleQuery,
  useGetSettlementsQuery,
  useGetSettlementQuery,
  useGetMySettlementsQuery,
  useCreateSettlementMutation,
  useSettlementActionMutation,
  useRemoveSettlementAdjustmentMutation,
  useGetPayrollReportSummaryQuery,
  useGetPayrollRegisterQuery,
  useLazyGetPayrollRegisterQuery,
  useGetStatutoryReportQuery,
  useGetPrePayrollAuditQuery,
  useGetPayslipViewQuery,
  useGetPayslipTemplateQuery
} = payrollApi;


