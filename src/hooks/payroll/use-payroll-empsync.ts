"use client"

// Employee sync history read hooks (T189, D-112 (1)): runs of `sync hris-emp` and one run's report items. Read only. PII is already
// masked by the backend at write time; values live only in the query state of the page and nothing is logged here.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import { GetEmployeeSyncRunResponse, ListEmployeeSyncRunsResponse } from "@/types/generated/payroll/v1/empsync"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListSyncRunsParams {
  companyId: number
  limit?: number
  cursor?: string
}

export interface GetSyncRunParams {
  /** 0 = disabled. */
  id: number
  companyId: number
  /** Empty = all categories. */
  category?: string
  limit?: number
  cursor?: string
}

export const payrollEmpSyncKeys = {
  all: ["payroll", "empsync"] as const,
  list: (p: ListSyncRunsParams) => [...payrollEmpSyncKeys.all, "list", JSON.stringify(p)] as const,
  detail: (p: GetSyncRunParams) => [...payrollEmpSyncKeys.all, "detail", JSON.stringify(p)] as const,
}

export function syncRunsPath(p: ListSyncRunsParams): string {
  return `/api/v1/payroll/employee-sync-runs${buildQueryString({ ...p })}`
}

export function syncRunPath({ id, ...rest }: GetSyncRunParams): string {
  return `/api/v1/payroll/employee-sync-runs/${id}${buildQueryString({ ...rest })}`
}

/** Sync runs of one company, newest first (0 = disabled); page forward with the previous `nextCursor`. */
export function usePayrollSyncRuns(params: ListSyncRunsParams) {
  return useQuery({
    queryKey: payrollEmpSyncKeys.list(params),
    queryFn: async () => {
      const r = ListEmployeeSyncRunsResponse.fromJSON(await apiClient.get<unknown>(syncRunsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}

/** One run header + a page of its items (id 0 = disabled). */
export function usePayrollSyncRun(params: GetSyncRunParams) {
  return useQuery({
    queryKey: payrollEmpSyncKeys.detail(params),
    queryFn: async () => {
      const r = GetEmployeeSyncRunResponse.fromJSON(await apiClient.get<unknown>(syncRunPath(params)))
      return { run: r.run, data: r.items, nextCursor: r.nextCursor }
    },
    enabled: params.id > 0 && params.companyId > 0,
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}
