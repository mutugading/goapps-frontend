"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useExportPayrollReport } from "@/hooks/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"

import { formatYymm } from "./payroll-format"

const NIK_RE = /^[0-9A-Za-z]{1,15}$/

/** Same rule as the BFF and the proto: 1 to 15 letters or digits. */
export function isValidSlipNik(raw: string): boolean {
  return NIK_RE.test(raw)
}

interface SlipExportDialogProps {
  period: Period | null
  onOpenChange: (open: boolean) => void
}

/** Asks for one NIK and downloads that employee's payslip PDF (PAYSLIP, T107). The zip of the division needs no dialog. */
export function SlipExportDialog({ period, onOpenChange }: SlipExportDialogProps) {
  if (!period) return null
  return <SlipExportForm period={period} onOpenChange={onOpenChange} />
}

function SlipExportForm({ period, onOpenChange }: { period: Period; onOpenChange: (open: boolean) => void }) {
  const { download, isDownloading } = useExportPayrollReport()
  // Mounted only while the dialog is open, so the value resets on every open.
  const [nik, setNik] = useState("")
  const value = nik.trim()
  const valid = isValidSlipNik(value)
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Unduh slip satu NIK"
      description={`Slip gaji ${formatYymm(period.yymm)} ${period.division}. PDF ber-password tanggal lahir DDMMYYYY. Unduhan dicatat di audit.`}
      submitText="Download"
      isLoading={isDownloading}
      onSubmit={async () => {
        if (!valid) return
        const ok = await download({ kind: "payslip", yymm: period.yymm, division: period.division, nik: value })
        if (ok) onOpenChange(false)
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="slip-nik">NIK</Label>
        <Input
          id="slip-nik"
          maxLength={15}
          placeholder="NIK karyawan"
          value={nik}
          onChange={(e) => setNik(e.target.value.replace(/[^0-9A-Za-z]/g, ""))}
          required
          aria-invalid={nik.length > 0 && !valid}
        />
        {nik.length > 0 && !valid && <p className="text-sm text-destructive">Maksimal 15 huruf atau angka.</p>}
      </div>
    </FormDialog>
  )
}
