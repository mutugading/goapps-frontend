"use client"

// Component template of one level (T116, D-94 (5)). Amounts are shown as sent by the backend (D-94 (2)).

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { TemplateItem } from "@/types/generated/payroll/v1/component"

export function TemplateTable({ items }: { items: TemplateItem[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Code</TableHead>
          <TableHead>Name</TableHead>
          <TableHead>F/D</TableHead>
          <TableHead>Tax</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Tax paid by company</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((it) => (
          <TableRow key={it.componentSysid}>
            <TableCell className="font-mono font-medium">{it.componentCode}</TableCell>
            <TableCell>{it.componentName}</TableCell>
            <TableCell>{it.sts || "-"}</TableCell>
            <TableCell>{it.tax}</TableCell>
            <TableCell className="text-right font-mono">{it.amount || "-"}</TableCell>
            <TableCell>{it.taxPaidCompany || "-"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
