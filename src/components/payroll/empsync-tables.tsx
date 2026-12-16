"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { EmployeeSyncItem, EmployeeSyncRun } from "@/types/generated/payroll/v1/empsync"

import { formatDistributionTime } from "./distribution-batches-table"

/** "UPDATE 3 / VALUE_DIFF 12" sorted by category; zero counts are left out. */
export function formatSyncCounts(counts: Record<string, number>): string {
  const parts = Object.keys(counts)
    .filter((k) => (counts[k] ?? 0) > 0)
    .sort()
    .map((k) => `${k} ${counts[k]}`)
  return parts.length > 0 ? parts.join(" / ") : "-"
}

/** Run mode: dry-run, applied, or apply requested but nothing written (over the change limit or failed). */
export function syncRunMode(r: Pick<EmployeeSyncRun, "apply" | "applied" | "overLimit">): { label: string; variant: "default" | "secondary" | "destructive" | "outline" } {
  if (r.applied) return { label: "Applied", variant: "default" }
  if (r.apply && r.overLimit) return { label: "Over limit", variant: "destructive" }
  if (r.apply) return { label: "Not applied", variant: "outline" }
  return { label: "Dry-run", variant: "secondary" }
}

interface SyncRunsTableProps {
  data: EmployeeSyncRun[]
  isLoading?: boolean
  selectedId?: number
  onSelect: (id: number) => void
}

/** Read-only list of `sync hris-emp` runs (T189, D-112 (1)); newest first as the backend sends it. */
export function SyncRunsTable({ data, isLoading, selectedId, onSelect }: SyncRunsTableProps) {
  const columns: ColumnDef<EmployeeSyncRun>[] = [
    { id: "id", header: "#", cell: (r) => String(r.id) },
    { id: "runAt", header: "Run at", cell: (r) => formatDistributionTime(r.runAt) },
    {
      id: "mode",
      header: "Mode",
      cell: (r) => {
        const m = syncRunMode(r)
        return <Badge variant={m.variant}>{m.label}</Badge>
      },
    },
    { id: "division", header: "Division", hideOnMobile: true, cell: (r) => r.division || "All" },
    { id: "rows", header: "HRIS / Payroll rows", hideOnMobile: true, cell: (r) => `${r.hrisRows} / ${r.payrollRows}` },
    { id: "counts", header: "Per category", hideOnMobile: true, cell: (r) => formatSyncCounts(r.counts) },
    { id: "actor", header: "Actor", hideOnMobile: true, cell: (r) => r.actor || "-" },
    {
      id: "detail",
      header: "",
      cell: (r) => (
        <Button
          variant={r.id === selectedId ? "secondary" : "outline"}
          size="sm"
          aria-label={`Detail run ${r.id}`}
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
      emptyMessage="No sync runs found"
      emptyDescription="No sync hris-emp run has been recorded for this company"
    />
  )
}

/** Read-only report items of one run (already masked by the backend). */
export function SyncItemsTable({ data, isLoading }: { data: EmployeeSyncItem[]; isLoading?: boolean }) {
  const columns: ColumnDef<EmployeeSyncItem>[] = [
    { id: "category", header: "Category", cell: (r) => <Badge variant="outline">{r.category || "-"}</Badge> },
    { id: "nik", header: "NIK", cell: (r) => r.nik || "-" },
    { id: "division", header: "Division", hideOnMobile: true, cell: (r) => r.division || "-" },
    { id: "field", header: "Field", cell: (r) => r.field || "-" },
    { id: "old", header: "Old", hideOnMobile: true, cell: (r) => r.oldValue || "-" },
    { id: "new", header: "New", hideOnMobile: true, cell: (r) => r.newValue || "-" },
    { id: "note", header: "Note", hideOnMobile: true, cell: (r) => r.note || "-" },
  ]
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No items found"
      emptyDescription="This run has no report items in the selected category"
    />
  )
}
