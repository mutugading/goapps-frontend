"use client"

import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { Employee } from "@/types/generated/payroll/v1/master"

interface EmployeesTableProps {
  data: Employee[]
  isLoading?: boolean
}

export function EmployeesTable({ data, isLoading }: EmployeesTableProps) {
  const columns: ColumnDef<Employee>[] = [
    {
      id: "nik",
      header: "NIK",
      cell: (row) => (
        <Link
          href={`/hr/payroll/employees/${encodeURIComponent(row.nik)}`}
          className="font-mono font-medium text-primary hover:underline"
        >
          {row.nik}
        </Link>
      ),
    },
    { id: "nama", header: "Name", accessorKey: "nama" },
    { id: "division", header: "Division", accessorKey: "division" },
    { id: "level", header: "Level", hideOnMobile: true, cell: (row) => row.level || "-" },
    {
      id: "stsPayroll",
      header: "Status",
      cell: (row) =>
        row.stsPayroll === 2 ? <Badge>Active</Badge> : <Badge variant="secondary">Inactive</Badge>,
    },
    { id: "taxId", header: "PTKP", hideOnMobile: true, cell: (row) => row.taxId || "-" },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(row) => String(row.id)}
      isLoading={isLoading}
      emptyMessage="No employees found"
      emptyDescription="Adjust the filters or the search text"
    />
  )
}
