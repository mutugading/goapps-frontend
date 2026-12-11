"use client"

import { ChevronDown, ChevronRight } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { Company, Division } from "@/types/generated/payroll/v1/master"

interface CompaniesTableProps {
  data: Company[]
  isLoading?: boolean
  /** Company whose divisions are open (0/undefined = none). */
  selectedId?: number
  onSelect: (companyId: number) => void
}

/** Read-only company list (T117); NPWP is shown exactly as the backend sends it (D-94 (2)). */
export function CompaniesTable({ data, isLoading, selectedId, onSelect }: CompaniesTableProps) {
  const columns: ColumnDef<Company>[] = [
    {
      id: "code",
      header: "Code",
      cell: (row) => {
        const open = selectedId === row.companyId
        return (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} divisions of ${row.code}`}
            className="h-auto gap-1 px-1 font-mono font-medium text-primary"
            onClick={() => onSelect(open ? 0 : row.companyId)}
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {row.code}
          </Button>
        )
      },
    },
    { id: "name", header: "Name", accessorKey: "name" },
    { id: "npwp", header: "NPWP", hideOnMobile: true, cell: (row) => row.npwp || "-" },
    { id: "baseCurrency", header: "Currency", cell: (row) => row.baseCurrency || "-" },
    {
      id: "active",
      header: "Status",
      cell: (row) => <Badge variant={row.active ? "default" : "secondary"}>{row.active ? "Active" : "Inactive"}</Badge>,
    },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(row) => String(row.companyId)}
      isLoading={isLoading}
      emptyMessage="No companies found"
    />
  )
}

/** Divisions of the opened company. */
export function DivisionsTable({ data, isLoading }: { data: Division[]; isLoading?: boolean }) {
  const columns: ColumnDef<Division>[] = [
    { id: "code", header: "Code", cell: (row) => <span className="font-mono">{row.code}</span> },
    { id: "name", header: "Name", accessorKey: "name" },
  ]
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(row) => `${row.companyId}:${row.code}`}
      isLoading={isLoading}
      emptyMessage="No divisions found"
    />
  )
}
