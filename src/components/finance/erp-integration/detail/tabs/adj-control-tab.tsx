"use client"

import { useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useErpAdjControlReport, useExportErpAdjControlReport } from "@/hooks/finance/use-erp-integration"
import { usePermission } from "@/lib/hooks/use-permission"
import type { ErpAdjControlRow } from "@/types/finance/erp-integration"

import { ErpPager, useErpPaging } from "../erp-pager"

const ALL = "__all__"
const FLAGS = ["NOT_COVERED", "RATE_GT_20", "POSTED"]
const num = "text-right font-mono text-xs whitespace-nowrap"

const blank = (v: string) => v === "" || Number.isNaN(Number(v))
const fmt = (v: string, dp: number) =>
  blank(v) ? "" : Number(v).toLocaleString("id-ID", { minimumFractionDigits: dp, maximumFractionDigits: dp })
const rate = (v: string) => fmt(v, 5)
const money = (v: string) => fmt(v, 2)
const qty = (v: string) => fmt(v, 2)

function FlagBadge({ flag }: { flag: string }) {
  if (flag === "POSTED") return <Badge variant="outline" className="border-amber-500 text-amber-700">{flag}</Badge>
  return <Badge variant="destructive">{flag}</Badge>
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="font-mono text-sm">{value}</div>
    </Card>
  )
}

function matches(r: ErpAdjControlRow, q: string) {
  return !q || [r.txnCode, r.itemCode, r.itemName, r.grade1, r.grade2].some((s) => s.toLowerCase().includes(q))
}

export function AdjControlTab({ batchId }: { batchId: number }) {
  const { hasPermission } = usePermission()
  const [flag, setFlag] = useState("")
  const [search, setSearch] = useState("")
  const paging = useErpPaging()
  const params = flag ? { flag } : undefined // export keeps the filter only
  const { data } = useErpAdjControlReport(batchId, params)
  const exp = useExportErpAdjControlReport()

  const q = search.trim().toLowerCase()
  const filtered = useMemo(() => (data?.rows ?? []).filter((r) => matches(r, q)), [data, q])
  const totalPages = Math.max(1, Math.ceil(filtered.length / paging.pageSize))
  const page = Math.min(paging.page, totalPages)
  const rows = filtered.slice((page - 1) * paging.pageSize, page * paging.pageSize)
  const t = data?.totals

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Report ini menampilkan rate &amp; value yang akan dipasang ke OT_ADJ_ITEM saat VALUATE. Validasi sebelum menjalankan VALUATE.
      </p>
      {t && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-8" data-testid="adj-control-totals">
          <Stat label="Rows" value={t.rowCount.toLocaleString("id-ID")} />
          <Stat label="Qty kg" value={qty(t.qtyKg) || "-"} />
          <Stat label="Old value" value={money(t.oldValue) || "-"} />
          <Stat label="New value" value={money(t.newValue) || "-"} />
          <Stat label="Δ" value={money(t.delta) || "-"} />
          <Stat label="NOT_COVERED" value={t.notCoveredCount} />
          <Stat label="RATE_GT_20" value={t.rateGt20Count} />
          <Stat label="POSTED" value={t.postedCount} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Search control report"
          placeholder="Search txn / item / grade"
          maxLength={64}
          className="h-8 w-[220px] text-xs"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            paging.reset()
          }}
        />
        <Select
          value={flag || ALL}
          onValueChange={(v) => {
            setFlag(v === ALL ? "" : v)
            paging.reset()
          }}
        >
          <SelectTrigger aria-label="Flag" className="h-8 w-[180px] text-xs">
            <SelectValue placeholder="Flag" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Flag: all</SelectItem>
            {FLAGS.map((f) => (
              <SelectItem key={f} value={f}>
                {f}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasPermission("finance.cost.erpintegration.export") && (
          <Button size="sm" variant="outline" disabled={exp.isPending} onClick={() => exp.mutate({ batchId, params })}>
            Export XLSX
          </Button>
        )}
      </div>
      <Card className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Txn</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Item name</TableHead>
              <TableHead>Grade 1</TableHead>
              <TableHead>Grade 2</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead className="text-right">Qty kg</TableHead>
              <TableHead className="text-right">Rate lama (min–max)</TableHead>
              <TableHead className="text-right">Value lama</TableHead>
              <TableHead className="text-right">Rate baru</TableHead>
              <TableHead className="text-right">Value baru</TableHead>
              <TableHead className="text-right">Δ</TableHead>
              <TableHead>Flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={13} className="py-6 text-center text-sm text-muted-foreground">
                  Tidak ada data
                </TableCell>
              </TableRow>
            )}
            {rows.map((r, i) => (
              <TableRow key={`${r.txnCode}-${r.itemCode}-${r.grade1}-${r.grade2}-${i}`}>
                <TableCell className="font-mono text-xs">{r.txnCode}</TableCell>
                <TableCell className="font-mono text-xs">{r.itemCode}</TableCell>
                <TableCell className="text-xs">{r.itemName}</TableCell>
                <TableCell className="text-xs">{r.grade1}</TableCell>
                <TableCell className="text-xs">{r.grade2}</TableCell>
                <TableCell className={num}>{r.itemCount.toLocaleString("id-ID")}</TableCell>
                <TableCell className={num}>{qty(r.qtyKg)}</TableCell>
                <TableCell className={num}>
                  {blank(r.oldMinRate) && blank(r.oldMaxRate) ? "" : `${rate(r.oldMinRate)} – ${rate(r.oldMaxRate)}`}
                </TableCell>
                <TableCell className={num}>{money(r.oldValue)}</TableCell>
                <TableCell className={num}>{rate(r.newRate)}</TableCell>
                <TableCell className={num}>{money(r.newValue)}</TableCell>
                <TableCell className={num}>{money(r.delta)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {r.flags.map((f) => (
                      <FlagBadge key={f} flag={f} />
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <ErpPager
        paging={paging}
        pagination={{ currentPage: page, pageSize: paging.pageSize, totalItems: filtered.length, totalPages }}
      />
    </div>
  )
}
