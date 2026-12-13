"use client"

// FX rate write dialog (T137, D-98 (5)(7), D-101): add a rate or change one from a table row. The rate is typed and sent as
// text (decimal string, at most 12 integer and 12 fraction digits); no Number/parseFloat touches it. The key
// (date, from, to, type) is locked when editing (UpsertFxRate replaces the row at that key). Backend errors, e.g. the
// CONFLICT for a BOOK rate once a FINAL export exists, are shown as sent and keep the dialog open.

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useUpsertFxRate } from "@/hooks/payroll"
import type { FxRate } from "@/types/generated/payroll/v1/gl"

export type GLFxRateDialogMode = { kind: "create" } | { kind: "edit"; row: FxRate }

interface GLFxRateFormDialogProps {
  mode: GLFxRateDialogMode | null
  onOpenChange: (open: boolean) => void
}

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
const RATE_TYPES = ["BOOK", "TAX", "PAY"] as const
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const CCY_RE = /^[A-Z]{3}$/
/** Same shape the BFF accepts (`FX_RATE_RE`). */
const RATE_RE = /^\d{1,12}(\.\d{1,12})?$/
const ZERO_RE = /^0+(\.0+)?$/

function FieldError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

export function GLFxRateFormDialog({ mode, onOpenChange }: GLFxRateFormDialogProps) {
  if (!mode) return null
  return <Body row={mode.kind === "edit" ? mode.row : null} onOpenChange={onOpenChange} />
}

function Body({ row, onOpenChange }: { row: FxRate | null; onOpenChange: (open: boolean) => void }) {
  const upsert = useUpsertFxRate()
  const [rateDate, setRateDate] = useState(row?.rateDate ?? "")
  const [fromCcy, setFromCcy] = useState(row?.fromCcy ?? "")
  const [toCcy, setToCcy] = useState(row?.toCcy ?? "IDR")
  const [rateType, setRateType] = useState<string>(row?.rateType || RATE_TYPES[0])
  const [rate, setRate] = useState(row?.rate ?? "")
  const [source, setSource] = useState(row?.source ?? "")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  const rateText = rate.trim()
  const errors = {
    rateDate: DATE_RE.test(rateDate) ? "" : "Date is required (YYYY-MM-DD)",
    fromCcy: CCY_RE.test(fromCcy.trim().toUpperCase()) ? "" : "From currency must be 3 letters",
    toCcy: CCY_RE.test(toCcy.trim().toUpperCase()) ? "" : "To currency must be 3 letters",
    rate: !RATE_RE.test(rateText)
      ? "Rate must be a decimal number with at most 12 decimals"
      : ZERO_RE.test(rateText)
        ? "Rate must be greater than 0"
        : "",
    source: source.trim() === "" ? "Source is required" : source.trim().length > 30 ? "Max 30 characters" : "",
  }
  const invalid = Object.values(errors).some(Boolean)
  const locked = !!row

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={row ? "Edit FX Rate" : "Add FX Rate"}
      description={row ? "Only the rate and source can change; saving replaces the existing rate." : "Saving an existing date, pair and type replaces its rate."}
      submitText={row ? "Save" : "Add"}
      isLoading={upsert.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid) return
        try {
          await upsert.mutateAsync({
            rateDate,
            fromCcy: fromCcy.trim().toUpperCase(),
            toCcy: toCcy.trim().toUpperCase(),
            rateType,
            rate: rateText,
            source: source.trim(),
          })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to save FX rate")
        }
      }}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-fx-date">Date</Label>
            <Input id="gl-fx-date" type="date" value={rateDate} disabled={locked} onChange={(e) => setRateDate(e.target.value)} />
            {touched && <FieldError message={errors.rateDate} />}
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-fx-type">Type</Label>
            <select id="gl-fx-type" className={SELECT_CLASS} value={rateType} disabled={locked} onChange={(e) => setRateType(e.target.value)}>
              {RATE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-fx-from">From currency</Label>
            <Input id="gl-fx-from" value={fromCcy} disabled={locked} maxLength={3} onChange={(e) => setFromCcy(e.target.value)} />
            {touched && <FieldError message={errors.fromCcy} />}
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-fx-to">To currency</Label>
            <Input id="gl-fx-to" value={toCcy} disabled={locked} maxLength={3} onChange={(e) => setToCcy(e.target.value)} />
            {touched && <FieldError message={errors.toCcy} />}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="gl-fx-rate">Rate</Label>
          <Input id="gl-fx-rate" inputMode="decimal" className="font-mono" value={rate} onChange={(e) => setRate(e.target.value)} />
          {touched && <FieldError message={errors.rate} />}
        </div>
        <div className="space-y-2">
          <Label htmlFor="gl-fx-source">Source</Label>
          <Input id="gl-fx-source" value={source} maxLength={30} onChange={(e) => setSource(e.target.value)} />
          {touched && <FieldError message={errors.source} />}
        </div>
        <FieldError message={serverError} />
      </div>
    </FormDialog>
  )
}
