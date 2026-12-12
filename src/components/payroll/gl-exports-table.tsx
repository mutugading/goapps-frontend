"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { GLExport } from "@/types/generated/payroll/v1/gl"
import type { Company } from "@/types/generated/payroll/v1/master"

import { formatNominal, formatYymm } from "./payroll-format"

export function glExportStatusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  return status === "FINAL" ? "default" : status === "VOID" ? "destructive" : "outline"
}

function formatGeneratedAt(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-GB", { timeZone: "Asia/Jakarta" })
}

interface GLExportsTableProps {
  data: GLExport[]
  isLoading?: boolean
  companies?: Company[]
}

/** Read-only GL export history (T129, D-97 (6)); totals are the backend's decimal strings ("***" when masked). */
export function GLExportsTable({ data, isLoading, companies = [] }: GLExportsTableProps) {
  const codeOf = (id: number) => companies.find((c) => c.companyId === id)?.code || `#${id}`
  const columns: ColumnDef<GLExport>[] = [
    { id: "generatedAt", header: "Generated", cell: (r) => formatGeneratedAt(r.generatedAt) },
    { id: "company", header: "Company", hideOnMobile: true, cell: (r) => codeOf(r.companyId) },
    { id: "yymm", header: "Period", cell: (r) => formatYymm(r.yymm) },
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "journalType", header: "Journal", hideOnMobile: true, cell: (r) => r.journalType || "-" },
    { id: "status", header: "Status", cell: (r) => <Badge variant={glExportStatusVariant(r.status)}>{r.status || "-"}</Badge> },
    { id: "rows", header: "Rows", cell: (r) => String(r.rowCount) },
    { id: "debit", header: "Total debit", cell: (r) => <span className="tabular-nums">{formatNominal(r.totalDebit)}</span> },
    { id: "credit", header: "Total credit", cell: (r) => <span className="tabular-nums">{formatNominal(r.totalCredit)}</span> },
    { id: "by", header: "By", hideOnMobile: true, cell: (r) => r.generatedBy || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No GL exports found"
      emptyDescription="Adjust the filters"
    />
  )
}
