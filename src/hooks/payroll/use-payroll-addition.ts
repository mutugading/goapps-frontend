"use client"

// Payroll addition read hook (T158, D-104 (5)): one page of additions (company + period + division) with totals per
// component. Read only: upload/input waits for G1 (B-UI2; input still goes through Oracle until then, D-62). Rows
// carry NIK and name and amounts are masked by the backend: they live only in the query state of the page and
// nothing is logged.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import { ListAdditionsResponse } from "@/types/generated/payroll/v1/addition"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListAdditionsParams {
  companyId: number
  /** YYMM period (190001..999912); 0/undefined disables the query. */
  yymm: number
  /** Required: empty disables the query. */
  division: string
  nik?: string
  /** T (tunjangan) or P (potongan); empty = both. */
  type?: string
  /** 0/undefined = every component. */
  componentId?: number
  /** MANUAL, UPLOAD, LOAN, MIGRASI (empty = all). */
  source?: string
  limit?: number
  cursor?: string
}

export const payrollAdditionKeys = {
  all: ["payroll", "addition"] as const,
  list: (p: ListAdditionsParams) => [...payrollAdditionKeys.all, "list", JSON.stringify(p)] as const,
}

export function additionsPath(p: ListAdditionsParams): string {
  return `/api/v1/payroll/additions${buildQueryString({ ...p })}`
}

/** Additions of one company + period + division, ascending NIK, type, component id; `totals` cover the whole result. */
export function usePayrollAdditions(params: ListAdditionsParams) {
  return useQuery({
    queryKey: payrollAdditionKeys.list(params),
    queryFn: async () => {
      const r = ListAdditionsResponse.fromJSON(await apiClient.get<unknown>(additionsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor, totals: r.totals }
    },
    enabled: params.companyId > 0 && !!params.yymm && params.yymm > 0 && params.division.trim() !== "",
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}
