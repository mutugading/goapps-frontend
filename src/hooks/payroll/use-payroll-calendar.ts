"use client"

// Payroll holiday calendar hooks (T208, D-116 (1)(2)): list the holidays of a company-year, add/change/delete one holiday,
// preview the work days of (company, yymm, division). Reads need payroll.master.company.view, writes payroll.master.company.update.
// Every write success invalidates the whole calendar key (holidays and work-day previews, since a holiday changes the count).
// Backend messages (CONFLICT, PERIOD_CLOSED, ...) are toasted as sent. Nothing is logged.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  CreateHolidayResponse,
  DeleteHolidayResponse,
  GetWorkdaysResponse,
  ListHolidaysResponse,
  UpdateHolidayResponse,
} from "@/types/generated/payroll/v1/calendar"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListHolidaysParams {
  /** 0 = disabled. */
  companyId: number
  year: number
}

export interface WorkdaysParams {
  /** 0 = disabled. */
  companyId: number
  /** YYYYMM. */
  yymm: number
  division: string
}

export interface CreateHolidayVars {
  companyId: number
  /** YYYY-MM-DD. */
  date: string
  descr?: string
}

export interface UpdateHolidayVars {
  id: number
  /** YYYY-MM-DD. */
  date: string
  descr?: string
  /** Empty or HOLIDAY; an edit passes the row's own status through. */
  status?: string
}

export const payrollCalendarKeys = {
  all: ["payroll", "calendar"] as const,
  holidays: (p: ListHolidaysParams) => [...payrollCalendarKeys.all, "holidays", p.companyId, p.year] as const,
  workdays: (p: WorkdaysParams) => [...payrollCalendarKeys.all, "workdays", p.companyId, p.yymm, p.division] as const,
}

export const calendarHolidaysPath = "/api/v1/payroll/calendar/holidays"

export function holidaysPath(p: ListHolidaysParams): string {
  return `${calendarHolidaysPath}${buildQueryString({ ...p })}`
}

export function holidayPath(id: number): string {
  return `${calendarHolidaysPath}/${id}`
}

export function workdaysPath(p: WorkdaysParams): string {
  return `/api/v1/payroll/calendar/workdays${buildQueryString({ ...p })}`
}

/** Holidays of one company in one calendar year, ascending by date (companyId 0 = disabled). */
export function usePayrollHolidays(params: ListHolidaysParams) {
  return useQuery({
    queryKey: payrollCalendarKeys.holidays(params),
    queryFn: async () => ListHolidaysResponse.fromJSON(await apiClient.get<unknown>(holidaysPath(params))).data,
    enabled: params.companyId > 0 && params.year > 0,
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}

/** Work-day preview of one division and period (companyId 0 or empty division = disabled). */
export function usePayrollWorkdays(params: WorkdaysParams) {
  return useQuery({
    queryKey: payrollCalendarKeys.workdays(params),
    queryFn: async () => GetWorkdaysResponse.fromJSON(await apiClient.get<unknown>(workdaysPath(params))).data,
    enabled: params.companyId > 0 && params.yymm > 0 && params.division.trim() !== "",
    staleTime: 30_000,
    retry: shouldRetryMasterQuery,
  })
}

function useCalendarMutation<V, R>(run: (vars: V) => Promise<R>, okMessage: string, failMessage: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payrollCalendarKeys.all })
      toast.success(okMessage)
    },
    onError: (error: Error) => {
      toast.error(error.message || failMessage)
    },
  })
}

export const useCreateHoliday = () =>
  useCalendarMutation(
    async (vars: CreateHolidayVars) => CreateHolidayResponse.fromJSON(await apiClient.post<unknown>(calendarHolidaysPath, vars)),
    "Holiday added",
    "Failed to add holiday"
  )

export const useUpdateHoliday = () =>
  useCalendarMutation(
    async ({ id, ...body }: UpdateHolidayVars) =>
      UpdateHolidayResponse.fromJSON(await apiClient.put<unknown>(holidayPath(id), body)),
    "Holiday updated",
    "Failed to update holiday"
  )

export const useDeleteHoliday = () =>
  useCalendarMutation(
    async (id: number) => DeleteHolidayResponse.fromJSON(await apiClient.delete<unknown>(holidayPath(id))),
    "Holiday deleted",
    "Failed to delete holiday"
  )
