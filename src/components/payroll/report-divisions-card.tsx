"use client"

// "Bank report text per division" (T217, D-121 (4)(5)): the Mandiri branch, the escrow account and the two signers of the BANK
// cover letter, one row per (company, division). Divisions of the company without a row are listed as "Not set": the BANK export
// of such a division fails (D-121 (2)), so the gap is visible here. The Edit/Set action and its dialog appear only with
// payroll.master.company.update; without it the table is read-only. Backend messages are shown as sent.

import { Pencil } from "lucide-react"
import { useState } from "react"

import { DataTable, FormDialog, type ColumnDef, type RowAction } from "@/components/shared"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { usePayrollDivisions, usePayrollReportDivisions, useUpsertReportDivision } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { usePermission } from "@/lib/hooks/use-permission"
import type { ReportDivision } from "@/types/generated/payroll/v1/report_division"

import { PERM_CALENDAR_UPDATE } from "./payroll-format"

const MAX_TEXT = 100
const MAX_ESCROW = 40

interface Row {
  division: string
  /** undefined = the division has no row yet. */
  data?: ReportDivision
}

interface FieldDef {
  key: "bankBranch" | "escrowAccount" | "signer1Name" | "signer1Title" | "signer2Name" | "signer2Title"
  label: string
  max: number
}

const FIELDS: FieldDef[] = [
  { key: "bankBranch", label: "Bank branch", max: MAX_TEXT },
  { key: "escrowAccount", label: "Escrow account", max: MAX_ESCROW },
  { key: "signer1Name", label: "Signer 1 name", max: MAX_TEXT },
  { key: "signer1Title", label: "Signer 1 title", max: MAX_TEXT },
  { key: "signer2Name", label: "Signer 2 name", max: MAX_TEXT },
  { key: "signer2Title", label: "Signer 2 title", max: MAX_TEXT },
]

type FormValues = Record<FieldDef["key"], string>

function initialValues(d?: ReportDivision): FormValues {
  return {
    bankBranch: d?.bankBranch ?? "",
    escrowAccount: d?.escrowAccount ?? "",
    signer1Name: d?.signer1Name ?? "",
    signer1Title: d?.signer1Title ?? "",
    signer2Name: d?.signer2Name ?? "",
    signer2Title: d?.signer2Title ?? "",
  }
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.statusCode === 403) {
    return "You do not have access to the bank report text (payroll.master.company.view) or to this division."
  }
  return error instanceof Error ? error.message : fallback
}

function ReportDivisionDialog({ companyId, row, onOpenChange }: { companyId: number; row: Row; onOpenChange: (open: boolean) => void }) {
  const upsert = useUpsertReportDivision()
  const [values, setValues] = useState<FormValues>(() => initialValues(row.data))
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState("")

  const errors = Object.fromEntries(
    FIELDS.map((f) => {
      const v = values[f.key].trim()
      return [f.key, v === "" ? `${f.label} is required` : v.length > f.max ? `Max ${f.max} characters` : ""]
    })
  ) as FormValues
  const invalid = Object.values(errors).some(Boolean)

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={`Bank report text: ${row.division}`}
      description="Printed on the BANK cover letter of this division. Every field is required; there is no fallback to another division."
      submitText="Save"
      isLoading={upsert.isPending}
      onSubmit={async () => {
        setTouched(true)
        setServerError("")
        if (invalid) return
        try {
          await upsert.mutateAsync({
            companyId,
            division: row.division,
            bankBranch: values.bankBranch.trim(),
            escrowAccount: values.escrowAccount.trim(),
            signer1Name: values.signer1Name.trim(),
            signer1Title: values.signer1Title.trim(),
            signer2Name: values.signer2Name.trim(),
            signer2Title: values.signer2Title.trim(),
          })
          onOpenChange(false)
        } catch (e) {
          setServerError(e instanceof Error ? e.message : "Failed to save bank report text")
        }
      }}
    >
      <div className="space-y-4">
        {FIELDS.map((f) => (
          <div key={f.key} className="space-y-2">
            <Label htmlFor={`rd-${f.key}`}>{f.label}</Label>
            <Input
              id={`rd-${f.key}`}
              value={values[f.key]}
              maxLength={f.max}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
            />
            {touched && errors[f.key] && (
              <p role="alert" className="text-sm text-destructive">
                {errors[f.key]}
              </p>
            )}
          </div>
        ))}
        {serverError && (
          <p role="alert" className="text-sm text-destructive">
            {serverError}
          </p>
        )}
      </div>
    </FormDialog>
  )
}

