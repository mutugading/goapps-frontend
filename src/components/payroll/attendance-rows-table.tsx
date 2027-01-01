"use client"

import { DataTable, type ColumnDef } from "@/components/shared"
import type { AttSnapshotRow } from "@/types/generated/payroll/v1/attendance"

/** Frozen MPAR columns of one row, as sent (every value is a string). Opened per row, closed by default. */
function RowColumns({ data }: { data: Record<string, string> }) {
  const entries = Object.entries(data)
  if (entries.length === 0) return <span className="text-muted-foreground">-</span>
  return (
    <details>
      <summary className="cursor-pointer text-xs text-muted-foreground">{`${entries.length} column(s)`}</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-muted-foreground">{k}</dt>
            <dd className="tabular-nums">{v === "" ? "-" : v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

interface AttSnapshotRowsTableProps {
  data: AttSnapshotRow[]
  isLoading?: boolean
}

/** Rows of one snapshot (T153, D-103 (4)): kind, NIK, name, derived-fail flags and the frozen columns. */
export function AttSnapshotRowsTable({ data, isLoading }: AttSnapshotRowsTableProps) {
  const columns: ColumnDef<AttSnapshotRow>[] = [
    { id: "kind", header: "Kind", cell: (r) => r.kind },
    { id: "nik", header: "NIK", cell: (r) => r.nik },
    { id: "nama", header: "Name", cell: (r) => r.nama || "-" },
    { id: "premi", header: "Premi fail", hideOnMobile: true, cell: (r) => (r.premiFail === undefined ? "-" : r.premiFail) },
    { id: "beras", header: "Beras fail", hideOnMobile: true, cell: (r) => (r.berasFail === undefined ? "-" : r.berasFail) },
    { id: "data", header: "Columns", cell: (r) => <RowColumns data={r.data} /> },
  ]
  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r, i) => `${r.kind}|${r.nik}|${i}`}
      isLoading={isLoading}
      emptyMessage="No rows found"
      emptyDescription="This snapshot has no rows for the selected kind and NIK"
    />
  )
}
