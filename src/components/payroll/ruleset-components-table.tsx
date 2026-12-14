"use client"

import { DataTable, type ColumnDef } from "@/components/shared"
import type { RuleComponent } from "@/types/generated/payroll/v1/ruleset"

import { RuleSetEffectiveBadge } from "./ruleset-constants-table"

/** Pretty-print a params JSON string; text that is not valid JSON is shown as it came. */
export function formatRuleParams(paramsJson: string): string {
  if (!paramsJson) return ""
  try {
    return JSON.stringify(JSON.parse(paramsJson), null, 2)
  } catch {
    return paramsJson
  }
}

interface RuleSetComponentsTableProps {
  data: RuleComponent[]
  isLoading?: boolean
  filtered: boolean
}

/** Rule set components with formula and formatted params (read-only). */
export function RuleSetComponentsTable({ data, isLoading, filtered }: RuleSetComponentsTableProps) {
  const columns: ColumnDef<RuleComponent>[] = [
    { id: "type", header: "Type", cell: (r) => r.type || "-" },
    { id: "component", header: "Component", cell: (r) => `${r.id} - ${r.name || "-"}` },
    { id: "division", header: "Division", cell: (r) => r.division || "All" },
    { id: "formula", header: "Formula", cell: (r) => <code className="text-xs">{r.formula || "-"}</code> },
    {
      id: "params",
      header: "Params",
      hideOnMobile: true,
      cell: (r) => {
        const text = formatRuleParams(r.paramsJson)
        return text ? <pre className="max-w-[320px] overflow-x-auto whitespace-pre text-xs">{text}</pre> : "-"
      },
    },
    { id: "remark", header: "Remark", hideOnMobile: true, cell: (r) => r.remarkTpl || "-" },
    { id: "effective", header: "Applied", cell: (r) => <RuleSetEffectiveBadge effective={r.effective} filtered={filtered} /> },
  ]
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.type}|${r.id}|${r.division}`}
      isLoading={isLoading}
      emptyMessage="No components"
      emptyDescription="This rule set has no components for the selected division"
    />
  )
}
