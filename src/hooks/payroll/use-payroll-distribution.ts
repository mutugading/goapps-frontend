"use client"

// Payroll slip-distribution hooks (T141, D-99): batch list, batch detail, item list (reads) and the read-only
// pre-check (a mutation, only run when the user clicks). Create/send/resend/cancel stay in the CLI `mailer`.
// The batch report (xlsx) is a read-only download through the BFF (T146, D-102). Emails arrive already masked from
// the backend. The pre-check result carries NIK lists: it lives only in the mutation state of the dialog, and
// nothing is logged.

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  GetDistributionBatchResponse,
  ListDistributionBatchesResponse,
  ListDistributionItemsResponse,
  PrecheckDistributionResponse,
} from "@/types/generated/payroll/v1/distribution"

import { shouldRetryMasterQuery } from "./use-payroll-master"

export interface ListDistributionBatchesParams {
  companyId: number
  division?: string
  /** SLIP_GAJI, THR, BONUS. */
  docType?: string
  /** 0/undefined = no filter. */
  yymm?: number
  /** DRAFT, RUNNING, DONE, CANCELLED, SUPERSEDED. */
  status?: string
  limit?: number
  cursor?: string
}

export interface ListDistributionItemsParams {
  /** Batch id. */
  id: number
  /** PENDING, QUEUED, SENT, FAILED, BLOCKED_NO_EMAIL, ... (empty = all). */
  status?: string
  limit?: number
  cursor?: string
}

export interface PrecheckDistributionVars {
  companyId: number
  division: string
  /** YYYYMM. */
  yymm: number
  allowDuplicateEmail?: boolean
}

export const payrollDistributionKeys = {
  all: ["payroll", "distribution"] as const,
  batches: (p: ListDistributionBatchesParams) => [...payrollDistributionKeys.all, "batches", JSON.stringify(p)] as const,
  batch: (id: number) => [...payrollDistributionKeys.all, "batch", id] as const,
  items: (p: ListDistributionItemsParams) => [...payrollDistributionKeys.all, "items", p.id, JSON.stringify(p)] as const,
}

export const distributionPrecheckPath = "/api/v1/payroll/distributions/precheck"

export function distributionBatchesPath(p: ListDistributionBatchesParams): string {
  return `/api/v1/payroll/distributions${buildQueryString({ ...p })}`
}

export function distributionBatchPath(id: number): string {
  return `/api/v1/payroll/distributions/${id}`
}

/** The batch id is a path segment, not a query param. */
export function distributionItemsPath({ id, ...q }: ListDistributionItemsParams): string {
  return `/api/v1/payroll/distributions/${id}/items${buildQueryString({ ...q })}`
}

const STALE = 30_000

/** Slip-mail batches of one company (0 = disabled), newest first; page forward by passing the previous `nextCursor`. */
export function usePayrollDistributionBatches(params: ListDistributionBatchesParams) {
  return useQuery({
    queryKey: payrollDistributionKeys.batches(params),
    queryFn: async () => {
      const r = ListDistributionBatchesResponse.fromJSON(await apiClient.get<unknown>(distributionBatchesPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.companyId > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** One batch + item count per status (id 0/undefined = disabled). */
export function usePayrollDistributionBatch(id: number | undefined) {
  return useQuery({
    queryKey: payrollDistributionKeys.batch(id ?? 0),
    queryFn: async () => {
      const r = GetDistributionBatchResponse.fromJSON(await apiClient.get<unknown>(distributionBatchPath(id as number)))
      return { data: r.data, statusCounts: r.statusCounts }
    },
    enabled: !!id && id > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/** Items of one batch, ascending id, optionally filtered by status. */
export function usePayrollDistributionItems(params: ListDistributionItemsParams) {
  return useQuery({
    queryKey: payrollDistributionKeys.items(params),
    queryFn: async () => {
      const r = ListDistributionItemsResponse.fromJSON(await apiClient.get<unknown>(distributionItemsPath(params)))
      return { data: r.data, nextCursor: r.nextCursor }
    },
    enabled: params.id > 0,
    staleTime: STALE,
    retry: shouldRetryMasterQuery,
  })
}

/**
 * Read-only pre-check of one period (what the CLI `create` would do). A mutation so it runs only when the user
 * clicks; it writes nothing (the backend audits counts only), so no query is invalidated and no toast is shown:
 * errors (e.g. period not APPROVED) are shown by the caller from `error.message`.
 */
export function usePayrollDistributionPrecheck() {
  return useMutation({
    mutationFn: async (vars: PrecheckDistributionVars) =>
      PrecheckDistributionResponse.fromJSON(await apiClient.post<unknown>(distributionPrecheckPath, vars)),
  })
}

export function distributionReportPath(id: number): string {
  return `/api/v1/payroll/distributions/${id}/report`
}

/** Message for a failed report download: 403 = no access (fixed text), otherwise the backend message as is. */
export function distributionReportErrorMessage(status: number, backendMessage?: string): string {
  if (status === 403) return "Anda tidak punya akses untuk mengunduh laporan distribusi ini (payroll.report.data.view + payroll.slip.mail.send)"
  return backendMessage || (status === 404 ? "Batch tidak ditemukan" : status === 400 ? "ID batch tidak valid" : "Failed to download distribution report")
}

/** Downloads the xlsx report of one batch (read-only). Own pending state; resolves true on success. */
export function useDownloadDistributionReport() {
  const [isDownloading, setIsDownloading] = useState(false)

  const download = async (id: number): Promise<boolean> => {
    setIsDownloading(true)
    try {
      const res = await fetch(distributionReportPath(id))
      if (!res.ok) {
        let message: string | undefined
        try {
          message = ((await res.json()) as { base?: { message?: string } }).base?.message
        } catch {
          // non-JSON body: fall back to the default message
        }
        throw new Error(distributionReportErrorMessage(res.status, res.status === 403 ? undefined : message))
      }
      const blob = await res.blob()
      const match = /filename="?([^"]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")
      const fileName = match?.[1] ?? `distribusi_batch${id}.xlsx`
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      toast.success("Laporan distribusi diunduh")
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download distribution report")
      return false
    } finally {
      setIsDownloading(false)
    }
  }

  return { download, isDownloading }
}
