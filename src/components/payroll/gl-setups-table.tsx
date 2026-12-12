"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { GLSetup } from "@/types/generated/payroll/v1/gl"

import { formatYymm } from "./payroll-format"

/** validTo 0 = open-ended. */
export function formatGLValidity(from: number, to: number): string {
  return `${formatYymm(from)} - ${to > 0 ? formatYymm(to) : "open"}`
}

/** Read-only GL setup rows (T129, D-97 (6)); values are shown exactly as the backend sends them. */
export function GLSetupsTable({ data, isLoading }: { data: GLSetup[]; isLoading?: boolean }) {
  const columns: ColumnDef<GLSetup>[] = [
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "journalType", header: "Journal", cell: (r) => <Badge variant="outline">{r.journalType || "-"}</Badge> },
    { id: "glGroup", header: "GL group", cell: (r) => r.glGroup || "-" },
    { id: "costGroup", header: "Cost group", hideOnMobile: true, cell: (r) => r.costGroup || "All" },
    { id: "component", header: "Component", hideOnMobile: true, cell: (r) => (r.componentSysid > 0 ? `#${r.componentSysid}` : "-") },
    { id: "lineKind", header: "Line kind", cell: (r) => r.lineKind || "-" },
    {
      id: "account",
      header: "Account",
      cell: (r) => (
        <span className="font-mono">
          {r.accountMain || "-"}
          {r.accountSub ? ` / ${r.accountSub}` : ""}
          {r.subFromEmployee ? " (NIK)" : ""}
        </span>
      ),
    },
    { id: "drcr", header: "D/C", cell: (r) => r.drcr || "-" },
    { id: "description", header: "Description", hideOnMobile: true, cell: (r) => r.description || "-" },
    { id: "validity", header: "Valid", cell: (r) => formatGLValidity(r.validFrom, r.validTo) },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No GL setup rows found"
      emptyDescription="Adjust the filters"
    />
  )
}
