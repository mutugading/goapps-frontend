"use client"

import { CalendarX, Pencil } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef, type RowAction } from "@/components/shared"
import type { GLSetup } from "@/types/generated/payroll/v1/gl"

import { formatYymm } from "./payroll-format"

/** validTo 0 = open-ended. */
export function formatGLValidity(from: number, to: number): string {
  return `${formatYymm(from)} - ${to > 0 ? formatYymm(to) : "open"}`
}

interface GLSetupsTableProps {
  data: GLSetup[]
  isLoading?: boolean
  /** Row actions (T136, D-98 (7)) appear only when the handler is given: the page passes them only with the write permission. */
  onEdit?: (row: GLSetup) => void
  onClose?: (row: GLSetup) => void
}

/** GL setup rows (T129, D-97 (6)); values are shown exactly as the backend sends them. */
export function GLSetupsTable({ data, isLoading, onEdit, onClose }: GLSetupsTableProps) {
  const actions: RowAction<GLSetup>[] = []
  if (onEdit) actions.push({ id: "edit", label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: onEdit })
  if (onClose) actions.push({ id: "close", label: "Close", icon: <CalendarX className="h-4 w-4" />, onClick: onClose })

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
      actions={actions.length > 0 ? actions : undefined}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No GL setup rows found"
      emptyDescription="Adjust the filters"
    />
  )
}
