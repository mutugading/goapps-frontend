"use client"

// Payroll audit log read hook (T158, D-104 (3)): one page of audit entries, newest id first, keyset cursor. Read only.
// before/after JSON are already masked by the audit allowlist at write time; they live only in the query state of
// the page and nothing is logged here. Reading the log does not write to it.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import { ListAuditLogsResponse } from "@/types/generated/payroll/v1/audit"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListAuditLogsParams {
  companyId: number
  division?: string
  entity?: string
  entityKey?: string
  action?: string
  actor?: string
  /** RFC 3339; empty = backend default (last 7 days). Range is at most 93 days. */
  from?: string
  to?: string
  limit?: number
  cursor?: string
}

export const payrollAuditKeys = {
  all: ["payroll", "audit"] as const,
  list: (p: ListAuditLogsParams) => [...payrollAuditKeys.all, "list", JSON.stringify(p)] as const,
}

export function auditLogsPath(p: ListAuditLogsParams): string {
  return `/api/v1/payroll/audit-logs${buildQueryString({ ...p })}`
}

/** Audit log of one company (0 = disabled); page forward with the previous `nextCursor`. */
export function usePayrollAuditLogs(params: ListAuditLogsParams) {
  return useQuery({
    queryKey: payrollAuditKeys.list(params),
    queryFn: async () => {
      const r = ListAuditLogsResponse.fromJSON(await apiClient.get<unknown>(auditLogsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}
