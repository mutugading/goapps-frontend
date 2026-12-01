"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useExportPayrollReport } from "@/hooks/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"

import { formatYymm } from "./payroll-format"

const YYMM_RE = /^\d{4}(0[1-9]|1[0-2])$/

/** The month before a YYYYMM period (202701 -> 202612); the default comparison period. */
export function previousYymm(yymm: number): number {
  const y = Math.floor(yymm / 100)
  const m = yymm % 100
  return m <= 1 ? (y - 1) * 100 + 12 : y * 100 + (m - 1)
}

/** Same rule as the BFF: 6 digits, a real month, and earlier than the period being exported. */
export function isValidYymmBefore(raw: string, yymm: number): boolean {
  return YYMM_RE.test(raw) && Number(raw) < yymm
}

interface ReconExportDialogProps {
  period: Period | null
  onOpenChange: (open: boolean) => void
}

/** Asks for the comparison period and downloads the master recon xlsx (SALARY005, T073). */
export function ReconExportDialog({ period, onOpenChange }: ReconExportDialogProps) {
  if (!period) return null
  return <ReconExportForm period={period} onOpenChange={onOpenChange} />
}

function ReconExportForm({ period, onOpenChange }: { period: Period; onOpenChange: (open: boolean) => void }) {
  const { download, isDownloading } = useExportPayrollReport()
  // Mounted only while the dialog is open, so the value resets on every open.
  const [before, setBefore] = useState(String(previousYymm(period.yymm)))
  const valid = isValidYymmBefore(before, period.yymm)
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Download Master Recon (SALARY005)"
      description={`Compares fixed-income components of ${formatYymm(period.yymm)} ${period.division} against an earlier period. The export is audited.`}
      submitText="Download"
      isLoading={isDownloading}
      onSubmit={async () => {
        if (!valid) return
        const ok = await download({
          kind: "salary-recon",
          yymm: period.yymm,
          division: period.division,
          yymmBefore: Number(before),
        })
        if (ok) onOpenChange(false)
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="recon-yymm-before">Comparison period (YYYYMM)</Label>
        <Input
          id="recon-yymm-before"
          inputMode="numeric"
          maxLength={6}
          placeholder="202612"
          value={before}
          onChange={(e) => setBefore(e.target.value.replace(/\D/g, ""))}
          required
          aria-invalid={before.length > 0 && !valid}
        />
        {before.length > 0 && !valid && (
          <p className="text-sm text-destructive">Use 6 digits (YYYYMM), earlier than {period.yymm}.</p>
        )}
      </div>
    </FormDialog>
  )
}
