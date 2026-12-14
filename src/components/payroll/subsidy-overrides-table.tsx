"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { SubsidyOverride } from "@/types/generated/payroll/v1/subsidy"

import { formatNominal, formatYymm } from "./payroll-format"

interface SubsidyOverridesTableProps {
  data: SubsidyOverride[]
  isLoading?: boolean
}

/** Read-only subsidy overrides of one period (T160, D-104 (4)(6)); amount is shown as the backend sent it ("***" when masked). */
export function SubsidyOverridesTable({ data, isLoading }: SubsidyOverridesTableProps) {
  const columns: ColumnDef<SubsidyOverride>[] = [
    { id: "yymm", header: "Period", cell: (r) => formatYymm(r.yymm) },
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "nik", header: "NIK", cell: (r) => r.nik || "-" },
    { id: "rule", header: "Rule", hideOnMobile: true, cell: (r) => r.ruleName || (r.ruleId > 0 ? `#${r.ruleId}` : "-") },
    { id: "action", header: "Action", cell: (r) => <Badge variant="outline">{r.action || "-"}</Badge> },
    { id: "amount", header: "Amount", cell: (r) => formatNominal(r.amount) },
    { id: "reason", header: "Reason", hideOnMobile: true, cell: (r) => r.reason || "-" },
    { id: "createdBy", header: "Created by", hideOnMobile: true, cell: (r) => r.createdBy || "-" },
    { id: "approvedBy", header: "Approved by", hideOnMobile: true, cell: (r) => r.approvedBy || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.division}|${r.nik}|${r.ruleId}`}
      isLoading={isLoading}
      emptyMessage="No subsidy overrides found"
      emptyDescription="Adjust the period or the filters"
    />
  )
}
