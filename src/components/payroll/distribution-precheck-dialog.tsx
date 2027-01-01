"use client"

import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCreateDistribution, usePayrollDistributionPrecheck } from "@/hooks/payroll"
import type { PrecheckDistributionResponse } from "@/types/generated/payroll/v1/distribution"
import type { Company } from "@/types/generated/payroll/v1/master"

import { distributionWriteErrorMessage } from "./distribution-reason-dialog"
import { PAYROLL_DIVISIONS, parseYymm } from "./payroll-format"

export interface DistributionPrecheckDefaults {
  /** Company id as text ("" = none). */
  company: string
  division: string
  /** Free text, "202701" or "2027-01". */
  yymm: string
}

interface DistributionPrecheckDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  companies: Company[] | undefined
  defaults: DistributionPrecheckDefaults
  /** Opens the detail of an existing batch (the page puts its id in the URL). */
  onOpenBatch: (batchId: number) => void
  /** payroll.slip.mail.send: shows "Buat batch" (T226, D-123 (4)); without it the dialog stays read-only. */
  canCreate?: boolean
}

/** Idempotency-Key of one create submit (D-19): stable while the inputs stay the same, so a repeat click or a retry after a timeout creates the batch once. */
function newKey(): string {
  return globalThis.crypto?.randomUUID?.() ?? `dist-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** datetime-local text -> RFC 3339 (UTC); "" = due now; undefined = not a valid date. */
function toRfc3339(local: string): string | undefined {
  if (local === "") return ""
  const d = new Date(local)
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

/**
 * Read-only pre-check of one period (T143, D-99 (3)(6)): what the CLI `mailer create` would do (totals, ready, no email,
 * no birth date, duplicate email + the NIKs per category). Mounted only while open, so the result (it holds NIKs) is not
 * kept after closing; the mutation runs only on the button, never automatically, and writes nothing.
 * With `canCreate` (T226, D-123 (5)) a "Buat batch" button appears after a pre-check of the SAME inputs; it only queues
 * (the mailer CronJob sends). The Idempotency-Key is made when the dialog opens and renewed only when an input changes.
 */
export function DistributionPrecheckDialog({ open, ...rest }: DistributionPrecheckDialogProps) {
  if (!open) return null
  return <PrecheckBody {...rest} />
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === "warn" ? "text-amber-600" : ""}`}>{value}</div>
    </div>
  )
}

function NikList({ title, niks }: { title: string; niks: string[] }) {
  const [copied, setCopied] = useState(false)
  if (niks.length === 0) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(niks.join("\n"))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{`${title} (${niks.length})`}</h3>
        <Button type="button" size="sm" variant="outline" onClick={copy} aria-label={`Copy NIK: ${title}`}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="max-h-32 overflow-y-auto rounded-md border bg-muted/30 p-2 font-mono text-xs break-words">{niks.join(", ")}</p>
    </div>
  )
}

