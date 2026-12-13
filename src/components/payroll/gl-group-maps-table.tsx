"use client"

import { Pencil, Trash2 } from "lucide-react"

import { DataTable, type ColumnDef, type RowAction } from "@/components/shared"
import type { GLGroupMap } from "@/types/generated/payroll/v1/gl"

interface GLGroupMapsTableProps {
  data: GLGroupMap[]
  isLoading?: boolean
  /** Row actions (T136, D-98 (7)) appear only when the handler is given: the page passes them only with the write permission. */
  onEdit?: (row: GLGroupMap) => void
  onDelete?: (row: GLGroupMap) => void
}

/** Level/department to GL group map (T129, D-97 (6)). */
export function GLGroupMapsTable({ data, isLoading, onEdit, onDelete }: GLGroupMapsTableProps) {
  const actions: RowAction<GLGroupMap>[] = []
  if (onEdit) actions.push({ id: "edit", label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: onEdit })
  if (onDelete) actions.push({ id: "delete", label: "Delete", icon: <Trash2 className="h-4 w-4" />, variant: "destructive", onClick: onDelete })

  const columns: ColumnDef<GLGroupMap>[] = [
    { id: "division", header: "Division", cell: (r) => r.division || "-" },
    { id: "level", header: "Level", cell: (r) => r.level || "-" },
    { id: "deptCode", header: "Department", cell: (r) => r.deptCode || "All" },
    { id: "glGroup", header: "GL group", cell: (r) => <span className="font-mono">{r.glGroup || "-"}</span> },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      actions={actions.length > 0 ? actions : undefined}
      getRowKey={(r) => `${r.companyId}|${r.division}|${r.level}|${r.deptCode}`}
      isLoading={isLoading}
      emptyMessage="No group map rows found"
      emptyDescription="Adjust the filters"
    />
  )
}
