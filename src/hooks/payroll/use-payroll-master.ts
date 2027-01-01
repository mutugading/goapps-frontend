"use client"

// Payroll master read hooks (T113, D-94): employees, attached components, components, templates, companies, divisions.
// Read-only; masking is done by the backend and values are shown as received (D-94 (2)).

import { useQuery } from "@tanstack/react-query"

import { ApiError, apiClient, buildQueryString } from "@/lib/api"
import { GetComponentResponse, GetComponentTemplateResponse, ListComponentsResponse } from "@/types/generated/payroll/v1/component"
import { GetEmployeeComponentsResponse } from "@/types/generated/payroll/v1/employee_component"
import { ListCompaniesResponse, ListDivisionsResponse, ListEmployeesResponse } from "@/types/generated/payroll/v1/master"

export const PAYROLL_MASTER_MAX_LIMIT = 200

export interface ListEmployeesParams {
  companyId?: number
  division?: string
  stsPayroll?: number
  q?: string
  limit?: number
  cursor?: string
}

export interface ListComponentsParams {
  companyId?: number
  /** Component type (T / P). */
  type?: string
  status?: string
  q?: string
  limit?: number
  cursor?: string
}

export const payrollMasterKeys = {
  all: ["payroll", "master"] as const,
  employees: (p: ListEmployeesParams = {}) => [...payrollMasterKeys.all, "employees", JSON.stringify(p)] as const,
  employeeComponents: (nik: string, division?: string, companyId?: number) =>
    [...payrollMasterKeys.all, "employee-components", nik, division ?? "", companyId ?? 0] as const,
  components: (p: ListComponentsParams = {}) => [...payrollMasterKeys.all, "components", JSON.stringify(p)] as const,
  component: (sysid: number) => [...payrollMasterKeys.all, "component", sysid] as const,
  template: (level: string) => [...payrollMasterKeys.all, "template", level] as const,
  companies: () => [...payrollMasterKeys.all, "companies"] as const,
  divisions: (companyId: number) => [...payrollMasterKeys.all, "divisions", companyId] as const,
}

export function employeesPath(p: ListEmployeesParams = {}): string {
  return `/api/v1/payroll/employees${buildQueryString({ ...p })}`
}

export function employeeComponentsPath(nik: string, division?: string, companyId?: number): string {
  return `/api/v1/payroll/employees/${encodeURIComponent(nik)}/components${buildQueryString({ division, companyId })}`
}

export function componentsPath(p: ListComponentsParams = {}): string {
  return `/api/v1/payroll/components${buildQueryString({ ...p })}`
}

export function componentPath(sysid: number): string {
  return `/api/v1/payroll/components/${sysid}`
}

export function componentTemplatePath(level: string): string {
  return `/api/v1/payroll/component-templates/${encodeURIComponent(level)}`
}

export const companiesPath = "/api/v1/payroll/companies"

export function divisionsPath(companyId: number): string {
  return `/api/v1/payroll/companies/${companyId}/divisions`
}

/** 4xx (403, 404, 400) is a definitive answer: show it at once instead of retrying. */
export function shouldRetryMasterQuery(count: number, error: unknown): boolean {
  return !(error instanceof ApiError && error.statusCode >= 400 && error.statusCode < 500) && count < 2
}

const STALE = 30_000

export function usePayrollEmployees(params: ListEmployeesParams = {}) {
  return useQuery({
    queryKey: payrollMasterKeys.employees(params),
    queryFn: async () => {
      const r = ListEmployeesResponse.fromJSON(await apiClient.get<unknown>(employeesPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Components attached to one employee (D-94 (4)); disabled while the NIK is empty. */
export function usePayrollEmployeeComponents(nik: string, division?: string, companyId?: number) {
  return useQuery({
    queryKey: payrollMasterKeys.employeeComponents(nik, division, companyId),
    queryFn: async () => {
      const r = GetEmployeeComponentsResponse.fromJSON(
        await apiClient.get<unknown>(employeeComponentsPath(nik, division, companyId))
      )
      return { employeeId: r.employeeId, items: r.items }
    },
    enabled: nik !== "",
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

export function usePayrollComponents(params: ListComponentsParams = {}) {
  return useQuery({
    queryKey: payrollMasterKeys.components(params),
    queryFn: async () => {
      const r = ListComponentsResponse.fromJSON(await apiClient.get<unknown>(componentsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** One component by sysid (0 = disabled). */
export function usePayrollComponent(sysid: number) {
  return useQuery({
    queryKey: payrollMasterKeys.component(sysid),
    queryFn: async () => GetComponentResponse.fromJSON(await apiClient.get<unknown>(componentPath(sysid))).data ?? null,
    enabled: sysid > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Template of one level (typed by the user, D-94 (5)); disabled while the level is empty. */
export function usePayrollComponentTemplate(level: string) {
  return useQuery({
    queryKey: payrollMasterKeys.template(level),
    queryFn: async () => {
      const r = GetComponentTemplateResponse.fromJSON(await apiClient.get<unknown>(componentTemplatePath(level)))
      return { level: r.level, items: r.items }
    },
    enabled: level.trim() !== "",
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

export function usePayrollCompanies() {
  return useQuery({
    queryKey: payrollMasterKeys.companies(),
    queryFn: async () => ListCompaniesResponse.fromJSON(await apiClient.get<unknown>(companiesPath)).data,
    staleTime: 5 * 60_000,
    retry: shouldRetryMasterQuery,
  })
}

/** Divisions of one company (0 = disabled). */
export function usePayrollDivisions(companyId: number) {
  return useQuery({
    queryKey: payrollMasterKeys.divisions(companyId),
    queryFn: async () => ListDivisionsResponse.fromJSON(await apiClient.get<unknown>(divisionsPath(companyId))).data,
    enabled: companyId > 0,
    staleTime: 5 * 60_000,
    retry: shouldRetryMasterQuery,
  })
}
