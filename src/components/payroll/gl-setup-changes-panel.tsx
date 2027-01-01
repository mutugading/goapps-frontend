"use client"

// Pending GL setup changes (T256, D-133 (3)): Add/Edit/Close of a setup row only submit a change; another user approves
// (applied as a new version from the effective period) or rejects it (note required; the requester may withdraw). The
// 4-eyes rule is the backend's; the panel also hides Approve on the signed-in user's own changes. Approve asks for a
// confirmation. Approve/Reject appear only with payroll.gl.setup.update and only on PENDING rows; decided rows show who
// decided and the note. The status filter lists PENDING (default), APPLIED or REJECTED changes.

import { Check, X } from "lucide-react"
import { useState } from "react"

import { ConfirmDialog, DataTable, FormDialog, type ColumnDef, type RowAction } from "@/components/shared"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useApproveGLSetupChange, usePayrollGLSetupChanges, useRejectGLSetupChange } from "@/hooks/payroll"
import { useAuth } from "@/providers/auth-provider"
import type { GLSetupChange } from "@/types/generated/payroll/v1/gl"

import { PAYROLL_DIVISIONS, formatYymm } from "./payroll-format"

const SELECT_CLASS = "h-9 rounded-md border border-input bg-background px-3 text-sm"
const STATUSES = ["PENDING", "APPLIED", "REJECTED"] as const

const sameUser = (a: string | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase()

interface GLSetupChangesPanelProps {
  companyId: number
  /** Division filter of the page; empty = the first division (the backend refuses one outside the caller's scope). */
  division: string
  canDecide: boolean
}

export function GLSetupChangesPanel({ companyId, division, canDecide }: GLSetupChangesPanelProps) {
  const [div, setDiv] = useState(division || PAYROLL_DIVISIONS[0])
  const [status, setStatus] = useState<string>("PENDING")
  const [rejecting, setRejecting] = useState<GLSetupChange | null>(null)
  const [approving, setApproving] = useState<GLSetupChange | null>(null)
  const { user } = useAuth()
  const query = usePayrollGLSetupChanges({ companyId, division: div, status })
  const approve = useApproveGLSetupChange()
  const rows = query.data ?? []
  const pending = status === "PENDING"

  const actions: RowAction<GLSetupChange>[] =
    canDecide && pending
      ? [
          {
            id: "approve",
            label: "Approve",
            icon: <Check className="h-4 w-4" />,
            hidden: (r) => sameUser(user?.userId, r.requestedBy),
            disabled: () => approve.isPending,
            onClick: (r) => setApproving(r),
          },
          {
            id: "reject",
            label: "Reject",
            icon: <X className="h-4 w-4" />,
            variant: "destructive",
            onClick: (r) => setRejecting(r),
          },
        ]
      : []

  const columns: ColumnDef<GLSetupChange>[] = [
    { id: "id", header: "#", cell: (r) => r.id },
    { id: "action", header: "Action", cell: (r) => <Badge variant="outline">{r.action}</Badge> },
    {
      id: "key",
      header: "Setup",
      cell: (r) =>
        `${r.journalType} / ${r.glGroup} / ${r.lineKind}${r.componentCode ? ` ${r.componentCode}` : ""}${r.costGroup ? ` / ${r.costGroup}` : ""}`,
    },
    {
      id: "account",
      header: "New account",
      cell: (r) =>
        r.action === "DISABLE" ? (
          "-"
        ) : (
          <span className="font-mono">
            {r.accountMain}
            {r.accountSub ? ` / ${r.accountSub}` : ""}
            {r.subFromEmployee ? " (NIK)" : ""} {r.drcr}
          </span>
        ),
    },
    { id: "effective", header: "Effective", cell: (r) => formatYymm(r.effectiveYymm) },
    { id: "reason", header: "Reason", hideOnMobile: true, cell: (r) => r.reason || "-" },
    { id: "requestedBy", header: "Requested by", hideOnMobile: true, cell: (r) => r.requestedBy || "-" },
    ...(pending
      ? []
      : [
          { id: "decidedBy", header: "Decided by", hideOnMobile: true, cell: (r: GLSetupChange) => r.decidedBy || "-" },
          { id: "note", header: "Decision note", cell: (r: GLSetupChange) => r.decisionNote || "-" },
        ]),
  ]

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">GL setup changes (applied only after approval by another user)</h3>
        <select aria-label="Division of setup changes" className={SELECT_CLASS} value={div} onChange={(e) => setDiv(e.target.value)}>
          {PAYROLL_DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="Status of setup changes" className={SELECT_CLASS} value={status} onChange={(e) => setStatus(e.target.value)}>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>
      {query.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {query.error instanceof Error ? query.error.message : "Failed to load pending changes"}
        </p>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          actions={actions.length > 0 ? actions : undefined}
          getRowKey={(r) => String(r.id)}
          isLoading={query.isLoading}
          emptyMessage={`No ${status.toLowerCase()} GL setup changes`}
          emptyDescription="Changes submitted from Add / Edit / Close appear here"
        />
      )}
      {rejecting && <RejectDialog change={rejecting} onOpenChange={(open) => !open && setRejecting(null)} />}
      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => !open && setApproving(null)}
        title="Approve GL Setup Change"
        description={
          approving
            ? `Apply change #${approving.id} (${approving.action} ${approving.journalType} / ${approving.glGroup}) from ${formatYymm(approving.effectiveYymm)}? Requested by ${approving.requestedBy}.`
            : ""
        }
        confirmText="Approve"
        isLoading={approve.isPending}
        onConfirm={async () => {
          if (!approving) return
          try {
            await approve.mutateAsync({ id: approving.id })
          } catch {
            // toast in the hook
          }
          setApproving(null)
        }}
      />
    </div>
  )
}

function RejectDialog({ change, onOpenChange }: { change: GLSetupChange; onOpenChange: (open: boolean) => void }) {
  const reject = useRejectGLSetupChange()
  const [note, setNote] = useState("")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")
  const error = note.trim() === "" ? "A note is required" : ""
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Reject GL Setup Change"
      description={`Change #${change.id}: ${change.action} ${change.journalType} / ${change.glGroup}, effective ${formatYymm(change.effectiveYymm)}. It will not be applied.`}
      submitText="Reject"
      isLoading={reject.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (error) return
        try {
          await reject.mutateAsync({ id: change.id, note: note.trim() })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to reject GL setup change")
        }
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="gl-change-reject-note">Note</Label>
        <Input id="gl-change-reject-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        {touched && error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {serverError && (
          <p role="alert" className="text-sm text-destructive">
            {serverError}
          </p>
        )}
      </div>
    </FormDialog>
  )
}
