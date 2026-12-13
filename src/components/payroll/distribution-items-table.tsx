"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { DistributionItem } from "@/types/generated/payroll/v1/distribution"

import { formatDistributionTime } from "./distribution-batches-table"
import type { StatusVariant } from "./payroll-format"

export const DISTRIBUTION_ITEM_STATUSES = [
  "PENDING",
  "RENDERED",
  "QUEUED",
  "SENDING",
  "SENT",
  "FAILED",
  "FAILED_FINAL",
  "BOUNCED",
  "BLOCKED_NO_EMAIL",
  "BLOCKED_NO_PASSWORD",
  "EXCLUDED",
] as const

export function distributionItemStatusVariant(status: string): StatusVariant {
  if (status === "SENT") return "default"
  if (status.startsWith("FAILED") || status === "BOUNCED") return "destructive"
  if (status.startsWith("BLOCKED")) return "secondary"
  return "outline"
}

interface DistributionItemsTableProps {
  data: DistributionItem[]
  isLoading?: boolean
}

/** Items of one batch (T142, D-99 (4)): the email is shown exactly as sent (already masked), no amounts. */
export function DistributionItemsTable({ data, isLoading }: DistributionItemsTableProps) {
  const columns: ColumnDef<DistributionItem>[] = [
    { id: "nik", header: "NIK", cell: (r) => r.nik },
    { id: "nama", header: "Name", cell: (r) => r.nama || "-" },
    { id: "email", header: "Email", hideOnMobile: true, cell: (r) => r.emailMasked || "-" },
    { id: "status", header: "Status", cell: (r) => <Badge variant={distributionItemStatusVariant(r.status)}>{r.status || "-"}</Badge> },
    { id: "attempts", header: "Attempts", hideOnMobile: true, cell: (r) => String(r.attempts) },
    { id: "sentAt", header: "Sent at", hideOnMobile: true, cell: (r) => formatDistributionTime(r.sentAt) },
    { id: "error", header: "Last error", hideOnMobile: true, cell: (r) => r.lastError || "-" },
    { id: "resend", header: "Resend reason", hideOnMobile: true, cell: (r) => r.resendReason || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No items found"
      emptyDescription="Pick another status"
    />
  )
}
