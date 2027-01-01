"use client"

import { Pencil, Trash2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef, type RowAction } from "@/components/shared"
import type { Holiday } from "@/types/generated/payroll/v1/calendar"

interface HolidaysTableProps {
  data: Holiday[]
  isLoading?: boolean
  /** Row actions (T208, D-116 (1)) appear only when given: the page passes them only with payroll.master.company.update. */
  onEdit?: (row: Holiday) => void
  onDelete?: (row: Holiday) => void
}

/** Holidays of one company-year, ascending by date, exactly as the backend sends them. */
export function HolidaysTable({ data, isLoading, onEdit, onDelete }: HolidaysTableProps) {
  const actions: RowAction<Holiday>[] = []
  if (onEdit) actions.push({ id: "edit", label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: onEdit })
  if (onDelete) actions.push({ id: "delete", label: "Delete", icon: <Trash2 className="h-4 w-4" />, onClick: onDelete, variant: "destructive" })
  const columns: ColumnDef<Holiday>[] = [
    { id: "date", header: "Date", cell: (r) => <span className="font-mono tabular-nums">{r.date}</span> },
    { id: "descr", header: "Description", cell: (r) => r.descr || "-" },
    { id: "status", header: "Status", hideOnMobile: true, cell: (r) => <Badge variant="outline">{r.status || "-"}</Badge> },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      actions={actions.length > 0 ? actions : undefined}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No holidays found"
      emptyDescription="No holiday is registered for this company and year"
    />
  )
}
