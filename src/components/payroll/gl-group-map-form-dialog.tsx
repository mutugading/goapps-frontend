"use client"

// GL group map write dialogs (T136, D-98 (4)(7), D-100): Put (add, or edit the GL group of an existing key) and Delete
// (confirmation). The key is (company, division, level, dept_code); an empty dept_code is the all-departments row.
// Mounted only while open. Backend errors are shown as sent and keep the dialog open.

import { useState } from "react"

import { ConfirmDialog, FormDialog } from "@/components/shared"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDeleteGLGroupMap, usePutGLGroupMap } from "@/hooks/payroll"
import type { GLGroupMap } from "@/types/generated/payroll/v1/gl"

import { PAYROLL_DIVISIONS } from "./payroll-format"

export type GLGroupMapDialogMode =
  | { kind: "create"; companyId: number; companyName: string }
  | { kind: "edit"; row: GLGroupMap }
  | { kind: "delete"; row: GLGroupMap }

interface GLGroupMapFormDialogProps {
  mode: GLGroupMapDialogMode | null
  onOpenChange: (open: boolean) => void
}

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm"

function FieldError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

function describeKey(row: GLGroupMap): string {
  return `${row.division} / ${row.level} / ${row.deptCode || "all departments"}`
}

export function GLGroupMapFormDialog({ mode, onOpenChange }: GLGroupMapFormDialogProps) {
  if (!mode) return null
  if (mode.kind === "delete") return <DeleteBody row={mode.row} onOpenChange={onOpenChange} />
  return <PutBody mode={mode} onOpenChange={onOpenChange} />
}

function PutBody({ mode, onOpenChange }: { mode: Exclude<GLGroupMapDialogMode, { kind: "delete" }>; onOpenChange: (open: boolean) => void }) {
  const put = usePutGLGroupMap()
  const row = mode.kind === "edit" ? mode.row : null
  const companyId = row ? row.companyId : mode.kind === "create" ? mode.companyId : 0
  const [division, setDivision] = useState<string>(row?.division ?? PAYROLL_DIVISIONS[0])
  const [level, setLevel] = useState(row?.level ?? "")
  const [deptCode, setDeptCode] = useState(row?.deptCode ?? "")
  const [glGroup, setGlGroup] = useState(row?.glGroup ?? "")
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  const errors = {
    level: level.trim() === "" ? "Level is required" : level.trim().length > 50 ? "Max 50 characters" : "",
    deptCode: deptCode.trim().length > 10 ? "Max 10 characters" : "",
    glGroup: glGroup.trim() === "" ? "GL group is required" : glGroup.trim().length > 50 ? "Max 50 characters" : "",
  }
  const invalid = Object.values(errors).some(Boolean)

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={row ? "Edit GL Group Map" : "Add GL Group Map"}
      description={row ? `${describeKey(row)}. Only the GL group can change.` : `Company: ${mode.kind === "create" ? mode.companyName : ""}`}
      submitText={row ? "Save" : "Add"}
      isLoading={put.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid) return
        try {
          await put.mutateAsync({
            companyId,
            division,
            level: level.trim(),
            glGroup: glGroup.trim(),
            deptCode: deptCode.trim() || undefined,
          })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to save GL group map")
        }
      }}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="gl-map-division">Division</Label>
          <select id="gl-map-division" className={SELECT_CLASS} value={division} disabled={!!row} onChange={(e) => setDivision(e.target.value)}>
            {PAYROLL_DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="gl-map-level">Level</Label>
            <Input id="gl-map-level" value={level} disabled={!!row} onChange={(e) => setLevel(e.target.value)} maxLength={50} />
            {touched && <FieldError message={errors.level} />}
          </div>
          <div className="space-y-2">
            <Label htmlFor="gl-map-dept">Department (empty = all)</Label>
            <Input id="gl-map-dept" value={deptCode} disabled={!!row} onChange={(e) => setDeptCode(e.target.value)} maxLength={10} />
            {touched && <FieldError message={errors.deptCode} />}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="gl-map-group">GL group</Label>
          <Input id="gl-map-group" value={glGroup} onChange={(e) => setGlGroup(e.target.value)} maxLength={50} />
          {touched && <FieldError message={errors.glGroup} />}
        </div>
        <FieldError message={serverError} />
      </div>
    </FormDialog>
  )
}

function DeleteBody({ row, onOpenChange }: { row: GLGroupMap; onOpenChange: (open: boolean) => void }) {
  const del = useDeleteGLGroupMap()

  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      title="Delete GL Group Map"
      description={`Delete ${describeKey(row)} (GL group ${row.glGroup})? Employees that depended on it show up as GL_UNMAPPED in the next preview or export.`}
      variant="destructive"
      confirmText="Delete"
      isLoading={del.isPending}
      onConfirm={async () => {
        try {
          await del.mutateAsync({ companyId: row.companyId, division: row.division, level: row.level, deptCode: row.deptCode || undefined })
          onOpenChange(false)
        } catch {
          // the hook toasts the backend message as sent (the confirm dialog closes on click, like the period actions)
        }
      }}
    />
  )
}
