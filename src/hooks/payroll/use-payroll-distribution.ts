"use client"

// Payroll slip-distribution hooks (T141, D-99): batch list, batch detail, item list (reads) and the read-only
// pre-check (a mutation, only run when the user clicks). Create/cancel/retry-failed/resend only QUEUE (T225, D-123):
// sending stays in the `mailer` CronJob.
// The batch report (xlsx) is a read-only download through the BFF (T146, D-102). Emails arrive already masked from
// the backend. The pre-check result carries NIK lists: it lives only in the mutation state of the dialog, and
// nothing is logged.

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  CancelDistributionResponse,
  CreateDistributionResponse,
  GetDistributionBatchResponse,
  ListDistributionBatchesResponse,
  ListDistributionItemsResponse,
  PrecheckDistributionResponse,
  ResendDistributionItemResponse,
  RetryFailedDistributionResponse,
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

export const distributionsWritePath = "/api/v1/payroll/distributions"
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

// ---- Write hooks (T225, D-123): queue only. Every success invalidates the whole distribution cache (list, detail,
// items). No auto-retry (`retries: 0`): a repeat is the user's decision, or the same Idempotency-Key for create. ----

export interface CreateDistributionVars {
  companyId: number
  division: string
  /** YYYYMM. */
  yymm: number
  /** Queue addresses shared by several NIKs too: only after the explicit checkbox (D-123 (5)). */
  allowDuplicateEmail?: boolean
  /** RFC 3339; empty = due now. */
  scheduledAt?: string
  /**
   * Idempotency-Key (D-19, required by the backend). Keep the same value to repeat the same submit (e.g. after a
   * timeout) so the batch is created once; omitted = a fresh UUID per call.
   */
  idempotencyKey?: string
}

export interface CancelDistributionVars {
  /** Batch id. */
  id: number
  /** 5..500 characters, audited. */
  reason: string
}

export type RetryFailedDistributionVars = CancelDistributionVars

export interface ResendDistributionItemVars {
  /** Item id. */
  id: number
  /** 5..500 characters, audited. */
  reason: string
  /** Required to resend an item EXCLUDED for a shared address. */
  allowDuplicateEmail?: boolean
}

/** Reason rule shared with the BFF and the proto (min_len 5, max_len 500). */
export const DISTRIBUTION_REASON_MIN = 5
export const DISTRIBUTION_REASON_MAX = 500

export function isValidDistributionReason(reason: string): boolean {
  const n = reason.trim().length
  return n >= DISTRIBUTION_REASON_MIN && n <= DISTRIBUTION_REASON_MAX
}

export function distributionCancelPath(id: number): string {
  return `/api/v1/payroll/distributions/${id}/cancel`
}

export function distributionRetryFailedPath(id: number): string {
  return `/api/v1/payroll/distributions/${id}/retry-failed`
}

export function distributionItemResendPath(itemId: number): string {
  return `/api/v1/payroll/distributions/items/${itemId}/resend`
}

function newIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `dist-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function useDistributionMutation<V, R>(run: (vars: V) => Promise<R>, okMessage: (r: R) => string, failMessage: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: payrollDistributionKeys.all })
      toast.success(okMessage(r))
    },
    onError: (error: Error) => {
      toast.error(error.message || failMessage)
    },
  })
}

/** Queues a SLIP_GAJI batch of one APPROVED/CLOSED period; the result carries the pre-check counts and NIK lists. */
export const useCreateDistribution = () =>
  useDistributionMutation(
    async ({ idempotencyKey, ...body }: CreateDistributionVars) =>
      CreateDistributionResponse.fromJSON(
        await apiClient.post<unknown>(distributionsWritePath, body, {
          headers: { "Idempotency-Key": idempotencyKey || newIdempotencyKey() },
          retries: 0,
        })
      ),
    (r) => `Batch distribusi dibuat: ${r.queued} dari ${r.total} slip masuk antrean`,
    "Failed to create distribution batch"
  )

export const useCancelDistribution = () =>
  useDistributionMutation(
    async ({ id, reason }: CancelDistributionVars) =>
      CancelDistributionResponse.fromJSON(await apiClient.post<unknown>(distributionCancelPath(id), { reason: reason.trim() }, { retries: 0 })),
    () => "Batch distribusi dibatalkan",
    "Failed to cancel distribution batch"
  )

export const useRetryFailedDistribution = () =>
  useDistributionMutation(
    async ({ id, reason }: RetryFailedDistributionVars) =>
      RetryFailedDistributionResponse.fromJSON(
        await apiClient.post<unknown>(distributionRetryFailedPath(id), { reason: reason.trim() }, { retries: 0 })
      ),
    (r) => `${r.retried} slip gagal dimasukkan ke antrean lagi`,
    "Failed to retry failed distribution items"
  )

export const useResendDistributionItem = () =>
  useDistributionMutation(
    async ({ id, reason, allowDuplicateEmail }: ResendDistributionItemVars) =>
      ResendDistributionItemResponse.fromJSON(
        await apiClient.post<unknown>(
          distributionItemResendPath(id),
          { reason: reason.trim(), allowDuplicateEmail: allowDuplicateEmail ?? false },
          { retries: 0 }
        )
      ),
    () => "Slip dikirim ulang: item baru masuk antrean",
    "Failed to resend distribution item"
  )
