"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useExportPayrollReport, usePayrollCompanies, usePayrollDivisions } from "@/hooks/payroll"

import { isValidSlipNik } from "./slip-export-dialog"

const YEAR_RE = /^(19|20)\d{2}$/

/** Same rule as the proto/BFF: a four-digit year. */
export function isValidA1Year(raw: string): boolean {
  return YEAR_RE.test(raw)
}

export type A1ExportMode = "recap" | "division-zip" | "nik"

/**
 * Own wording for the A1 refusals (T231, D-126 (2)(3), D-127 (4)). The BFF answers FAILED_PRECONDITION / BUSINESS_RULE as 400
 * (never rely on 422), so the backend text decides; anything else keeps the backend message. No NIK is ever echoed.
 */
export function a1ErrorMessage(status: number, message: string): string | undefined {
  const m = message.toLowerCase()
  if (m.includes("1721-a1 hanya untuk tahun")) {
    return "Periode Desember (atau bulan terakhir divisi yang berhenti di tengah tahun) belum CLOSED. Tutup periode itu dulu, lalu unduh lagi."
  }
  if (m.includes("subjek 1721-a1 yang ditolak")) {
    return "Subjek pajak NIK ini ditolak (konflik NPWP atau ada penempatan di luar scope Anda). Lihat sheet Ditolak di rekap Excel."
  }
  if (m.includes("tanggal lahir kosong")) {
    return "Karyawan ini belum punya tanggal lahir, jadi PDF tidak bisa diberi password. Lengkapi tanggal lahir di master karyawan."
  }
  if (m.includes("kebijakan password dokumen")) {
    return "Kebijakan password dokumen company ini belum didukung. Hubungi admin payroll."
  }
  if (status === 404 && m.includes("periode tidak ditemukan")) {
    return "Divisi ini tidak punya periode payroll di tahun tersebut."
  }
  return undefined
}

export const A1_MODE_TEXT: Record<A1ExportMode, string> = {
  recap: "Rekap Excel (xlsx) per NPWP untuk verifikasi Tax",
  "division-zip": "PDF semua subjek pajak divisi (zip)",
  nik: "PDF satu orang (per NIK)",
}

/** Unduhan A1 -> kind BFF. recap = a1 tanpa nik; zip = a1-pdf tanpa nik; satu NIK = a1 + nik (D-126 (6)). */
export function a1ExportVars(mode: A1ExportMode, year: number, division: string, nik: string) {
  const yymm = year * 100 + 12 // December period of the year: the A1 rule needs December CLOSED
  if (mode === "recap") return { kind: "a1" as const, yymm, division }
  if (mode === "division-zip") return { kind: "a1-pdf" as const, yymm, division }
  return { kind: "a1" as const, yymm, division, nik }
}

interface A1ExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Bukti potong 1721-A1 (D-124 (4), D-126): company, division and year, then the recap xlsx, the division zip of PDFs, or one
 * NIK's PDF. Everything is labelled DRAFT until Tax signs off (D-124 (3), D-127 (5)); the backend refuses a year whose last month
 * (December, or the month a division stopped) is not CLOSED (D-127 (4)); refusals get their own wording (a1ErrorMessage, T231).
 */
export function A1ExportDialog({ open, onOpenChange }: A1ExportDialogProps) {
  if (!open) return null
  return <A1ExportForm onOpenChange={onOpenChange} />
}

function A1ExportForm({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { download, isDownloading } = useExportPayrollReport()
  const companies = usePayrollCompanies()
  // Mounted only while the dialog is open, so the values reset on every open.
  const [companyId, setCompanyId] = useState(0)
  const [division, setDivision] = useState("")
  const [year, setYear] = useState(String(new Date().getFullYear() - 1))
  const [mode, setMode] = useState<A1ExportMode>("recap")
  const [nik, setNik] = useState("")
  const [error, setError] = useState("")
  const divisions = usePayrollDivisions(companyId)
  const nikValue = nik.trim()
  const valid = companyId > 0 && division !== "" && isValidA1Year(year) && (mode !== "nik" || isValidSlipNik(nikValue))
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Unduh bukti potong 1721-A1"
      description="Bukti potong tahunan per NPWP per company. Tahun hanya bisa diunduh setelah periode Desember (atau bulan terakhir divisi) CLOSED; bulan lain yang belum CLOSED tidak dijumlah dan didaftar. Unduhan dicatat di audit."
      submitText="Download"
      isLoading={isDownloading}
      onSubmit={async () => {
        if (!valid) return
        setError("")
        const ok = await download(a1ExportVars(mode, Number(year), division, nikValue), (status, message) => {
          const text = a1ErrorMessage(status, message)
          setError(text ?? message)
          return text
        })
        if (ok) onOpenChange(false)
      }}
    >
      <div className="space-y-4">
        <p role="note" className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm">
          DRAFT: keluaran berlabel DRAFT sampai Tax menyetujui peta baris formulir, semua bulan CLOSED, dan baris 9, 11, 12-23
          dihitung (sekarang tercetak &quot;belum dihitung&quot;). Jangan dipakai untuk pelaporan sebelum sign-off Tax.
        </p>
        {error && (
          <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="space-y-2">
          <Label htmlFor="a1-company">Company</Label>
          <select
            id="a1-company"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={companyId || ""}
            onChange={(e) => {
              setCompanyId(Number(e.target.value))
              setDivision("")
            }}
          >
            <option value="">Pilih company</option>
            {(companies.data ?? []).map((c) => (
              <option key={c.companyId} value={c.companyId}>
                {c.code} - {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="a1-division">Divisi</Label>
          <select
            id="a1-division"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={division}
            disabled={companyId <= 0}
            onChange={(e) => setDivision(e.target.value)}
          >
            <option value="">Pilih divisi</option>
            {(divisions.data ?? []).map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} - {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="a1-year">Tahun pajak</Label>
          <Input
            id="a1-year"
            inputMode="numeric"
            maxLength={4}
            placeholder="2026"
            value={year}
            onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))}
            aria-invalid={year.length > 0 && !isValidA1Year(year)}
          />
          {year.length > 0 && !isValidA1Year(year) && <p className="text-sm text-destructive">Gunakan 4 digit tahun.</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="a1-mode">Keluaran</Label>
          <select
            id="a1-mode"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={mode}
            onChange={(e) => setMode(e.target.value as A1ExportMode)}
          >
            {(Object.keys(A1_MODE_TEXT) as A1ExportMode[]).map((m) => (
              <option key={m} value={m}>
                {A1_MODE_TEXT[m]}
              </option>
            ))}
          </select>
          {mode !== "recap" && (
            <p className="text-sm text-muted-foreground">
              PDF ber-password tanggal lahir DDMMYYYY. Subjek tanpa tanggal lahir dilewati di zip; satu NIK tanpa tanggal lahir ditolak.
            </p>
          )}
        </div>
        {mode === "nik" && (
          <div className="space-y-2">
            <Label htmlFor="a1-nik">NIK</Label>
            <Input
              id="a1-nik"
              maxLength={15}
              placeholder="NIK karyawan"
              value={nik}
              onChange={(e) => setNik(e.target.value.replace(/[^0-9A-Za-z]/g, ""))}
              aria-invalid={nik.length > 0 && !isValidSlipNik(nikValue)}
            />
          </div>
        )}
      </div>
    </FormDialog>
  )
}
