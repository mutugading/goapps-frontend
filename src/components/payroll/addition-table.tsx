"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { Addition, AdditionTotal } from "@/types/generated/payroll/v1/addition"

import { formatNominal, formatYymm } from "./payroll-format"

/** "T" (tunjangan) / "P" (potongan) as a readable label. */
export function formatAdditionType(type: string): string {
  switch (type) {
    case "T":
      return "T (allowance)"
    case "P":
      return "P (deduction)"
    default:
      return type || "-"
  }
}

interface AdditionsTableProps {
  data: Addition[]
  isLoading?: boolean
}

/** Read-only additions of one company + period + division (T161, D-104 (5)(6)); amount is shown as the backend sent it ("***" when masked). */
export function AdditionsTable({ data, isLoading }: AdditionsTableProps) {
  const columns: ColumnDef<Addition>[] = [
    { id: "yymm", header: "Period", cell: (r) => formatYymm(r.yymm) },
    { id: "nik", header: "NIK", cell: (r) => r.nik || "-" },
    { id: "nama", header: "Name", cell: (r) => r.nama || "-" },
    { id: "division", header: "Division", hideOnMobile: true, cell: (r) => r.division || "-" },
    { id: "type", header: "Type", cell: (r) => formatAdditionType(r.type) },
    { id: "component", header: "Component", cell: (r) => r.componentName || (r.componentId > 0 ? `#${r.componentId}` : "-") },
    { id: "amount", header: "Amount", cell: (r) => formatNominal(r.amount) },
    { id: "source", header: "Source", hideOnMobile: true, cell: (r) => <Badge variant="outline">{r.source || "-"}</Badge> },
    { id: "remarks", header: "Remarks", hideOnMobile: true, cell: (r) => r.remarks || "-" },
    { id: "createdBy", header: "Created by", hideOnMobile: true, cell: (r) => r.createdBy || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.yymm}|${r.nik}|${r.type}|${r.componentId}`}
      isLoading={isLoading}
      emptyMessage="No additions found"
      emptyDescription="Adjust the period or the filters"
    />
  )
}

/** Per-component totals over the whole filtered result (not only the loaded pages); "***" when masked. */
export function AdditionTotalsTable({ data }: { data: AdditionTotal[] }) {
  const columns: ColumnDef<AdditionTotal>[] = [
    { id: "type", header: "Type", cell: (r) => formatAdditionType(r.type) },
    { id: "component", header: "Component", cell: (r) => r.componentName || (r.componentId > 0 ? `#${r.componentId}` : "-") },
    { id: "count", header: "Rows", cell: (r) => String(r.count) },
    { id: "total", header: "Total", cell: (r) => formatNominal(r.total) },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.type}|${r.componentId}`}
      emptyMessage="No totals"
      emptyDescription="There are no additions for this selection"
    />
  )
}
