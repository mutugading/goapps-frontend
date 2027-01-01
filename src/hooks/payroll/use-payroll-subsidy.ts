"use client"

// Payroll PPh subsidy read hooks (T158, D-104 (4)): rules of one company and overrides of one company + period.
// Read only: draft/submit/approve wait for G1 (B-FX1, 4-eyes). Expressions are plain text and never evaluated;
// amounts are masked by the backend without payroll.salary.amount.view. Nothing is logged.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import { ListSubsidyOverridesResponse, ListSubsidyRulesResponse } from "@/types/generated/payroll/v1/subsidy"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListSubsidyRulesParams {
  companyId: number
  /** DRAFT, PENDING_APPROVAL, ACTIVE, RETIRED (empty = all). */
  status?: string
  /** SALARY, THR, BONUS (empty = all). */
  appliesTo?: string
  /** 0/undefined = no period filter. */
  yymm?: number
}

export interface ListSubsidyOverridesParams {
  companyId: number
  /** Required (190001..999912): 0/undefined disables the query. */
  yymm: number
  /** Empty = every division in scope. */
  division?: string
  nik?: string
  limit?: number
  cursor?: string
}

export const payrollSubsidyKeys = {
  all: ["payroll", "subsidy"] as const,
  rules: (p: ListSubsidyRulesParams) => [...payrollSubsidyKeys.all, "rules", JSON.stringify(p)] as const,
  overrides: (p: ListSubsidyOverridesParams) => [...payrollSubsidyKeys.all, "overrides", JSON.stringify(p)] as const,
}

export function subsidyRulesPath(p: ListSubsidyRulesParams): string {
  return `/api/v1/payroll/subsidy-rules${buildQueryString({ ...p })}`
}

export function subsidyOverridesPath(p: ListSubsidyOverridesParams): string {
  return `/api/v1/payroll/subsidy-overrides${buildQueryString({ ...p })}`
}

const STALE = 30_000

/** Subsidy rules of one company (0 = disabled), ascending priority then valid_from. */
export function usePayrollSubsidyRules(params: ListSubsidyRulesParams) {
  return useQuery({
    queryKey: payrollSubsidyKeys.rules(params),
    queryFn: async () => ListSubsidyRulesResponse.fromJSON(await apiClient.get<unknown>(subsidyRulesPath(params))).data,
    enabled: params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Subsidy overrides of one company + period (either missing = disabled); page forward with `nextCursor`. */
export function usePayrollSubsidyOverrides(params: ListSubsidyOverridesParams) {
  return useQuery({
    queryKey: payrollSubsidyKeys.overrides(params),
    queryFn: async () => {
      const r = ListSubsidyOverridesResponse.fromJSON(await apiClient.get<unknown>(subsidyOverridesPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0 && !!params.yymm && params.yymm > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}
