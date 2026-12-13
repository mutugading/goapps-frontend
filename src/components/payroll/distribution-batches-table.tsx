"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { DistributionBatch } from "@/types/generated/payroll/v1/distribution"

import { formatYymm, type StatusVariant } from "./payroll-format"

export const DISTRIBUTION_DOC_TYPES = ["SLIP_GAJI", "THR", "BONUS"] as const
export const DISTRIBUTION_BATCH_STATUSES = ["DRAFT", "RUNNING", "DONE", "CANCELLED", "SUPERSEDED"] as const

export function distributionBatchStatusVariant(status: string): StatusVariant {
  switch (status) {
    case "DONE":
      return "default"
    case "RUNNING":
      return "secondary"
    case "CANCELLED":
      return "destructive"
    default:
      return "outline"
  }
}

export function formatDistributionTime(iso: string): string {
  if (!iso) return "-"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { timeZone: "Asia/Jakarta" })
}

interface DistributionBatchesTableProps {
  data: DistributionBatch[]
  isLoading?: boolean
  /** Id of the batch whose detail is open. */
  selectedId?: number
  onSelect: (id: number) => void
}

/** Read-only slip-mail batch list (T142, D-99 (6)); newest first as the backend sends it. */
export function DistributionBatchesTable({ data, isLoading, selectedId, onSelect }: DistributionBatchesTableProps) {
  const columns: ColumnDef<DistributionBatch>[] = [
    { id: "id", header: "Batch", cell: (r) => `#${r.id}` },
    { id: "docType", header: "Type", cell: (r) => r.docType || "-" },
    { id: "yymm", header: "Period", cell: (r) => (r.yymm > 0 ? formatYymm(r.yymm) : "-") },
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "status", header: "Status", cell: (r) => <Badge variant={distributionBatchStatusVariant(r.status)}>{r.status || "-"}</Badge> },
    {
      id: "progress",
      header: "Sent / total",
      cell: (r) => <span className="tabular-nums">{`${r.sent} / ${r.total}`}</span>,
    },
    { id: "failed", header: "Failed", hideOnMobile: true, cell: (r) => String(r.failed) },
    { id: "blocked", header: "Blocked", hideOnMobile: true, cell: (r) => String(r.blocked) },
    { id: "createdAt", header: "Created", hideOnMobile: true, cell: (r) => formatDistributionTime(r.createdAt) },
    {
      id: "detail",
      header: "",
      cell: (r) => (
        <Button
          variant={r.id === selectedId ? "secondary" : "outline"}
          size="sm"
          aria-label={`Detail batch ${r.id}`}
          aria-pressed={r.id === selectedId}
          onClick={() => onSelect(r.id)}
        >
          Detail
        </Button>
      ),
    },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No distribution batches found"
      emptyDescription="Adjust the filters"
    />
  )
}
