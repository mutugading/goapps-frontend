"use client"

// GL export layout editor (T210, D-116 (5)): the 13 columns of the `upload` sheet / CSV Orion in position order. Anyone who
// can read GL data sees the table; the up/down buttons, header inputs and Save appear only with payroll.gl.setup.update
// (`canWrite`). Only order and header text change: the field keys are fixed. The same rules as the backend are checked
// before saving (13 keys once each, header 1..60, no control characters, no leading = + - @); the backend message is
// shown as sent. Saving replaces the whole layout in one call.

import { ArrowDown, ArrowUp } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { usePayrollGLExportLayout, useUpdateGLExportLayout } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import type { GLExportLayoutColumn } from "@/types/generated/payroll/v1/gl"

import { moveGLLayoutColumn, validateGLLayout, type GLLayoutDraftColumn } from "./gl-layout-rules"

interface GLLayoutEditorProps {
  canWrite: boolean
}

const sameLayout = (a: readonly GLLayoutDraftColumn[], b: readonly GLLayoutDraftColumn[]) =>
  a.length === b.length && a.every((c, i) => c.fieldKey === b[i].fieldKey && c.header === b[i].header)

const toDraft = (cols: GLExportLayoutColumn[]): GLLayoutDraftColumn[] => cols.map((c) => ({ fieldKey: c.fieldKey, header: c.header }))

export function GLLayoutEditor({ canWrite }: GLLayoutEditorProps) {
  const query = usePayrollGLExportLayout()
  const save = useUpdateGLExportLayout()
  const [draft, setDraft] = useState<GLLayoutDraftColumn[] | null>(null)
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  if (query.isLoading) return <Skeleton className="h-64 w-full" />
  if (query.isError) {
    const forbidden = query.error instanceof ApiError && query.error.statusCode === 403
    return (
      <p role="alert" className="text-sm text-destructive">
        {forbidden
          ? "You do not have access to the GL export layout (payroll.report.data.view)."
          : query.error instanceof Error
            ? query.error.message
            : "Failed to load the GL export layout"}
      </p>
    )
  }

  const saved = toDraft(query.data ?? [])
  const rows = draft ?? saved
  const dirty = draft !== null && !sameLayout(draft, saved)
  const { headerErrors, layoutError } = validateGLLayout(rows)
  const invalid = layoutError !== "" || headerErrors.some(Boolean)

  const edit = (next: GLLayoutDraftColumn[]) => {
    setDraft(next)
    setServerError("")
  }

  const onSave = async () => {
    setTouched(true)
    setServerError("")
    if (invalid) return
    try {
      await save.mutateAsync({ columns: rows.map((c) => ({ fieldKey: c.fieldKey, header: c.header.trim() })) })
      setDraft(null)
      setTouched(false)
    } catch (e) {
      setServerError(e instanceof Error ? e.message : "Failed to save the GL export layout")
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Column order and header text of the GL upload sheet and the CSV (journal type GAJI). The field of each column is fixed.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[80px]">Position</TableHead>
            <TableHead className="w-[140px]">Field</TableHead>
            <TableHead>Header</TableHead>
            {canWrite && <TableHead className="w-[120px]">Order</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c, i) => (
            <TableRow key={c.fieldKey}>
              <TableCell className="tabular-nums">{i + 1}</TableCell>
              <TableCell className="font-mono">{c.fieldKey}</TableCell>
              <TableCell>
                {canWrite ? (
                  <div className="space-y-1">
                    <Input
                      aria-label={`Header of ${c.fieldKey}`}
                      value={c.header}
                      onChange={(e) => edit(rows.map((x, j) => (j === i ? { ...x, header: e.target.value } : x)))}
                    />
                    {touched && headerErrors[i] && (
                      <p role="alert" className="text-sm text-destructive">
                        {headerErrors[i]}
                      </p>
                    )}
                  </div>
                ) : (
                  c.header
                )}
              </TableCell>
              {canWrite && (
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Move ${c.fieldKey} up`}
                      disabled={i === 0}
                      onClick={() => edit(moveGLLayoutColumn(rows, i, -1))}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Move ${c.fieldKey} down`}
                      disabled={i === rows.length - 1}
                      onClick={() => edit(moveGLLayoutColumn(rows, i, 1))}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {touched && layoutError && (
        <p role="alert" className="text-sm text-destructive">
          {layoutError}
        </p>
      )}
      {serverError && (
        <p role="alert" className="text-sm text-destructive">
          {serverError}
        </p>
      )}
      {canWrite && (
        <div className="flex gap-2">
          <Button onClick={onSave} disabled={!dirty || save.isPending}>
            {save.isPending ? "Saving..." : "Save layout"}
          </Button>
          <Button
            variant="outline"
            disabled={!dirty || save.isPending}
            onClick={() => {
              setDraft(null)
              setTouched(false)
              setServerError("")
            }}
          >
            Discard changes
          </Button>
        </div>
      )}
    </div>
  )
}
