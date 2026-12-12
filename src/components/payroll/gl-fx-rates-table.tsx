"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { FxRate } from "@/types/generated/payroll/v1/gl"

/** Read-only FX rates, newest first. The rate is the full-precision decimal string, never rounded (T129, D-97 (5)). */
export function GLFxRatesTable({ data, isLoading }: { data: FxRate[]; isLoading?: boolean }) {
  const columns: ColumnDef<FxRate>[] = [
    { id: "rateDate", header: "Date", cell: (r) => r.rateDate },
    { id: "pair", header: "Pair", cell: (r) => `${r.fromCcy}/${r.toCcy}` },
    { id: "rateType", header: "Type", cell: (r) => <Badge variant="outline">{r.rateType || "-"}</Badge> },
    { id: "rate", header: "Rate", cell: (r) => <span className="font-mono tabular-nums">{r.rate}</span> },
    { id: "source", header: "Source", hideOnMobile: true, cell: (r) => r.source || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => `${r.rateDate}|${r.fromCcy}|${r.toCcy}|${r.rateType}`}
      isLoading={isLoading}
      emptyMessage="No FX rates found"
      emptyDescription="Adjust the filters"
    />
  )
}