/** Merge the company's divisions with the stored rows (a row whose division is no longer listed is kept). */
export function mergeReportRows(divisions: string[], rows: ReportDivision[]): Row[] {
  const byDivision = new Map(rows.map((r) => [r.division, r]))
  const names = [...new Set([...divisions, ...rows.map((r) => r.division)])].sort()
  return names.map((division) => ({ division, data: byDivision.get(division) }))
}

export function ReportDivisionsCard({ companyId, companyCode }: { companyId: number; companyCode?: string }) {
  const { hasPermission } = usePermission()
  const canWrite = hasPermission(PERM_CALENDAR_UPDATE)
  const divisions = usePayrollDivisions(companyId)
  const reports = usePayrollReportDivisions(companyId)
  const [editing, setEditing] = useState<Row | null>(null)

  const rows = mergeReportRows((divisions.data ?? []).map((d) => d.code), reports.data ?? [])
  const unset = rows.filter((r) => !r.data).length
  const none = <span className="text-muted-foreground">Not set</span>

  const columns: ColumnDef<Row>[] = [
    { id: "division", header: "Division", cell: (r) => <span className="font-mono font-medium">{r.division}</span> },
    { id: "branch", header: "Bank branch", cell: (r) => r.data?.bankBranch || none },
    { id: "escrow", header: "Escrow account", hideOnMobile: true, cell: (r) => (r.data ? <span className="font-mono">{r.data.escrowAccount}</span> : "-") },
    { id: "signer1", header: "Signer 1", hideOnMobile: true, cell: (r) => (r.data ? `${r.data.signer1Name} (${r.data.signer1Title})` : "-") },
    { id: "signer2", header: "Signer 2", hideOnMobile: true, cell: (r) => (r.data ? `${r.data.signer2Name} (${r.data.signer2Title})` : "-") },
    { id: "updated", header: "Updated", hideOnMobile: true, cell: (r) => (r.data ? `${r.data.updatedAt} ${r.data.updatedBy}`.trim() : "-") },
  ]
  const actions: RowAction<Row>[] = canWrite
    ? [{ id: "edit", label: "Edit", icon: <Pencil className="h-4 w-4" />, onClick: (r) => setEditing(r) }]
    : []
  // A divisions failure is already shown by the divisions card above; here the stored rows still list.
  const error = reports.isError ? errorText(reports.error, "Failed to load bank report text") : ""

  return (
    <Card>
      <CardHeader>
        <CardTitle>Laporan bank per divisi</CardTitle>
        <CardDescription>
          {reports.isLoading || divisions.isLoading
            ? "Loading..."
            : unset > 0
              ? `${unset} division(s)${companyCode ? ` of ${companyCode}` : ""} have no bank report text: their BANK export fails until it is set.`
              : `Bank branch, escrow account and signers of the BANK cover letter${companyCode ? ` (${companyCode})` : ""}.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {editing && <ReportDivisionDialog companyId={companyId} row={editing} onOpenChange={(open) => !open && setEditing(null)} />}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            actions={actions.length > 0 ? actions : undefined}
            getRowKey={(r) => r.division}
            isLoading={reports.isLoading || divisions.isLoading}
            emptyMessage="No divisions to configure"
            emptyDescription="This company has no division for a bank report text"
          />
        )}
      </CardContent>
    </Card>
  )
}
