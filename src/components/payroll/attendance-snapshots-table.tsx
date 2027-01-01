"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { AttSnapshot } from "@/types/generated/payroll/v1/attendance"

import { formatDistributionTime } from "./distribution-batches-table"
import { formatYymm } from "./payroll-format"

export const ATT_ROW_KINDS = ["REKAP", "ADD", "SCH"] as const

/** "REKAP 120 / ADD 3"; kinds absent from the map are 0 and left out. */
export function formatRowCounts(counts: Record<string, number>): string {
  const parts = ATT_ROW_KINDS.filter((k) => (counts[k] ?? 0) > 0).map((k) => `${k} ${counts[k]}`)
  return parts.length > 0 ? parts.join(" / ") : "-"
}

interface AttSnapshotsTableProps {
  data: AttSnapshot[]
  isLoading?: boolean
  /** Id of the snapshot whose rows are open. */
  selectedId?: number
  onSelect: (id: number) => void
}

/** Read-only attendance snapshot list (T153, D-103 (4)); newest id first as the backend sends it. */
export function AttSnapshotsTable({ data, isLoading, selectedId, onSelect }: AttSnapshotsTableProps) {
  const columns: ColumnDef<AttSnapshot>[] = [
    { id: "id", header: "ID", cell: (r) => `#${r.id}` },
    { id: "yymm", header: "Period", cell: (r) => (r.yymm > 0 ? formatYymm(r.yymm) : "-") },
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "source", header: "Source", cell: (r) => <Badge variant={r.source === "SYNC" ? "default" : "secondary"}>{r.source || "-"}</Badge> },
    { id: "rows", header: "Rows", hideOnMobile: true, cell: (r) => formatRowCounts(r.rowCounts) },
    { id: "locked", header: "Locked", hideOnMobile: true, cell: (r) => (r.locked ? "Yes" : "No") },
    { id: "runs", header: "Runs", hideOnMobile: true, cell: (r) => (r.runIds.length > 0 ? r.runIds.map((x) => `#${x}`).join(", ") : "-") },
    { id: "created", header: "Created", hideOnMobile: true, cell: (r) => `${r.createdBy || "-"} - ${formatDistributionTime(r.createdAt)}` },
    {
      id: "detail",
      header: "",
      cell: (r) => (
        <Button
          variant={r.id === selectedId ? "secondary" : "outline"}
          size="sm"
          aria-label={`Detail snapshot ${r.id}`}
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
      emptyMessage="No snapshots found"
      emptyDescription="No attendance snapshot matches the filters"
    />
  )
}
