"use client"

// Payroll attendance read hooks (T151, D-103 (4)(5)): snapshot list, snapshot header, snapshot rows and the
// staging/master/snapshot compare. Read only. Rows and compare results carry NIK and name: they live only in the
// query state of the page, and nothing is logged. The compare runs ONLY when the user clicks (a mutation, not an
// auto-fetching query): it reads three sources, so it is never triggered by mounting or refocusing.

import { useMutation, useQuery } from "@tanstack/react-query"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  CompareAttendanceResponse,
  GetAttSnapshotResponse,
  ListAttSnapshotRowsResponse,
  ListAttSnapshotsResponse,
} from "@/types/generated/payroll/v1/attendance"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListAttSnapshotsParams {
  companyId: number
  division?: string
  /** 0/undefined = no filter. */
  yymm?: number
  limit?: number
  cursor?: string
}

export interface ListAttSnapshotRowsParams {
  /** Snapshot id. */
  id: number
  /** REKAP, ADD, SCH (empty = all). */
  kind?: string
  nik?: string
  limit?: number
  cursor?: string
}

export interface CompareAttendanceVars {
  companyId: number
  /** YYMM period (190001..999912). */
  yymm: number
  /** Required. */
  division: string
}

export const payrollAttendanceKeys = {
  all: ["payroll", "attendance"] as const,
  snapshots: (p: ListAttSnapshotsParams) => [...payrollAttendanceKeys.all, "snapshots", JSON.stringify(p)] as const,
  snapshot: (id: number) => [...payrollAttendanceKeys.all, "snapshot", id] as const,
  rows: (p: ListAttSnapshotRowsParams) => [...payrollAttendanceKeys.all, "rows", p.id, JSON.stringify(p)] as const,
}

export const attendanceComparePath = "/api/v1/payroll/attendance/compare"

export function attSnapshotsPath(p: ListAttSnapshotsParams): string {
  return `/api/v1/payroll/attendance/snapshots${buildQueryString({ ...p })}`
}

export function attSnapshotPath(id: number): string {
  return `/api/v1/payroll/attendance/snapshots/${id}`
}

/** The snapshot id is a path segment, not a query param. */
export function attSnapshotRowsPath({ id, ...q }: ListAttSnapshotRowsParams): string {
  return `/api/v1/payroll/attendance/snapshots/${id}/rows${buildQueryString({ ...q })}`
}

export function attendanceCompareUrl(v: CompareAttendanceVars): string {
  return `${attendanceComparePath}${buildQueryString({ ...v })}`
}

const STALE = 30_000

/** Attendance snapshots of one company (0 = disabled), newest id first; page forward with the previous `nextCursor`. */
export function usePayrollAttSnapshots(params: ListAttSnapshotsParams) {
  return useQuery({
    queryKey: payrollAttendanceKeys.snapshots(params),
    queryFn: async () => {
      const r = ListAttSnapshotsResponse.fromJSON(await apiClient.get<unknown>(attSnapshotsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** One snapshot header (id 0/undefined = disabled). */
export function usePayrollAttSnapshot(id: number | undefined) {
  return useQuery({
    queryKey: payrollAttendanceKeys.snapshot(id ?? 0),
    queryFn: async () => GetAttSnapshotResponse.fromJSON(await apiClient.get<unknown>(attSnapshotPath(id as number))).data,
    enabled: !!id && id > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Rows of one snapshot, ascending kind then NIK, optionally filtered by kind and NIK. */
export function usePayrollAttSnapshotRows(params: ListAttSnapshotRowsParams) {
  return useQuery({
    queryKey: payrollAttendanceKeys.rows(params),
    queryFn: async () => {
      const r = ListAttSnapshotRowsResponse.fromJSON(await apiClient.get<unknown>(attSnapshotRowsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.id > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/**
 * Compare staging vs active master vs the latest SYNC snapshot of one period. A mutation so it runs only when the
 * user clicks; it writes nothing (the backend audits counts only), so no query is invalidated and no toast is shown:
 * errors are shown by the caller from `error.message`. The result lives only in the mutation state of the page.
 */
export function usePayrollAttendanceCompare() {
  return useMutation({
    mutationFn: async (vars: CompareAttendanceVars) => {
      const r = CompareAttendanceResponse.fromJSON(await apiClient.get<unknown>(attendanceCompareUrl(vars)))
      return { groups: r.groups, snapshotId: r.snapshotId }
    },
  })
}
