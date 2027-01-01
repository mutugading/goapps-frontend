"use client"

import { CheckCircle2, Clock, FileArchive, FileSpreadsheet, FileText, Eye, GitCompareArrows, Landmark, Lock, Receipt, Sigma, Unlock } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef, type RowAction } from "@/components/shared"
import { usePermission } from "@/lib/hooks/use-permission"
import type { Period } from "@/types/generated/payroll/v1/run"

import {
  PERM_GL_EXPORT,
  PERM_PERIOD_APPROVE,
  PERM_PERIOD_CLOSE,
  PERM_PERIOD_REOPEN,
  PERM_REPORT_VIEW,
  PERM_SALARY_AMOUNT,
  formatYymm,
  periodStatusVariant,
} from "./payroll-format"

export type PeriodDialogAction = "approve" | "close" | "reopen"
/** Row actions: the dialog actions plus the report downloads (T030d2). */
export type PeriodRowAction = PeriodDialogAction | "export-reco" | "export-bank" | "export-overtime" | "export-salary-recon"
  | "export-slip-zip" | "export-slip-nik" | "export-pph-annual"
  | "export-pph-monthly-zip" | "export-pph-monthly-nik" | "export-pph-dec-zip" | "export-pph-dec-nik" | "export-pph-annual-nik"
  | "export-gl" | "export-gl-csv" | "preview-gl"

interface PeriodsTableProps {
  data: Period[]
  isLoading?: boolean
  onAction: (action: PeriodRowAction, period: Period) => void
  /** A report download is running: the GL action is disabled so a click cannot add a second PREVIEW export row (T120, D-95 (2)). */
  exportBusy?: boolean
}

/** Which actions the status allows (mirrors the service: approve from DRAFT, close from APPROVED, reopen from APPROVED/CLOSED). */
export function allowedPeriodActions(status: string): PeriodDialogAction[] {
  switch (status) {
    case "DRAFT":
      return ["approve"]
    case "APPROVED":
      return ["close", "reopen"]
    case "CLOSED":
      return ["reopen"]
    default:
      return []
  }
}

export type ExportGateKind =
  | "reco" | "bank" | "overtime" | "salary-recon" | "payslip" | "pph-annual"
  | "pph-monthly" | "pph-dec-settle" | "pph-dec-settle-nik" | "gl" | "gl-csv"

/**
 * Reco, overtime and salary-recon need an active run (read-only, any period status, D-87); bank and payslip only for
 * APPROVED/CLOSED periods (the service refuses otherwise); pph-annual is always offered (year of the period, D-92 (3)).
 * pph-monthly (ENGINE run, APPROVED/CLOSED) like payslip; pph-dec-settle (zip of the division) only for a December period,
 * while "pph-dec-settle-nik" (one NIK) is offered for any APPROVED/CLOSED period because a leaver's settlement falls in the
 * leaving month (D-93 (2)(4)). gl (ENGINE run, APPROVED/CLOSED) like payslip; the service also checks payroll.gl.export.execute (D-95).
 */
export function canExportReport(
  kind: ExportGateKind,
  period: Pick<Period, "status" | "activeRunId" | "yymm">,
): boolean {
  // pph-annual reads the CLOSED months of the period's year, not this period's run (D-92 (3)): always offered, 404 when none.
  if (kind === "pph-annual") return true
  if (period.activeRunId <= 0) return false
  // payslip: APPROVED/CLOSED only, like bank (D-92 (2)).
  if (kind === "pph-dec-settle" && period.yymm % 100 !== 12) return false
  if (kind === "bank" || kind === "payslip" || kind === "pph-monthly" || kind === "pph-dec-settle" || kind === "pph-dec-settle-nik" || kind === "gl" || kind === "gl-csv") {
    return period.status === "APPROVED" || period.status === "CLOSED"
  }
  return true
}

