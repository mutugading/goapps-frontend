"use client"

import { Suspense, useMemo, useState } from "react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/common/page-header"
import {
  A1ExportDialog,
  BankExportDialog,
  GLPreviewDialog,
  PeriodActionDialog,
  PeriodsTable,
  ReconExportDialog,
  RunsFilters,
  SlipExportDialog,
  parseYymm,
  type NikExportKind,
  type PeriodDialogAction,
  type PeriodRowAction,
  type RunsFilterValues,
} from "@/components/payroll"
import { useExportPayrollReport, usePayrollPeriods } from "@/hooks/payroll"
import { useUrlState } from "@/lib/hooks"
import type { Period } from "@/types/generated/payroll/v1/run"

const defaultFilters: RunsFilterValues = { yymm: "", division: "", status: "" }

function PeriodsPageContent() {
  const [filters, setFilters] = useUrlState<RunsFilterValues>({ defaultValues: defaultFilters })
  const [action, setAction] = useState<PeriodDialogAction | null>(null)
  const [selected, setSelected] = useState<Period | null>(null)
  const [bankPeriod, setBankPeriod] = useState<Period | null>(null)
  const [reconPeriod, setReconPeriod] = useState<Period | null>(null)
  const [glPreviewPeriod, setGlPreviewPeriod] = useState<Period | null>(null)
  const [slipPeriod, setSlipPeriod] = useState<Period | null>(null)
  const [slipKind, setSlipKind] = useState<NikExportKind>("payslip")
  const [a1Open, setA1Open] = useState(false)
  const exportReport = useExportPayrollReport()

  const handleAction = (a: PeriodRowAction, p: Period) => {
    if (a === "export-reco") {
      void exportReport.download({ kind: "reco", yymm: p.yymm, division: p.division })
    } else if (a === "export-overtime") {
      void exportReport.download({ kind: "overtime", yymm: p.yymm, division: p.division })
    } else if (a === "export-salary-recon") {
      setReconPeriod(p)
    } else if (a === "export-slip-zip") {
      void exportReport.download({ kind: "payslip", yymm: p.yymm, division: p.division })
    } else if (a === "export-slip-nik") {
      setSlipKind("payslip")
      setSlipPeriod(p)
    } else if (a === "export-pph-annual-nik") {
      setSlipKind("pph-annual")
      setSlipPeriod(p)
    } else if (a === "export-pph-monthly-zip") {
      void exportReport.download({ kind: "pph-monthly", yymm: p.yymm, division: p.division })
    } else if (a === "export-pph-monthly-nik") {
      setSlipKind("pph-monthly")
      setSlipPeriod(p)
    } else if (a === "export-pph-dec-zip") {
      void exportReport.download({ kind: "pph-dec-settle", yymm: p.yymm, division: p.division })
    } else if (a === "export-pph-dec-nik") {
      setSlipKind("pph-dec-settle")
      setSlipPeriod(p)
    } else if (a === "export-pph-annual") {
      void exportReport.download({ kind: "pph-annual", yymm: p.yymm, division: p.division })
    } else if (a === "export-gl") {
      // Each download records a PREVIEW export row: ignore a second click while one is running (T120, D-95 (2)).
      if (!exportReport.isDownloading) void exportReport.download({ kind: "gl", yymm: p.yymm, division: p.division })
    } else if (a === "export-gl-csv") {
      if (!exportReport.isDownloading) void exportReport.download({ kind: "gl-csv", yymm: p.yymm, division: p.division })
    } else if (a === "preview-gl") {
      setGlPreviewPeriod(p)
    } else if (a === "export-bank") {
      setBankPeriod(p)
    } else {
      setSelected(p)
      setAction(a)
    }
  }

  const { data, isLoading, isError, error } = usePayrollPeriods(filters.division || undefined)

  // yymm is filtered client-side: the list endpoint only takes division.
  const yymm = parseYymm(filters.yymm)
  const rows = useMemo(() => (yymm ? (data ?? []).filter((p) => p.yymm === yymm) : (data ?? [])), [data, yymm])

  return (
    <div>
      <PageHeader title="Payroll Periods" subtitle="Period status per division; approve, close, or reopen">
        <Button variant="outline" onClick={() => setA1Open(true)}>
          Bukti potong 1721-A1 (DRAFT)
        </Button>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Periods</CardTitle>
          <CardDescription>{isLoading ? "Loading..." : `${rows.length} period(s)`}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <RunsFilters filters={filters} onFiltersChange={setFilters} showStatus={false} />
          {isError ? (
            <p role="alert" className="text-sm text-destructive">
              {error instanceof Error ? error.message : "Failed to load payroll periods"}
            </p>
          ) : (
            <PeriodsTable
              data={rows}
              isLoading={isLoading}
              onAction={handleAction}
              exportBusy={exportReport.isDownloading}
            />
          )}
        </CardContent>
      </Card>
      <A1ExportDialog open={a1Open} onOpenChange={setA1Open} />
      <BankExportDialog
        period={bankPeriod}
        onOpenChange={(open) => {
          if (!open) setBankPeriod(null)
        }}
      />
      <ReconExportDialog
        period={reconPeriod}
        onOpenChange={(open) => {
          if (!open) setReconPeriod(null)
        }}
      />
      <GLPreviewDialog
        period={glPreviewPeriod}
        onOpenChange={(open) => {
          if (!open) setGlPreviewPeriod(null)
        }}
      />
      <SlipExportDialog
        period={slipPeriod}
        kind={slipKind}
        onOpenChange={(open) => {
          if (!open) setSlipPeriod(null)
        }}
      />
      <PeriodActionDialog
        action={action}
        period={selected}
        onOpenChange={(open) => {
          if (!open) setAction(null)
        }}
      />
    </div>
  )
}

export default function PeriodsPageClient() {
  return (
    <Suspense>
      <PeriodsPageContent />
    </Suspense>
  )
}
