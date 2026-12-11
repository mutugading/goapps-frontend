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

export type NikExportKind = "payslip" | "pph-monthly" | "pph-dec-settle" | "pph-annual"

interface SlipExportDialogProps {
  period: Period | null
  onOpenChange: (open: boolean) => void
  /** Document asked for; payslip by default (T107). The PPh kinds are T112, D-93 (4). */
  kind?: NikExportKind
}

const KIND_TEXT: Record<NikExportKind, { title: string; describe: (period: string) => string }> = {
  payslip: {
    title: "Unduh slip satu NIK",
    describe: (p) => `Slip gaji ${p}. PDF ber-password tanggal lahir DDMMYYYY. Unduhan dicatat di audit.`,
  },
  "pph-monthly": {
    title: "Unduh PPh bulanan satu NIK",
    describe: (p) =>
      `PPh bulanan ${p} (hanya run ENGINE, periode APPROVED atau CLOSED). PDF ber-password tanggal lahir DDMMYYYY. Unduhan dicatat di audit.`,
  },
  "pph-dec-settle": {
    title: "Unduh PPh Desember/resign satu NIK",
    describe: (p) =>
      `Perhitungan PPh akhir tahun ${p} (hanya run ENGINE, periode APPROVED atau CLOSED; untuk karyawan resign pilih periode bulan resign). PDF ber-password tanggal lahir DDMMYYYY. Unduhan dicatat di audit.`,
  },
  "pph-annual": {
    title: "Unduh PPHSLIP01 satu NIK",
    describe: (p) =>
      `PPh tahunan (PPHSLIP01) untuk tahun ${p}. Bulan LEGACY ikut dihitung bila sudah CLOSED. PDF ber-password tanggal lahir DDMMYYYY. Unduhan dicatat di audit.`,
  },
}

/** Asks for one NIK and downloads that employee's payslip or PPh PDF (T107, T112). The zip/xlsx of the division needs no dialog. */
export function SlipExportDialog({ period, onOpenChange, kind = "payslip" }: SlipExportDialogProps) {
  if (!period) return null
  return <SlipExportForm period={period} onOpenChange={onOpenChange} kind={kind} />
}

function SlipExportForm({ period, onOpenChange, kind }: { period: Period; onOpenChange: (open: boolean) => void; kind: NikExportKind }) {
  const { download, isDownloading } = useExportPayrollReport()
  // Mounted only while the dialog is open, so the value resets on every open.
  const [nik, setNik] = useState("")
  const value = nik.trim()
  const valid = isValidSlipNik(value)
  const text = KIND_TEXT[kind]
  const subject = kind === "pph-annual" ? String(Math.floor(period.yymm / 100)) : `${formatYymm(period.yymm)} ${period.division}`
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={text.title}
      description={text.describe(subject)}
      submitText="Download"
      isLoading={isDownloading}
      onSubmit={async () => {
        if (!valid) return
        const ok = await download({ kind, yymm: period.yymm, division: period.division, nik: value })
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
