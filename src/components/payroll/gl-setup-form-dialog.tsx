"use client"

// GL setup write dialogs (T136, D-98 (3)(7)): Add (all fields), Edit (only the mutable fields; the key is fixed, a later
// effective period opens a new version) and Close (sets valid_to). Since T256 (D-133 (3)) each one only submits a change
// that another user must approve (4-eyes); a reason is required. Mounted only while open, so the fields reset on every
// open. Backend errors (CONFLICT, validation) are shown as the backend sent them and keep the dialog open.

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useCloseGLSetup, useCreateGLSetup, usePayrollPeriods, useUpdateGLSetup } from "@/hooks/payroll"
import type { GLSetup } from "@/types/generated/payroll/v1/gl"

import { GL_JOURNAL_TYPES } from "./gl-filters"
import { PAYROLL_DIVISIONS, formatYymm, parseYymm } from "./payroll-format"

export type GLSetupDialogMode =
  | { kind: "create"; companyId: number; companyName: string }
  | { kind: "edit"; row: GLSetup }
  | { kind: "close"; row: GLSetup }

interface GLSetupFormDialogProps {
  mode: GLSetupDialogMode | null
  onOpenChange: (open: boolean) => void
}

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

/** Line kinds a setup change can carry (pyr_gl_setup_change). */
const GL_CHANGE_LINE_KINDS = ["PAYABLE", "COMPONENT"] as const
const REASON_MAX = 500
const APPROVAL_NOTE = "The change is applied only after another user approves it."

function reasonError(reason: string): string {
  return reason.trim() === "" ? "Reason is required" : reason.trim().length > REASON_MAX ? `Max ${REASON_MAX} characters` : ""
}

function ReasonField({ id, value, onChange, touched }: { id: string; value: string; onChange: (v: string) => void; touched: boolean }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Reason (for the approver)</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={REASON_MAX} />
      {touched && <FieldError message={reasonError(value)} />}
    </div>
  )
}

function FieldError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

export function GLSetupFormDialog({ mode, onOpenChange }: GLSetupFormDialogProps) {
  if (!mode) return null
  if (mode.kind === "create") return <CreateBody mode={mode} onOpenChange={onOpenChange} />
  if (mode.kind === "edit") return <EditBody row={mode.row} onOpenChange={onOpenChange} />
  return <CloseBody row={mode.row} onOpenChange={onOpenChange} />
}

interface AccountFieldsState {
  accountMain: string
  accountSub: string
  subFromEmployee: boolean
  drcr: string
  description: string
}

function accountErrors(v: AccountFieldsState) {
  return {
    accountMain: v.accountMain.trim() === "" ? "Account is required" : v.accountMain.trim().length > 20 ? "Max 20 characters" : "",
    accountSub: v.accountSub.trim().length > 20 ? "Max 20 characters" : "",
    description: v.description.length > 200 ? "Max 200 characters" : "",
  }
}

