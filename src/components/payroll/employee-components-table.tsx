"use client"

// Components attached to one employee (T115, D-94 (4)): read-only. Amounts are shown as sent by the backend,
// including the masked literal "***" (D-94 (2)); frontend never guesses masked values.

import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { usePayrollEmployeeComponents } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import type { EmployeeComponent } from "@/types/generated/payroll/v1/employee_component"

import { formatYymm } from "./payroll-format"

const FROZEN = 1

/** yymm range; 0 = open end shown as "-". */
export function formatValidity(from: number, to: number): string {
  const f = from === 0 ? "-" : formatYymm(from)
  const t = to === 0 ? "-" : formatYymm(to)
  return `${f} to ${t}`
}

/** Hides frozen rows (frz_flag 1) unless `showFrozen`. */
export function filterEmployeeComponents(items: EmployeeComponent[], showFrozen: boolean): EmployeeComponent[] {
  return showFrozen ? items : items.filter((c) => c.frzFlag !== FROZEN)
}

export function EmployeeComponentsTable({ nik, division }: { nik: string; division?: string }) {
  const [showFrozen, setShowFrozen] = useState(false)
  const query = usePayrollEmployeeComponents(nik, division)

  if (query.isLoading) return <div className="h-16 animate-pulse rounded-md bg-muted" />
  if (query.isError) {
    const forbidden = query.error instanceof ApiError && query.error.statusCode === 403
    return (
      <p role="alert" className="text-sm text-destructive">
        {forbidden
          ? "You do not have access to employee components (payroll.master.employee.view)."
          : query.error instanceof Error
            ? query.error.message
            : "Failed to load employee components"}
      </p>
    )
  }

  const all = query.data?.items ?? []
  const rows = filterEmployeeComponents(all, showFrozen)
  const frozenCount = all.length - filterEmployeeComponents(all, false).length

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Switch id="show-frozen" checked={showFrozen} onCheckedChange={setShowFrozen} />
        <Label htmlFor="show-frozen" className="text-sm">
          Show frozen{frozenCount > 0 ? ` (${frozenCount})` : ""}
        </Label>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No components attached.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>F/D</TableHead>
              <TableHead>Tax</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Tax paid by company</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Valid (yyyy-mm)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.componentSysid}>
                <TableCell className="font-mono font-medium">{c.componentCode}</TableCell>
                <TableCell>{c.componentName}</TableCell>
                <TableCell>{c.sts || "-"}</TableCell>
                <TableCell>{c.tax}</TableCell>
                <TableCell className="text-right font-mono">{c.amount || "-"}</TableCell>
                <TableCell>{c.taxPaidCompany || "-"}</TableCell>
                <TableCell>
                  {c.frzFlag === FROZEN ? <Badge variant="secondary">Frozen</Badge> : <Badge>Active</Badge>}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{c.source || "-"}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatValidity(c.validFrom, c.validTo)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
