"use client"

// Bank report text per division hooks (T217, D-121 (4)(5)): list the rows of one company and upsert the row of one division.
// Reads need payroll.master.company.view, writes payroll.master.company.update. A write success invalidates the list.
// Backend messages (validation, 403 on a division outside the user's scope) are toasted as sent. Nothing is logged.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient } from "@/lib/api"
import { ListReportDivisionsResponse, UpsertReportDivisionResponse } from "@/types/generated/payroll/v1/report_division"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface UpsertReportDivisionVars {
  companyId: number
  division: string
  bankBranch: string
  escrowAccount: string
  signer1Name: string
  signer1Title: string
  signer2Name: string
  signer2Title: string
}

export const payrollReportDivisionKeys = {
  all: ["payroll", "report-divisions"] as const,
  list: (companyId: number) => [...payrollReportDivisionKeys.all, companyId] as const,
}

export function reportDivisionsPath(companyId: number): string {
  return `/api/v1/payroll/companies/${companyId}/report-divisions`
}

export function reportDivisionPath(companyId: number, division: string): string {
  return `${reportDivisionsPath(companyId)}/${encodeURIComponent(division)}`
}

/** Bank report rows of one company (0 = disabled). Divisions without a row are not listed. */
export function usePayrollReportDivisions(companyId: number) {
  return useQuery({
    queryKey: payrollReportDivisionKeys.list(companyId),
    queryFn: async () => ListReportDivisionsResponse.fromJSON(await apiClient.get<unknown>(reportDivisionsPath(companyId))).data,
    enabled: companyId > 0,
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}

export function useUpsertReportDivision() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ companyId, division, ...body }: UpsertReportDivisionVars) =>
      UpsertReportDivisionResponse.fromJSON(await apiClient.put<unknown>(reportDivisionPath(companyId, division), body)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payrollReportDivisionKeys.all })
      toast.success("Bank report text saved")
    },
    onError: (error: Error) => {
      toast.error(error.message || "Failed to save bank report text")
    },
  })
}