function Result({ r, onOpenBatch }: { r: PrecheckDistributionResponse; onOpenBatch: (id: number) => void }) {
  return (
    <div className="space-y-4">
      {r.existingBatchId > 0 && (
        <p role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          {`An active batch already exists for this period (#${r.existingBatchId}); creating another would supersede it or be refused. `}
          <Button type="button" variant="link" className="h-auto p-0" onClick={() => onOpenBatch(r.existingBatchId)}>
            {`Open batch #${r.existingBatchId}`}
          </Button>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="Total" value={r.total} />
        <Stat label="Ready to send" value={r.queued} />
        <Stat label="No email" value={r.noEmail} tone={r.noEmail > 0 ? "warn" : undefined} />
        <Stat label="No birth date" value={r.noBirthDate} tone={r.noBirthDate > 0 ? "warn" : undefined} />
        <Stat label="Duplicate email" value={r.duplicateEmail} tone={r.duplicateEmail > 0 ? "warn" : undefined} />
      </div>
      <NikList title="No email" niks={r.noEmailNiks} />
      <NikList title="No birth date" niks={r.noBirthDateNiks} />
      <NikList title="Duplicate email" niks={r.duplicateEmailNiks} />
    </div>
  )
}

function PrecheckBody({ onOpenChange, companies = [], defaults, onOpenBatch, canCreate = false }: Omit<DistributionPrecheckDialogProps, "open">) {
  const precheck = usePayrollDistributionPrecheck()
  const [company, setCompany] = useState(defaults.company)
  const [division, setDivision] = useState(defaults.division)
  const [yymmText, setYymmText] = useState(defaults.yymm)
  const [allowDup, setAllowDup] = useState(false)
  const [scheduleText, setScheduleText] = useState("")
  const create = useCreateDistribution()
  const [idemKey, setIdemKey] = useState(newKey)
  const [keyedInputs, setKeyedInputs] = useState("")
  const [checkedInputs, setCheckedInputs] = useState("")
  // A single company needs no choice.
  const companyId = companies.length === 1 ? companies[0].companyId : Number(company) || 0
  const yymm = parseYymm(yymmText)
  const ready = companyId > 0 && division !== "" && yymm !== undefined
  const scheduledAt = toRfc3339(scheduleText)
  // The pre-check depends on the period + duplicate flag; the schedule is chosen after it.
  const inputs = JSON.stringify([companyId, division, yymm, allowDup])
  // Any other request body = a different request: renew the key (the old one could replay another body's result).
  const requestInputs = JSON.stringify([inputs, scheduledAt])
  if (keyedInputs !== requestInputs) {
    setKeyedInputs(requestInputs)
    if (keyedInputs !== "") setIdemKey(newKey())
  }
  const canSubmitCreate =
    canCreate && ready && scheduledAt !== undefined && !!precheck.data && checkedInputs === inputs && !create.isPending && !create.isSuccess
  const createError = create.isError ? (distributionWriteErrorMessage(create.error, "Gagal membuat batch distribusi")) : ""

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Slip distribution pre-check</DialogTitle>
          <DialogDescription>
            Read-only: shows what creating the batch would do for this period. Nothing is saved; only the counts are audited.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          {companies.length > 1 && (
            <Select value={company} onValueChange={setCompany}>
              <SelectTrigger className="w-[170px]" aria-label="Company">
                <SelectValue placeholder="Select company" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.companyId} value={String(c.companyId)}>
                    {c.name || c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={division} onValueChange={setDivision}>
            <SelectTrigger className="w-[150px]" aria-label="Division">
              <SelectValue placeholder="Select division" />
            </SelectTrigger>
            <SelectContent>
              {PAYROLL_DIVISIONS.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            aria-label="Period (yyyymm)"
            placeholder="Period yyyymm"
            inputMode="numeric"
            maxLength={7}
            className="w-[150px]"
            value={yymmText}
            onChange={(e) => setYymmText(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Checkbox id="precheck-allow-dup" checked={allowDup} onCheckedChange={(v) => setAllowDup(v === true)} />
            <Label htmlFor="precheck-allow-dup" className="text-sm">
              Allow duplicate email
            </Label>
          </div>
          <Button
            type="button"
            disabled={!ready || precheck.isPending}
            onClick={() =>
              precheck.mutate(
                { companyId, division, yymm: yymm as number, allowDuplicateEmail: allowDup },
                { onSuccess: () => setCheckedInputs(inputs) }
              )
            }
          >
            {precheck.isPending ? "Checking..." : "Run pre-check"}
          </Button>
        </div>
        {!ready && <p className="text-sm text-muted-foreground">Choose a company, division and a valid period (yyyymm) to run the pre-check.</p>}

        {precheck.isError && (
          // BUSINESS_RULE (e.g. period not APPROVED) and other failures: the backend message as is.
          <p role="alert" className="text-sm text-destructive">
            {precheck.error instanceof Error ? precheck.error.message : "Pre-check failed"}
          </p>
        )}
        {precheck.data && <Result r={precheck.data} onOpenBatch={(id) => { onOpenBatch(id); onOpenChange(false) }} />}

        {canCreate && precheck.data && (
          <div className="space-y-3 rounded-md border p-3">
            <h3 className="text-sm font-medium">Buat batch distribusi</h3>
            <p className="text-sm text-muted-foreground">
              Membuat batch hanya memasukkan slip ke antrean; email dikirim otomatis oleh layanan mailer bila diaktifkan IT, bukan seketika.
            </p>
            {precheck.data.duplicateEmail > 0 && (
              <p className="text-sm text-amber-600">
                {allowDup
                  ? `${precheck.data.duplicateEmail} NIK berbagi alamat email dan ikut diantrekan karena dicentang.`
                  : `${precheck.data.duplicateEmail} NIK berbagi alamat email dan tidak diantrekan. Centang "Allow duplicate email" lalu jalankan pra-cek lagi bila ingin mengantrekannya.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Label htmlFor="create-scheduled-at" className="text-sm">
                Jadwal kirim (opsional)
              </Label>
              <Input
                id="create-scheduled-at"
                type="datetime-local"
                className="w-[220px]"
                value={scheduleText}
                onChange={(e) => setScheduleText(e.target.value)}
              />
              <Button
                type="button"
                disabled={!canSubmitCreate}
                onClick={() =>
                  create.mutate({
                    companyId,
                    division,
                    yymm: yymm as number,
                    allowDuplicateEmail: allowDup,
                    scheduledAt: scheduledAt || undefined,
                    idempotencyKey: idemKey,
                  })
                }
              >
                {create.isPending ? "Membuat..." : "Buat batch"}
              </Button>
            </div>
            {scheduledAt === undefined && <p className="text-sm text-destructive">Jadwal tidak valid.</p>}
            {checkedInputs !== inputs && <p className="text-sm text-muted-foreground">Input berubah: jalankan pra-cek lagi sebelum membuat batch.</p>}
            {createError && (
              <p role="alert" className="text-sm text-destructive">
                {createError}
              </p>
            )}
            {create.isSuccess && create.data.data && (
              <p role="status" className="text-sm">
                {`Batch #${create.data.data.id} dibuat: ${create.data.queued} dari ${create.data.total} slip masuk antrean. `}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0"
                  onClick={() => {
                    onOpenBatch(create.data.data!.id)
                    onOpenChange(false)
                  }}
                >
                  {`Buka batch #${create.data.data.id}`}
                </Button>
              </p>
            )}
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
