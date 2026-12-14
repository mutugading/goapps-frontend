"use client"

// Payroll rule set read hooks (T151, D-103 (2)(3)): list of rule sets and one rule set with its constants and
// components. Read only: writes (approve, activate, edit) wait for G1. Nothing is logged.

import { useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import { GetRuleSetResponse, ListRuleSetsResponse } from "@/types/generated/payroll/v1/ruleset"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface GetRuleSetParams {
  /** Rule set id (0/undefined = disabled). */
  id: number | undefined
  companyId: number
  /** Empty = all divisions. */
  division?: string
}

export const payrollRuleSetKeys = {
  all: ["payroll", "ruleset"] as const,
  list: (companyId: number) => [...payrollRuleSetKeys.all, "list", companyId] as const,
  detail: (p: GetRuleSetParams) => [...payrollRuleSetKeys.all, "detail", p.id ?? 0, p.companyId, p.division ?? ""] as const,
}

export function ruleSetsPath(companyId: number): string {
  return `/api/v1/payroll/rule-sets${buildQueryString({ companyId })}`
}

/** The rule set id is a path segment; company and division are query params. */
export function ruleSetPath({ id, ...q }: GetRuleSetParams & { id: number }): string {
  return `/api/v1/payroll/rule-sets/${id}${buildQueryString({ ...q })}`
}

const STALE = 30_000

/** Rule sets of one company (0 = disabled), newest id first. */
export function usePayrollRuleSets(companyId: number) {
  return useQuery({
    queryKey: payrollRuleSetKeys.list(companyId),
    queryFn: async () => ListRuleSetsResponse.fromJSON(await apiClient.get<unknown>(ruleSetsPath(companyId))).data,
    enabled: companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** One rule set + constants + components, filtered by division when given (id 0/undefined or no company = disabled). */
export function usePayrollRuleSet(params: GetRuleSetParams) {
  return useQuery({
    queryKey: payrollRuleSetKeys.detail(params),
    queryFn: async () => {
      const r = GetRuleSetResponse.fromJSON(await apiClient.get<unknown>(ruleSetPath({ ...params, id: params.id as number })))
      return { data: r.data, constants: r.constants, components: r.components }
    },
    enabled: !!params.id && params.id > 0 && params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}
