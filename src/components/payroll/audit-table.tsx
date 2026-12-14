"use client"

import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { AuditLog } from "@/types/generated/payroll/v1/audit"

import { formatDistributionTime } from "./distribution-batches-table"

interface AuditLogsTableProps {
  data: AuditLog[]
  isLoading?: boolean
  /** Id of the entry whose before/after is open. */
  selectedId?: number
  onSelect: (id: number) => void
}

/** Read-only payroll audit log list (T159, D-104 (3)); newest id first as the backend sends it. */
export function AuditLogsTable({ data, isLoading, selectedId, onSelect }: AuditLogsTableProps) {
  const columns: ColumnDef<AuditLog>[] = [
    { id: "id", header: "#", cell: (r) => String(r.id) },
    { id: "at", header: "Time", cell: (r) => formatDistributionTime(r.at) },
    { id: "actor", header: "Actor", cell: (r) => r.actor || "-" },
    { id: "action", header: "Action", cell: (r) => r.action || "-" },
    { id: "entity", header: "Entity", hideOnMobile: true, cell: (r) => (r.entity ? (r.entityKey ? `${r.entity} / ${r.entityKey}` : r.entity) : "-") },
    { id: "division", header: "Division", hideOnMobile: true, cell: (r) => r.division || "-" },
    { id: "ip", header: "IP", hideOnMobile: true, cell: (r) => r.ip || "-" },
    {
      id: "detail",
      header: "",
      cell: (r) => (
        <Button
          variant={r.id === selectedId ? "secondary" : "outline"}
          size="sm"
          aria-label={`Detail audit ${r.id}`}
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
      emptyMessage="No audit entries found"
      emptyDescription="Adjust the filters or the date range"
    />
  )
}