function AccountFields({
  value,
  onChange,
  touched,
  idPrefix,
}: {
  value: AccountFieldsState
  onChange: (patch: Partial<AccountFieldsState>) => void
  touched: boolean
  idPrefix: string
}) {
  const errors = accountErrors(value)
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-main`}>Account (main)</Label>
          <Input id={`${idPrefix}-main`} value={value.accountMain} onChange={(e) => onChange({ accountMain: e.target.value })} maxLength={20} />
          {touched && <FieldError message={errors.accountMain} />}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-sub`}>Account (sub)</Label>
          <Input id={`${idPrefix}-sub`} value={value.accountSub} onChange={(e) => onChange({ accountSub: e.target.value })} maxLength={20} />
          {touched && <FieldError message={errors.accountSub} />}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${idPrefix}-nik`}
          checked={value.subFromEmployee}
          onCheckedChange={(c) => onChange({ subFromEmployee: c === true })}
        />
        <Label htmlFor={`${idPrefix}-nik`}>Sub account from employee (NIK)</Label>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-drcr`}>Debit / Credit</Label>
        <select id={`${idPrefix}-drcr`} className={SELECT_CLASS} value={value.drcr} onChange={(e) => onChange({ drcr: e.target.value })}>
          <option value="D">D (debit)</option>
          <option value="C">C (credit)</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-desc`}>Description</Label>
        <Input id={`${idPrefix}-desc`} value={value.description} onChange={(e) => onChange({ description: e.target.value })} maxLength={200} />
        {touched && <FieldError message={errors.description} />}
      </div>
    </>
  )
}

function ServerError({ message }: { message: string }) {
  return message ? <FieldError message={message} /> : null
}

function CreateBody({ mode, onOpenChange }: { mode: Extract<GLSetupDialogMode, { kind: "create" }>; onOpenChange: (open: boolean) => void }) {
  const create = useCreateGLSetup()
  const [division, setDivision] = useState<string>(PAYROLL_DIVISIONS[0])
  const [journalType, setJournalType] = useState<string>(GL_JOURNAL_TYPES[0])
  const [glGroup, setGlGroup] = useState("")
  const [costGroup, setCostGroup] = useState("")
  const [component, setComponent] = useState("")
  const [lineKind, setLineKind] = useState<string>(GL_CHANGE_LINE_KINDS[0])
  const [account, setAccount] = useState<AccountFieldsState>({ accountMain: "", accountSub: "", subFromEmployee: false, drcr: "D", description: "" })
  const [validFrom, setValidFrom] = useState("")
  const [reason, setReason] = useState("")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  const from = parseYymm(validFrom)
  const sysid = component.trim() === "" ? 0 : /^\d+$/.test(component.trim()) ? Number(component.trim()) : NaN
  const errors = {
    glGroup: glGroup.trim() === "" ? "GL group is required" : glGroup.trim().length > 50 ? "Max 50 characters" : "",
    costGroup: costGroup.trim().length > 15 ? "Max 15 characters" : "",
    validFrom: from === undefined ? "Valid from must be YYYYMM" : "",
    component:
      Number.isNaN(sysid)
        ? "Component id must be a number"
        : lineKind === "COMPONENT" && !sysid
          ? "Component id is required for COMPONENT"
          : lineKind !== "COMPONENT" && sysid
            ? "Leave empty for PAYABLE"
            : "",
    reason: reasonError(reason),
    ...accountErrors(account),
  }
  const invalid = Object.values(errors).some(Boolean)

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Add GL Setup"
      description={`Company: ${mode.companyName}. ${APPROVAL_NOTE}`}
      submitText="Submit for approval"
      size="lg"
      isLoading={create.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid || from === undefined) return
        try {
          await create.mutateAsync({
            companyId: mode.companyId,
            division,
            journalType,
            glGroup: glGroup.trim(),
            costGroup: costGroup.trim() || undefined,
            componentSysid: sysid || undefined,
            lineKind,
            accountMain: account.accountMain.trim(),
            accountSub: account.accountSub.trim() || undefined,
            subFromEmployee: account.subFromEmployee,
            drcr: account.drcr,
            description: account.description || undefined,
            validFrom: from,
            reason: reason.trim(),
          })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to create GL setup")
        }
      }}
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto px-1">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-setup-division">Division</Label>
            <select id="gl-setup-division" className={SELECT_CLASS} value={division} onChange={(e) => setDivision(e.target.value)}>
              {PAYROLL_DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-setup-journal">Journal type</Label>
            <select id="gl-setup-journal" className={SELECT_CLASS} value={journalType} onChange={(e) => setJournalType(e.target.value)}>
              {GL_JOURNAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-setup-group">GL group</Label>
            <Input id="gl-setup-group" value={glGroup} onChange={(e) => setGlGroup(e.target.value)} maxLength={50} />
            {touched && <FieldError message={errors.glGroup} />}
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-setup-cost">Cost group (empty = all)</Label>
            <Input id="gl-setup-cost" value={costGroup} onChange={(e) => setCostGroup(e.target.value)} maxLength={15} />
            {touched && <FieldError message={errors.costGroup} />}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-setup-kind">Line kind</Label>
            <select id="gl-setup-kind" className={SELECT_CLASS} value={lineKind} onChange={(e) => setLineKind(e.target.value)}>
              {GL_CHANGE_LINE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-setup-component">Component id (empty = none)</Label>
            <Input id="gl-setup-component" value={component} onChange={(e) => setComponent(e.target.value)} inputMode="numeric" />
            {touched && <FieldError message={errors.component} />}
          </div>
        </div>
        <AccountFields value={account} onChange={(p) => setAccount((a) => ({ ...a, ...p }))} touched={touched} idPrefix="gl-setup" />
        <div className="space-y-2">
          <Label htmlFor="gl-setup-from">Valid from (YYYYMM, open-ended; close it later)</Label>
          <Input id="gl-setup-from" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} placeholder="202701" />
          {touched && <FieldError message={errors.validFrom} />}
        </div>
        <ReasonField id="gl-setup-reason" value={reason} onChange={setReason} touched={touched} />
        <ServerError message={serverError} />
      </div>
    </FormDialog>
  )
}

function EditBody({ row, onOpenChange }: { row: GLSetup; onOpenChange: (open: boolean) => void }) {
  const update = useUpdateGLSetup()
  const [account, setAccount] = useState<AccountFieldsState>({
    accountMain: row.accountMain,
    accountSub: row.accountSub,
    subFromEmployee: row.subFromEmployee,
    drcr: row.drcr || "D",
    description: row.description,
  })
  const [typedEffective, setTypedEffective] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  // A change must take effect after the last APPROVED/CLOSED period of the division (backend rule). When the row starts
  // in or before it, suggest the month after (a new version; only possible for an open-ended row).
  const periods = usePayrollPeriods(row.division)
  const lastLocked = (periods.data ?? [])
    .filter((p) => p.status === "APPROVED" || p.status === "CLOSED")
    .reduce((m, p) => Math.max(m, p.yymm), 0)
  const suggested = lastLocked >= row.validFrom ? (lastLocked % 100 === 12 ? lastLocked + 89 : lastLocked + 1) : 0
  // Until the user types, the field shows the suggestion (derived, not copied into state).
  const effective = typedEffective ?? (suggested > 0 && row.validTo === 0 ? String(suggested) : "")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")
  const eff = effective.trim() === "" ? 0 : parseYymm(effective)
  const effError =
    eff === undefined
      ? "Effective period must be YYYYMM or empty"
      : eff > 0 && (eff < row.validFrom || (row.validTo > 0 && eff > row.validTo))
        ? "Effective period must be within the row's validity"
        : ""
  const invalid = Object.values(accountErrors(account)).some(Boolean) || Boolean(effError) || Boolean(reasonError(reason))

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Edit GL Setup"
      description={`${row.division} / ${row.journalType} / ${row.glGroup} / ${row.lineKind}, valid ${formatYymm(row.validFrom)}. The key cannot be changed. ${APPROVAL_NOTE}`}
      submitText="Submit for approval"
      isLoading={update.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid || eff === undefined) return
        try {
          await update.mutateAsync({
            id: row.id,
            accountMain: account.accountMain.trim(),
            accountSub: account.accountSub.trim() || undefined,
            subFromEmployee: account.subFromEmployee,
            drcr: account.drcr,
            description: account.description || undefined,
            effectiveYymm: eff || undefined,
            reason: reason.trim(),
          })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to update GL setup")
        }
      }}
    >
      <div className="space-y-4">
        <AccountFields value={account} onChange={(p) => setAccount((a) => ({ ...a, ...p }))} touched={touched} idPrefix="gl-setup-edit" />
        <div className="space-y-2">
          <Label htmlFor="gl-setup-edit-eff">Effective from (YYYYMM, empty = {formatYymm(row.validFrom)}, in place)</Label>
          <Input
            id="gl-setup-edit-eff"
            value={effective}
            onChange={(e) => setTypedEffective(e.target.value)}
            placeholder={String(row.validFrom)}
          />
          <p className="text-xs text-muted-foreground">
            A change applies only from a period after the last APPROVED/CLOSED period
            {lastLocked > 0 ? ` (${formatYymm(lastLocked)})` : ""}. Empty (in place) is allowed only when valid from is after it;
            a later period opens a new version and needs an open-ended row.
          </p>
          {touched && <FieldError message={effError} />}
        </div>
        <ReasonField id="gl-setup-edit-reason" value={reason} onChange={setReason} touched={touched} />
        <ServerError message={serverError} />
      </div>
    </FormDialog>
  )
}

function CloseBody({ row, onOpenChange }: { row: GLSetup; onOpenChange: (open: boolean) => void }) {
  const close = useCloseGLSetup()
  const [validTo, setValidTo] = useState(row.validTo > 0 ? String(row.validTo) : "")
  const [reason, setReason] = useState("")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")
  const to = parseYymm(validTo)
  const error = to === undefined ? "Valid to must be YYYYMM" : to < row.validFrom ? `Valid to must be on or after ${formatYymm(row.validFrom)}` : ""

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Close GL Setup"
      description={`${row.division} / ${row.journalType} / ${row.glGroup} / ${row.lineKind}, valid from ${formatYymm(row.validFrom)}. Sets (or shortens) the last month it applies. ${APPROVAL_NOTE}`}
      submitText="Submit for approval"
      isLoading={close.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (error || to === undefined || reasonError(reason)) return
        try {
          await close.mutateAsync({ id: row.id, validTo: to, reason: reason.trim() })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to close GL setup")
        }
      }}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="gl-setup-close-to">Valid to (YYYYMM)</Label>
          <Input id="gl-setup-close-to" value={validTo} onChange={(e) => setValidTo(e.target.value)} placeholder="202712" />
          {touched && <FieldError message={error} />}
        </div>
        <ReasonField id="gl-setup-close-reason" value={reason} onChange={setReason} touched={touched} />
        <ServerError message={serverError} />
      </div>
    </FormDialog>
  )
}
