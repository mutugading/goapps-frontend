"use client"

// TQM sample attachment hooks. Upload sends base64 (`fileContent`) as JSON through the BFF; download opens a presigned URL (5 min).

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient } from "@/lib/api"
import { NO_RETRY } from "@/hooks/finance/use-tqm-sample-request"
import { validateAttachmentFile } from "@/types/finance/tqm-sample-shipment"
import {
  GetTqmSampleAttachmentDownloadURLResponse,
  ListTqmSampleAttachmentsResponse,
} from "@/types/generated/finance/v1/tqm_sample_attachment"

const BASE = "/api/v1/finance/tqm-sample/attachments"
export const tqmAttachmentKeys = {
  all: ["finance", "tqm-sample-attachment"] as const,
  list: (requestId: number) => ["finance", "tqm-sample-attachment", "list", requestId] as const,
}

export function useTqmSampleAttachments(requestId: number) {
  return useQuery({
    queryKey: tqmAttachmentKeys.list(requestId),
    enabled: requestId > 0,
    queryFn: async () => ListTqmSampleAttachmentsResponse.fromJSON(await apiClient.get<unknown>(`${BASE}?requestId=${requestId}`)).data,
  })
}

/** File -> base64 in chunks (a single String.fromCharCode(...bytes) overflows the stack on large files). */
export async function fileToBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let bin = ""
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function useUploadAttachment() {
  const qc = useQueryClient()
  return useMutation({
    /** variantId 0 = request-level file. */
    mutationFn: async (d: { requestId: number; variantId: number; file: File }) => {
      const err = validateAttachmentFile(d.file)
      if (err) throw new Error(err)
      await apiClient.post<unknown>(
        BASE,
        { requestId: d.requestId, variantId: d.variantId, filename: d.file.name, mimeType: d.file.type, fileContent: await fileToBase64(d.file) },
        NO_RETRY
      )
    },
    onSuccess: () => { toast.success("File diunggah"); qc.invalidateQueries({ queryKey: tqmAttachmentKeys.all }) },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Gagal mengunggah"),
  })
}

export function useDeleteAttachment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (attachmentId: number) => { await apiClient.delete<unknown>(`${BASE}/${attachmentId}`, NO_RETRY) },
    onSuccess: () => { toast.success("File dihapus"); qc.invalidateQueries({ queryKey: tqmAttachmentKeys.all }) },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Gagal menghapus"),
  })
}

export function useDownloadAttachment() {
  return useMutation({
    mutationFn: async (attachmentId: number) =>
      GetTqmSampleAttachmentDownloadURLResponse.fromJSON(await apiClient.get<unknown>(`${BASE}/${attachmentId}/download`)).url,
    onSuccess: (url) => { window.open(url, "_blank", "noopener,noreferrer") },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Gagal mengunduh"),
  })
}
