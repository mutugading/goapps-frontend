"use client"

// Payroll GL read hooks (T128, D-97): journal preview, GL setup, group map, FX rates, export history.
// Read-only. Money and rates are decimal strings and stay strings. The preview response carries nominals and NIK
// problems: it is only fetched while `enabled` (dialog open) and never logged.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  GetGLExportLayoutResponse,
  ListFxRatesResponse,
  ListGLExportsResponse,
  ListGLGroupMapsResponse,
  ListGLSetupChangesResponse,
  ListGLSetupsResponse,
  PreviewGLJournalResponse,
} from "@/types/generated/payroll/v1/gl"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface GLPreviewParams {
  companyId: number
  yymm: number
  division: string
}

export interface ListGLSetupsParams {
  companyId: number
  division?: string
  /** GAJI, THR, BONUS. */
  journalType?: string
  glGroup?: string
  lineKind?: string
  /** Only setups in force at this period (YYYYMM); 0/undefined = no filter. */
  yymm?: number
  limit?: number
  cursor?: string
}

export interface ListGLSetupChangesParams {
  companyId: number
  division: string
  /** PENDING (default), APPLIED, REJECTED. */
  status?: string
}

export interface ListGLGroupMapsParams {
  companyId: number
  division?: string
  limit?: number
  cursor?: string
}

export interface ListFxRatesParams {
  fromCcy?: string
  toCcy?: string
  /** TAX, BOOK, PAY. */
  rateType?: string
  /** YYYY-MM-DD, inclusive. */
  dateFrom?: string
  dateTo?: string
  limit?: number
  cursor?: string
}

export interface ListGLExportsParams {
  /** 0/undefined = every company in scope. */
  companyId?: number
  division?: string
  yymm?: number
  /** PREVIEW, FINAL, VOID. */
  status?: string
  limit?: number
  cursor?: string
}

export const payrollGLKeys = {
  all: ["payroll", "gl"] as const,
  preview: (p: GLPreviewParams) => [...payrollGLKeys.all, "preview", p.companyId, p.yymm, p.division] as const,
  setups: (p: ListGLSetupsParams) => [...payrollGLKeys.all, "setups", JSON.stringify(p)] as const,
  setupChanges: (p: ListGLSetupChangesParams) => [...payrollGLKeys.all, "setup-changes", JSON.stringify(p)] as const,
  groupMaps: (p: ListGLGroupMapsParams) => [...payrollGLKeys.all, "group-maps", JSON.stringify(p)] as const,
  fxRates: (p: ListFxRatesParams = {}) => [...payrollGLKeys.all, "fx-rates", JSON.stringify(p)] as const,
  exports: (p: ListGLExportsParams = {}) => [...payrollGLKeys.all, "exports", JSON.stringify(p)] as const,
  layout: (journalType: string) => [...payrollGLKeys.all, "layout", journalType] as const,
}

export function glPreviewPath(p: GLPreviewParams): string {
  return `/api/v1/payroll/gl/preview${buildQueryString({ ...p })}`
}

export function glSetupsPath(p: ListGLSetupsParams): string {
  return `/api/v1/payroll/gl/setups${buildQueryString({ ...p })}`
}

export function glSetupChangesPath(p: ListGLSetupChangesParams): string {
  return `/api/v1/payroll/gl/setup-changes${buildQueryString({ ...p })}`
}

export function glGroupMapsPath(p: ListGLGroupMapsParams): string {
  return `/api/v1/payroll/gl/group-maps${buildQueryString({ ...p })}`
}

export function glFxRatesPath(p: ListFxRatesParams = {}): string {
  return `/api/v1/payroll/gl/fx-rates${buildQueryString({ ...p })}`
}

export function glExportsPath(p: ListGLExportsParams = {}): string {
  return `/api/v1/payroll/gl/exports${buildQueryString({ ...p })}`
}

export function glLayoutPath(journalType = "GAJI"): string {
  return `/api/v1/payroll/gl/layout${buildQueryString({ journalType })}`
}

const STALE = 30_000

/**
 * Journal preview of one period. `enabled` must be true only while the preview is open: the call audits a
 * REPORT_EXPORT row and carries nominals, so it is neither prefetched nor cached beyond the dialog (gcTime 0).
 * Either `rows` + totals (valid) or `problems` (journal cannot be built) come back, both as an OK response.
 */
export function usePayrollGLPreview(params: GLPreviewParams, enabled: boolean) {
  return useQuery({
    queryKey: payrollGLKeys.preview(params),
    queryFn: async () => {
      const r = PreviewGLJournalResponse.fromJSON(await apiClient.get<unknown>(glPreviewPath(params)))
      return {
        rows: r.rows,
        accountTotals: r.accountTotals,
        debit: r.debit,
        credit: r.credit,
        lcDebit: r.lcDebit,
        lcCredit: r.lcCredit,
        netPay: r.netPay,
        nikCount: r.nikCount,
        rate: r.rate,
        problems: r.problems,
      }
    },
    enabled: enabled && params.companyId > 0 && params.yymm > 0 && params.division.trim() !== "",
    staleTime: 0,
    gcTime: 0,
    retry: shouldRetryMasterQuery,
  })
}

/** GL setup rows of one company (0 = disabled); page forward by passing the previous `nextCursor`. */
export function usePayrollGLSetups(params: ListGLSetupsParams) {
  return useQuery({
    queryKey: payrollGLKeys.setups(params),
    queryFn: async () => {
      const r = ListGLSetupsResponse.fromJSON(await apiClient.get<unknown>(glSetupsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** GL setup changes of one company/division (T256); disabled without both. */
export function usePayrollGLSetupChanges(params: ListGLSetupChangesParams) {
  return useQuery({
    queryKey: payrollGLKeys.setupChanges(params),
    queryFn: async () => ListGLSetupChangesResponse.fromJSON(await apiClient.get<unknown>(glSetupChangesPath(params))).data,
    enabled: params.companyId > 0 && params.division.trim() !== "",
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Level/dept to GL group map of one company (0 = disabled). */
export function usePayrollGLGroupMaps(params: ListGLGroupMapsParams) {
  return useQuery({
    queryKey: payrollGLKeys.groupMaps(params),
    queryFn: async () => {
      const r = ListGLGroupMapsResponse.fromJSON(await apiClient.get<unknown>(glGroupMapsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Global FX rates, newest first. */
export function usePayrollFxRates(params: ListFxRatesParams = {}) {
  return useQuery({
    queryKey: payrollGLKeys.fxRates(params),
    queryFn: async () => {
      const r = ListFxRatesResponse.fromJSON(await apiClient.get<unknown>(glFxRatesPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** GL export history, newest first (carries nominals: needs salary.amount.view on the backend). */
export function usePayrollGLExports(params: ListGLExportsParams = {}) {
  return useQuery({
    queryKey: payrollGLKeys.exports(params),
    queryFn: async () => {
      const r = ListGLExportsResponse.fromJSON(await apiClient.get<unknown>(glExportsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Export layout (13 columns, position order) of a journal type (T210, D-116 (5)); only GAJI exists. */
export function usePayrollGLExportLayout(journalType = "GAJI") {
  return useQuery({
    queryKey: payrollGLKeys.layout(journalType),
    queryFn: async () => {
      const r = GetGLExportLayoutResponse.fromJSON(await apiClient.get<unknown>(glLayoutPath(journalType)))
      return r.data
    },
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}
