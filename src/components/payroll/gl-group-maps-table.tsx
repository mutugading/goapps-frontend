"use client"

import { DataTable, type ColumnDef } from "@/components/shared"
import type { GLGroupMap } from "@/types/generated/payroll/v1/gl"

/** Read-only level/department to GL group map (T129, D-97 (6)). */
export function GLGroupMapsTable({ data, isLoading }: { data: GLGroupMap[]; isLoading?: boolean }) {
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
      getRowKey={(r) => `${r.companyId}|${r.division}|${r.level}|${r.deptCode}`}
      isLoading={isLoading}
      emptyMessage="No group map rows found"
      emptyDescription="Adjust the filters"
    />
  )
}
