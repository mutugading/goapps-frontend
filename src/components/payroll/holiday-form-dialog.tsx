"use client"

// Holiday write dialogs (T208, D-116 (1)): Add, Edit (date and description) and Delete (confirmation) of one company holiday.
// Mounted only while open. The backend decides CONFLICT (date already in the company) and PERIOD_CLOSED (date inside an APPROVED or
// CLOSED period); its message is shown as sent and keeps the dialog open (Delete: the hook toasts it).

import { useState } from "react"

import { ConfirmDialog, FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useCreateHoliday, useDeleteHoliday, useUpdateHoliday } from "@/hooks/payroll"
import type { Holiday } from "@/types/generated/payroll/v1/calendar"

export type HolidayDialogMode =
  | { kind: "create"; companyId: number; companyName: string; year: number }
  | { kind: "edit"; row: Holiday }
  | { kind: "delete"; row: Holiday }

interface HolidayFormDialogProps {
  mode: HolidayDialogMode | null
  onOpenChange: (open: boolean) => void
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DESCR = 100

function FieldError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

export function HolidayFormDialog({ mode, onOpenChange }: HolidayFormDialogProps) {
  if (!mode) return null
  if (mode.kind === "delete") return <DeleteBody row={mode.row} onOpenChange={onOpenChange} />
  return <PutBody mode={mode} onOpenChange={onOpenChange} />
}

function PutBody({ mode, onOpenChange }: { mode: Exclude<HolidayDialogMode, { kind: "delete" }>; onOpenChange: (open: boolean) => void }) {
  const create = useCreateHoliday()
  const update = useUpdateHoliday()
  const row = mode.kind === "edit" ? mode.row : null
  const [date, setDate] = useState(row?.date ?? "")
  const [descr, setDescr] = useState(row?.descr ?? "")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  const errors = {
    date: DATE_RE.test(date) ? "" : "Date is required (YYYY-MM-DD)",
    descr: descr.trim().length > MAX_DESCR ? `Max ${MAX_DESCR} characters` : "",
  }
  const invalid = Object.values(errors).some(Boolean)

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={row ? "Edit Holiday" : "Add Holiday"}
      description={row ? `Company ${row.companyId}` : `${mode.kind === "create" ? mode.companyName : ""} calendar ${mode.kind === "create" ? mode.year : ""}`.trim()}
      submitText={row ? "Save" : "Add"}
      isLoading={create.isPending || update.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid) return
        try {
          if (mode.kind === "edit") {
            await update.mutateAsync({ id: mode.row.id, date, descr: descr.trim(), status: mode.row.status })
          } else {
            await create.mutateAsync({ companyId: mode.companyId, date, descr: descr.trim() })
          }
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to save holiday")
        }
      }}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="holiday-date">Date</Label>
          <Input id="holiday-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          {touched && <FieldError message={errors.date} />}
        </div>
        <div className="space-y-2">
          <Label htmlFor="holiday-descr">Description</Label>
          <Input id="holiday-descr" value={descr} maxLength={MAX_DESCR} onChange={(e) => setDescr(e.target.value)} />
          {touched && <FieldError message={errors.descr} />}
        </div>
        <FieldError message={serverError} />
      </div>
    </FormDialog>
  )
}

function DeleteBody({ row, onOpenChange }: { row: Holiday; onOpenChange: (open: boolean) => void }) {
  const del = useDeleteHoliday()

  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Delete Holiday"
      description={`Delete the holiday ${row.date}${row.descr ? ` (${row.descr})` : ""}? Work days of the periods that contain it change on the next run.`}
      variant="destructive"
      confirmText="Delete"
      isLoading={del.isPending}
      onConfirm={async () => {
        try {
          await del.mutateAsync(row.id)
          onOpenChange(false)
        } catch {
          // the hook toasts the backend message as sent (the confirm dialog closes on click, like the period actions)
        }
      }}
    />
  )
}
