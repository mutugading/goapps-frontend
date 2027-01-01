"use client"

import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { usePayrollCompanies, usePayrollGLPreview } from "@/hooks/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"

import { formatNominal, formatYymm } from "./payroll-format"

interface GLPreviewDialogProps {
  period: Period | null
  onOpenChange: (open: boolean) => void
}

/**
 * Read-only journal preview of one period (T130, D-97 (3)(4)(6)): totals, per-account totals and the `upload` rows, or the
 * list of problems (code + NIK + detail). Mounted only while open, so the query is enabled only then and nothing is kept after.
 * Downloading stays with the "Export GL journal" action; this dialog never changes it.
 */
export function GLPreviewDialog({ period, onOpenChange }: GLPreviewDialogProps) {
  if (!period) return null
  return <GLPreviewBody period={period} onOpenChange={onOpenChange} />
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`font-mono text-sm font-medium tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
    </div>
  )
}

/** Difference of two decimal strings in integer minor units (no float), as a decimal string with the same scale. */
export function decimalDiff(a: string, b: string): string {
  const parse = (v: string): { neg: boolean; int: bigint; scale: number } | null => {
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(v.trim())
    if (!m) return null
    const frac = m[3] ?? ""
    return { neg: m[1] === "-", int: BigInt(m[2] + frac), scale: frac.length }
  }
  const x = parse(a)
  const y = parse(b)
  if (!x || !y) return "-"
  const scale = Math.max(x.scale, y.scale)
  const toUnits = (p: { neg: boolean; int: bigint; scale: number }) => (p.neg ? -p.int : p.int) * BigInt(10) ** BigInt(scale - p.scale)
  const d = toUnits(x) - toUnits(y)
  const neg = d < BigInt(0)
  const digits = (neg ? -d : d).toString().padStart(scale + 1, "0")
  const int = digits.slice(0, digits.length - scale)
  const frac = scale > 0 ? `.${digits.slice(digits.length - scale)}` : ""
  return `${neg ? "-" : ""}${int}${frac}`
}

function GLPreviewBody({ period, onOpenChange }: { period: Period; onOpenChange: (open: boolean) => void }) {
  const companies = usePayrollCompanies()
  const list = companies.data ?? []
  const [picked, setPicked] = useState("")
  // A single company needs no choice; with several the user picks one (the period itself carries no company).
  const companyId = list.length === 1 ? list[0].companyId : Number(picked) || 0
  const preview = usePayrollGLPreview({ companyId, yymm: period.yymm, division: period.division }, companyId > 0)
  const d = preview.data
  const diff = d ? decimalDiff(d.debit, d.credit) : ""

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Preview GL journal</DialogTitle>
          <DialogDescription>
            {formatYymm(period.yymm)} {period.division}. Read-only: nothing is saved and no export row is created; the preview is audited.
          </DialogDescription>
        </DialogHeader>

        {list.length > 1 && (
          <Select value={picked} onValueChange={setPicked}>
            <SelectTrigger className="w-64" aria-label="Company">
              <SelectValue placeholder="Select company" />
            </SelectTrigger>
            <SelectContent>
              {list.map((c) => (
                <SelectItem key={c.companyId} value={String(c.companyId)}>
                  {c.code} - {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {companyId === 0 && !companies.isLoading && !companies.isError && list.length > 1 && (
          <p className="text-sm text-muted-foreground">Select a company to preview its journal.</p>
        )}
        {companies.isError && (
          <p role="alert" className="text-sm text-destructive">
            {companies.error instanceof Error ? companies.error.message : "Failed to load companies"}
          </p>
        )}
        {(companies.isLoading || preview.isLoading) && <p className="text-sm text-muted-foreground">Loading...</p>}
        {preview.isError && (
          // BUSINESS_RULE and other failures: the backend message as is.
          <p role="alert" className="text-sm text-destructive">
            {preview.error instanceof Error ? preview.error.message : "Failed to preview GL journal"}
          </p>
        )}

        {d && d.problems.length > 0 && (
          <div role="alert" className="space-y-2">
            <p className="text-sm font-medium text-destructive">
              The journal cannot be built: {d.problems.length} problem(s). Fix them, then export.
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>NIK</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.problems.map((p, i) => (
                  <TableRow key={`${p.code}-${p.nik}-${i}`}>
                    <TableCell className="font-mono">{p.code}</TableCell>
                    <TableCell className="font-mono">{p.nik || "-"}</TableCell>
                    <TableCell>{p.detail || "-"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {d && d.problems.length === 0 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Total debit (FC)" value={formatNominal(d.debit)} />
              <Stat label="Total credit (FC)" value={formatNominal(d.credit)} />
              <Stat label="Difference" value={formatNominal(diff)} tone={/^-?0(\.0+)?$/.test(diff) ? undefined : "bad"} />
              <Stat label="Employees (NIK)" value={String(d.nikCount)} />
              <Stat label="Net pay" value={formatNominal(d.netPay)} />
              <Stat label="BOOK rate" value={d.rate || "-"} />
              <Stat label="Debit (LC)" value={formatNominal(d.lcDebit)} />
              <Stat label="Credit (LC)" value={formatNominal(d.lcCredit)} />
            </div>

            <div>
              <h3 className="mb-1 text-sm font-medium">Totals per account</h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Main</TableHead>
                    <TableHead>Sub</TableHead>
                    <TableHead>D/C</TableHead>
                    <TableHead className="text-right">Rows</TableHead>
                    <TableHead className="text-right">FC</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.accountTotals.map((t) => (
                    <TableRow key={`${t.main}-${t.sub}-${t.drcr}`}>
                      <TableCell className="font-mono">{t.main}</TableCell>
                      <TableCell className="font-mono">{t.sub || "-"}</TableCell>
                      <TableCell><Badge variant="outline">{t.drcr}</Badge></TableCell>
                      <TableCell className="text-right tabular-nums">{t.rows}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{formatNominal(t.fc)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div>
              <h3 className="mb-1 text-sm font-medium">Journal rows ({d.rows.length})</h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dept</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Group</TableHead>
                    <TableHead>Main</TableHead>
                    <TableHead>Sub</TableHead>
                    <TableHead>D/C</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">FC</TableHead>
                    <TableHead className="text-right">LC</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.rows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell>{r.dept || "-"}</TableCell>
                      <TableCell>{r.status || "-"}</TableCell>
                      <TableCell>{r.group || "-"}</TableCell>
                      <TableCell className="font-mono">{r.main}</TableCell>
                      <TableCell className="font-mono">{r.sub || "-"}</TableCell>
                      <TableCell>{r.drcr}</TableCell>
                      <TableCell>{r.desc || "-"}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{formatNominal(r.fc)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{formatNominal(r.lc)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
