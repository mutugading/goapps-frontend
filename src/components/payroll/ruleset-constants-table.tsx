"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { RuleConstant } from "@/types/generated/payroll/v1/ruleset"

interface RuleSetEffectiveBadgeProps {
  effective: boolean
  /** Without a division filter every row is "used"; the badge only means something with a filter. */
  filtered: boolean
}

/** "Used" = the row the loader picks; "Overridden" = shadowed by a division row (D-103 (3)). */
export function RuleSetEffectiveBadge({ effective, filtered }: RuleSetEffectiveBadgeProps) {
  if (!filtered) return <span className="text-muted-foreground">-</span>
  return <Badge variant={effective ? "default" : "outline"}>{effective ? "Used" : "Overridden"}</Badge>
}

interface RuleSetConstantsTableProps {
  data: RuleConstant[]
  isLoading?: boolean
  filtered: boolean
}

/** Rule set constants; the value is the decimal string exactly as stored. */
export function RuleSetConstantsTable({ data, isLoading, filtered }: RuleSetConstantsTableProps) {
  const columns: ColumnDef<RuleConstant>[] = [
    { id: "key", header: "Key", cell: (r) => <code className="text-xs">{r.key}</code> },
    { id: "value", header: "Value", cell: (r) => <span className="tabular-nums">{r.value}</span> },
    { id: "division", header: "Division", cell: (r) => r.division || "All" },
    { id: "effective", header: "Applied", cell: (r) => <RuleSetEffectiveBadge effective={r.effective} filtered={filtered} /> },
  ]
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.key}|${r.division}`}
      isLoading={isLoading}
      emptyMessage="No constants"
      emptyDescription="This rule set has no constants for the selected division"
    />
  )
}
