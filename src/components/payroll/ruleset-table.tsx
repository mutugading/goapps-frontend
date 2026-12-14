"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { RuleSet } from "@/types/generated/payroll/v1/ruleset"

import { formatDistributionTime } from "./distribution-batches-table"
import { formatYymm, type StatusVariant } from "./payroll-format"

export function ruleSetStatusVariant(status: string): StatusVariant {
  switch (status) {
    case "ACTIVE":
      return "default"
    case "DRAFT":
      return "secondary"
    default:
      return "outline"
  }
}

interface RuleSetsTableProps {
  data: RuleSet[]
  isLoading?: boolean
  /** Id of the rule set whose detail is open. */
  selectedId?: number
  onSelect: (id: number) => void
}

/** Read-only rule set list (T152, D-103 (3)); newest first as the backend sends it. */
export function RuleSetsTable({ data, isLoading, selectedId, onSelect }: RuleSetsTableProps) {
  const columns: ColumnDef<RuleSet>[] = [
    { id: "id", header: "ID", cell: (r) => `#${r.id}` },
    { id: "name", header: "Name", cell: (r) => r.name || "-" },
    { id: "effectiveFrom", header: "Effective from", cell: (r) => (r.effectiveFrom > 0 ? formatYymm(r.effectiveFrom) : "-") },
    { id: "legacyCompat", header: "Legacy compat", hideOnMobile: true, cell: (r) => (r.legacyCompat ? "Yes" : "No") },
    { id: "status", header: "Status", cell: (r) => <Badge variant={ruleSetStatusVariant(r.status)}>{r.status || "-"}</Badge> },
    {
      id: "approved",
      header: "Approved",
      hideOnMobile: true,
      cell: (r) => (r.approvedBy ? `${r.approvedBy} - ${formatDistributionTime(r.approvedAt)}` : "-"),
    },
    {
      id: "detail",
      header: "",
      cell: (r) => (
        <Button
          variant={r.id === selectedId ? "secondary" : "outline"}
          size="sm"
          aria-label={`Detail rule set ${r.id}`}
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
      emptyMessage="No rule sets found"
      emptyDescription="This company has no rule sets yet"
    />
  )
}