export function PeriodsTable({ data, isLoading, onAction, exportBusy = false }: PeriodsTableProps) {
  const { hasPermission } = usePermission()

  const columns: ColumnDef<Period>[] = [
    { id: "yymm", header: "Period", cellClassName: "font-medium", cell: (row) => formatYymm(row.yymm) },
    { id: "division", header: "Division", accessorKey: "division" },
    {
      id: "range",
      header: "Date Range",
      hideOnMobile: true,
      cellClassName: "text-muted-foreground",
      cell: (row) => (row.dateFrom && row.dateTo ? `${row.dateFrom} - ${row.dateTo}` : "-"),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <Badge variant={periodStatusVariant(row.status)}>{row.status}</Badge>,
    },
    {
      id: "activeRunId",
      header: "Active Run",
      cellClassName: "font-mono",
      cell: (row) => (row.activeRunId > 0 ? `#${row.activeRunId}` : "-"),
    },
    {
      id: "approved",
      header: "Approved By",
      hideOnMobile: true,
      cellClassName: "text-muted-foreground",
      cell: (row) => row.approvedBy || "-",
    },
    {
      id: "closed",
      header: "Closed By",
      hideOnMobile: true,
      cellClassName: "text-muted-foreground",
      cell: (row) => row.closedBy || "-",
    },
    {
      id: "reopenReason",
      header: "Reopen Reason",
      hideOnMobile: true,
      cellClassName: "max-w-[220px] truncate text-muted-foreground",
      cell: (row) => row.reopenReason || "-",
    },
  ]

  const actions: RowAction<Period>[] = []
  if (hasPermission(PERM_PERIOD_APPROVE)) {
    actions.push({
      id: "approve",
      label: "Approve",
      icon: <CheckCircle2 className="h-4 w-4" />,
      onClick: (row) => onAction("approve", row),
      disabled: (row) => !allowedPeriodActions(row.status).includes("approve"),
    })
  }
  if (hasPermission(PERM_PERIOD_CLOSE)) {
    actions.push({
      id: "close",
      label: "Close",
      icon: <Lock className="h-4 w-4" />,
      onClick: (row) => onAction("close", row),
      disabled: (row) => !allowedPeriodActions(row.status).includes("close"),
    })
  }
  if (hasPermission(PERM_PERIOD_REOPEN)) {
    actions.push({
      id: "reopen",
      label: "Reopen",
      icon: <Unlock className="h-4 w-4" />,
      variant: "destructive",
      onClick: (row) => onAction("reopen", row),
      disabled: (row) => !allowedPeriodActions(row.status).includes("reopen"),
    })
  }

  // The export has no masked variant: the service requires both permissions.
  if (hasPermission(PERM_REPORT_VIEW) && hasPermission(PERM_SALARY_AMOUNT)) {
    actions.push(
      {
        id: "export-reco",
        label: "Unduh reco",
        icon: <FileSpreadsheet className="h-4 w-4" />,
        onClick: (row) => onAction("export-reco", row),
        disabled: (row) => !canExportReport("reco", row),
      },
      {
        id: "export-bank",
        label: "Unduh bank",
        icon: <Landmark className="h-4 w-4" />,
        onClick: (row) => onAction("export-bank", row),
        disabled: (row) => !canExportReport("bank", row),
      },
      {
        id: "export-overtime",
        label: "Lembur (SALARY003)",
        icon: <Clock className="h-4 w-4" />,
        onClick: (row) => onAction("export-overtime", row),
        disabled: (row) => !canExportReport("overtime", row),
      },
      {
        id: "export-salary-recon",
        label: "Recon master (SALARY005)",
        icon: <GitCompareArrows className="h-4 w-4" />,
        onClick: (row) => onAction("export-salary-recon", row),
        disabled: (row) => !canExportReport("salary-recon", row),
      },
      {
        id: "export-slip-zip",
        label: "Unduh slip (zip)",
        icon: <FileArchive className="h-4 w-4" />,
        onClick: (row) => onAction("export-slip-zip", row),
        disabled: (row) => !canExportReport("payslip", row),
      },
      {
        id: "export-slip-nik",
        label: "Unduh slip satu NIK",
        icon: <FileText className="h-4 w-4" />,
        onClick: (row) => onAction("export-slip-nik", row),
        disabled: (row) => !canExportReport("payslip", row),
      },
      {
        id: "export-pph-annual",
        label: "Unduh PPh tahunan",
        icon: <Sigma className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-annual", row),
        disabled: (row) => !canExportReport("pph-annual", row),
      },
      {
        id: "export-pph-annual-nik",
        label: "Unduh PPHSLIP01 satu NIK",
        icon: <FileText className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-annual-nik", row),
        disabled: (row) => !canExportReport("pph-annual", row),
      },
      {
        id: "export-pph-monthly-zip",
        label: "Unduh PPh bulanan (zip)",
        icon: <Receipt className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-monthly-zip", row),
        disabled: (row) => !canExportReport("pph-monthly", row),
      },
      {
        id: "export-pph-monthly-nik",
        label: "Unduh PPh bulanan satu NIK",
        icon: <FileText className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-monthly-nik", row),
        disabled: (row) => !canExportReport("pph-monthly", row),
      },
      {
        id: "export-pph-dec-zip",
        label: "Unduh PPh Desember (zip)",
        icon: <Receipt className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-dec-zip", row),
        disabled: (row) => !canExportReport("pph-dec-settle", row),
      },
      {
        id: "export-pph-dec-nik",
        label: "Unduh PPh Desember/resign satu NIK",
        icon: <FileText className="h-4 w-4" />,
        onClick: (row) => onAction("export-pph-dec-nik", row),
        disabled: (row) => !canExportReport("pph-dec-settle-nik", row),
      }
    )
    // The GL journal also needs its own permission (D-95 (4)); every download adds a PREVIEW pyr_gl_export row, so it is off while a download runs.
    if (hasPermission(PERM_GL_EXPORT)) {
      actions.push({
        id: "export-gl",
        label: "Export GL journal",
        icon: <FileSpreadsheet className="h-4 w-4" />,
        onClick: (row) => onAction("export-gl", row),
        disabled: (row) => exportBusy || !canExportReport("gl", row),
      })
      actions.push({
        id: "preview-gl",
        label: "Preview GL journal",
        icon: <Eye className="h-4 w-4" />,
        onClick: (row) => onAction("preview-gl", row),
        disabled: (row) => !canExportReport("gl", row),
      })
      actions.push({
        id: "export-gl-csv",
        label: "Export GL CSV (Orion)",
        icon: <FileText className="h-4 w-4" />,
        onClick: (row) => onAction("export-gl-csv", row),
        disabled: (row) => exportBusy || !canExportReport("gl-csv", row),
      })
    }
  }

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(row) => `${row.yymm}-${row.division}`}
      actions={actions.length > 0 ? actions : undefined}
      isLoading={isLoading}
      emptyMessage="No payroll periods found"
      emptyDescription="Periods appear once a run has been committed"
    />
  )
}
