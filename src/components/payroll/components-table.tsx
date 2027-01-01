"use client"

import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { Component } from "@/types/generated/payroll/v1/component"

interface ComponentsTableProps {
  data: Component[]
  isLoading?: boolean
}

export function componentStatusVariant(status: string): "default" | "secondary" | "outline" {
  return status === "ACTIVE" ? "default" : status === "RETIRED" ? "secondary" : "outline"
}

export function ComponentsTable({ data, isLoading }: ComponentsTableProps) {
  const columns: ColumnDef<Component>[] = [
    {
      id: "code",
      header: "Code",
      cell: (row) => (
        <Link href={`/hr/payroll/components/${row.sysid}`} className="font-mono font-medium text-primary hover:underline">
          {row.code}
        </Link>
      ),
    },
    { id: "name", header: "Name", accessorKey: "name" },
    { id: "type", header: "Type", cell: (row) => row.type || "-" },
    { id: "taxClass", header: "Tax class", hideOnMobile: true, cell: (row) => row.taxClass || "-" },
    {
      id: "scope",
      header: "Divisions",
      hideOnMobile: true,
      cell: (row) => (row.scopeDivisions.length > 0 ? row.scopeDivisions.join(", ") : "All"),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <Badge variant={componentStatusVariant(row.status)}>{row.status || "-"}</Badge>,
    },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(row) => String(row.sysid)}
      isLoading={isLoading}
      emptyMessage="No components found"
      emptyDescription="Adjust the filters or the search text"
    />
  )
}
