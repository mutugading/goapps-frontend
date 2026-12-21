"use client"

import { useState } from "react"
import { toast } from "sonner"

import { ConfirmDialog, DataTable, FormDialog, type ColumnDef } from "@/components/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { isRunCancelledError, useCancelRun, useDryRunPayroll, useRunProgress } from "@/hooks/payroll"
// UAT commit (T235) hooks are imported from their modules, not the barrel, so tests that stub the barrel keep the dry-only dialog.
import { usePayrollCompanies } from "@/hooks/payroll/use-payroll-master"
import { useCommitRunPayroll, useRunCapabilities } from "@/hooks/payroll/use-payroll-run"
import type { Run, RunEmployeeTotal, RunProgress } from "@/types/generated/payroll/v1/run"

import { MAX_DRY_RUN_NIK, PAYROLL_DIVISIONS, formatNominal, formatYymm, parseNikList, parseYymm } from "./payroll-format"

interface DryRunDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Dry run (D-71): calculates a period without saving anything. Mounted only while open, so the form resets.
 * Under the BFF UAT switch (T235, D-129 (3)) it also offers "Commit (UAT)" with a confirmation; without it the option is absent.
 */
export function DryRunDialog({ open, onOpenChange }: DryRunDialogProps) {
  if (!open) return null
  return <DryRunForm onOpenChange={onOpenChange} />
}

const employeeColumns: ColumnDef<RunEmployeeTotal>[] = [
  { id: "nik", header: "NIK", cellClassName: "font-mono", accessorKey: "nik" },
  { id: "name", header: "Name", cell: (row) => row.name || "-" },
  { id: "totalTunjangan", header: "Earnings", headerClassName: "text-right", cellClassName: "text-right font-mono", hideOnMobile: true, cell: (row) => formatNominal(row.totalTunjangan) },
  { id: "totalPotongan", header: "Deductions", headerClassName: "text-right", cellClassName: "text-right font-mono", hideOnMobile: true, cell: (row) => formatNominal(row.totalPotongan) },
  { id: "takeHome", header: "Take Home", headerClassName: "text-right", cellClassName: "text-right font-mono font-medium", cell: (row) => formatNominal(row.takeHome) },
]

const PHASE_LABELS: Record<string, string> = { LOAD: "Loading data", CALC: "Calculating", PERSIST: "Saving" }

/** Progress bar of the in-flight run (D-122 (4)); without a stream event yet (or SSE down) it stays indeterminate. */
function RunProgressBar({ progress }: { progress: RunProgress | null }) {
  const total = progress?.total ?? 0
  const done = progress?.done ?? 0
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0
  const label = progress ? (PHASE_LABELS[progress.phase] ?? progress.phase) : "Running"
  return (
    <div role="status" aria-live="polite" className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{label}...</span>
        {total > 0 && (
          <span className="font-mono text-muted-foreground">
            {done}/{total} ({pct}%)
          </span>
        )}
      </div>
      <Progress value={total > 0 ? pct : 0} aria-label="Dry run progress" className={total > 0 ? undefined : "animate-pulse"} />
    </div>
  )
}

type RunKind = "dry" | "commit"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function DryRunForm({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const dry = useDryRunPayroll()
  const commit = useCommitRunPayroll()
  const { commitAllowed } = useRunCapabilities()
  const [kindChoice, setKind] = useState<RunKind>("dry")
  // The switch can only hide the option: without it the form always runs dry.
  const kind: RunKind = commitAllowed ? kindChoice : "dry"
  const isCommit = kind === "commit"
  const [companyId, setCompanyId] = useState(0)
  const [processDate, setProcessDate] = useState("")
  const [confirmCommit, setConfirmCommit] = useState(false)
  // Kind of the run whose result is shown (dry result = "Not saved", commit result = "Saved").
  const [resultKind, setResultKind] = useState<RunKind>("dry")
  const cancel = useCancelRun()
  // request_id of the in-flight run (D-122 (2)); non-null only while CreateRun is pending, so the SSE stream stops after.
  const [requestId, setRequestId] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const progress = useRunProgress(requestId)
  const [yymmInput, setYymmInput] = useState("")
  const [division, setDivision] = useState<string>(PAYROLL_DIVISIONS[0])
  const [nikInput, setNikInput] = useState("")

  const yymm = parseYymm(yymmInput)
  const yymmInvalid = yymmInput !== "" && yymm === undefined
  const niks = parseNikList(nikInput)
  const nikTooMany = niks.length > MAX_DRY_RUN_NIK

  const commitReady = companyId > 0 && DATE_RE.test(processDate)

  const execute = async (runKind: RunKind) => {
    if (yymm === undefined) return
    const id = crypto.randomUUID()
    setCancelled(false)
    setResultKind(runKind)
    setRequestId(id)
    try {
      if (runKind === "commit") {
        await commit.mutateAsync({ yymm, division, companyId, processDate, requestId: id })
        toast.success("Run committed")
      } else {
        await dry.mutateAsync({ yymm, division, nik: niks, requestId: id })
      }
    } catch (e) {
      if (isRunCancelledError(e)) {
        // Cancelled by the user (D-122 (3)): not an error, nothing was saved.
        setCancelled(true)
      } else {
        // PERIOD_* / MISSING_ATTENDANCE etc.: show the backend message; keep the dialog open
        toast.error(e instanceof Error ? e.message : runKind === "commit" ? "Commit failed" : "Dry run failed")
      }
    } finally {
      setRequestId(null)
      setConfirmCancel(false)
    }
  }

  const onSubmit = async () => {
    if (yymm === undefined) return
    if (isCommit) {
      // Commit saves a run: ask first (T235). NIK list is not used (backend: commit per NIK not supported).
      if (commitReady) setConfirmCommit(true)
      return
    }
    if (nikTooMany) return
    await execute("dry")
  }

  const onConfirmCommit = async () => {
    setConfirmCommit(false)
    await execute("commit")
  }

  const isPending = dry.isPending || commit.isPending

  const onConfirmCancel = async () => {
    if (!requestId) return
    try {
      await cancel.mutateAsync(requestId)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to cancel the dry run")
    } finally {
      setConfirmCancel(false)
    }
  }

  const shown = resultKind === "commit" ? commit.data : dry.data
  const run = cancelled ? undefined : shown?.data
  const employees = cancelled ? [] : (shown?.employees ?? [])

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      size="xl"
      title="Dry Run Payroll"
      description={
        isCommit
          ? "Commit (UAT): calculates and SAVES the run for this period and division. Available only in the UAT environment."
          : "Calculates the period without saving anything: no run, lock, or audit record is created."
      }
      submitText={isCommit ? "Commit Run" : "Run Dry Run"}
      submitDisabled={isCommit && !commitReady}
      cancelText="Close"
      isLoading={isPending}
      onSubmit={onSubmit}
    >
      <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
        {commitAllowed && (
          <div className="space-y-2">
            <Label htmlFor="run-kind">Mode</Label>
            <select
              id="run-kind"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={kind}
              disabled={isPending}
              onChange={(e) => setKind(e.target.value === "commit" ? "commit" : "dry")}
            >
              <option value="dry">Dry run (not saved)</option>
              <option value="commit">Commit (UAT)</option>
            </select>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="dry-yymm">Period (yyyymm)</Label>
            <Input
              id="dry-yymm"
              inputMode="numeric"
              maxLength={7}
              placeholder="202701"
              value={yymmInput}
              onChange={(e) => setYymmInput(e.target.value)}
              aria-invalid={yymmInvalid}
            />
            {yymmInvalid && (
              <p role="alert" className="text-sm text-destructive">
                Use yyyymm, e.g. 202701.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="dry-division">Division</Label>
            <Select value={division} onValueChange={setDivision}>
              <SelectTrigger id="dry-division" aria-label="Division">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYROLL_DIVISIONS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {isCommit ? (
          <CommitFields
            companyId={companyId}
            onCompanyChange={setCompanyId}
            processDate={processDate}
            onProcessDateChange={setProcessDate}
          />
        ) : (
          <div className="space-y-2">
            <Label htmlFor="dry-nik">NIK list (optional, max {MAX_DRY_RUN_NIK})</Label>
            <Textarea
              id="dry-nik"
              rows={3}
              placeholder="Empty = all employees. Separate NIKs with commas, spaces, or new lines."
              value={nikInput}
              onChange={(e) => setNikInput(e.target.value)}
              aria-invalid={nikTooMany}
            />
            {nikTooMany && (
              <p role="alert" className="text-sm text-destructive">
                Too many NIKs ({niks.length}/{MAX_DRY_RUN_NIK}).
              </p>
            )}
          </div>
        )}

        {isPending && requestId && (
          <div className="space-y-2">
            <RunProgressBar progress={progress} />
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" disabled={cancel.isPending} onClick={() => setConfirmCancel(true)}>
                Batal
              </Button>
            </div>
          </div>
        )}

        {cancelled && !isPending && (
          <p role="status" className="rounded-md border p-3 text-sm text-muted-foreground">
            {resultKind === "commit" ? "Commit" : "Dry run"} dibatalkan (cancelled). Nothing was saved.
          </p>
        )}

        {run && <DryRunResult run={run} employees={employees} saved={resultKind === "commit"} />}
      </div>
      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this dry run?"
        description="The calculation stops and nothing is saved."
        variant="warning"
        confirmText="Yes, cancel"
        cancelText="Keep running"
        isLoading={cancel.isPending}
        onConfirm={onConfirmCancel}
      />
      <ConfirmDialog
        open={confirmCommit}
        onOpenChange={setConfirmCommit}
        title="Commit this payroll run?"
        description={`UAT only: the run for ${yymm !== undefined ? formatYymm(yymm) : "-"} ${division} is calculated and saved for all employees of the division (pay date ${processDate || "-"}). The period must then be approved and closed by another user.`}
        variant="warning"
        confirmText="Yes, commit"
        cancelText="Back"
        isLoading={commit.isPending}
        onConfirm={onConfirmCommit}
      />
    </FormDialog>
  )
}

interface CommitFieldsProps {
  companyId: number
  onCompanyChange: (id: number) => void
  processDate: string
  onProcessDateChange: (v: string) => void
}

/** Commit inputs (T235): company is required to commit (D-71 (3)), pay date YYYY-MM-DD; no NIK list. Mounted only for commit. */
function CommitFields({ companyId, onCompanyChange, processDate, onProcessDateChange }: CommitFieldsProps) {
  const companies = usePayrollCompanies()
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="commit-company">Company</Label>
        <select
          id="commit-company"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          value={companyId || ""}
          onChange={(e) => onCompanyChange(Number(e.target.value))}
        >
          <option value="">Select company</option>
          {(companies.data ?? []).map((c) => (
            <option key={c.companyId} value={c.companyId}>
              {c.code} - {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="commit-date">Pay date</Label>
        <Input id="commit-date" type="date" value={processDate} onChange={(e) => onProcessDateChange(e.target.value)} />
      </div>
      <p role="note" className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm sm:col-span-2">
        UAT: commit saves the run for all employees of the division (no NIK list). Approve and close need another user.
      </p>
    </div>
  )
}

function DryRunResult({ run, employees, saved = false }: { run: Run; employees: RunEmployeeTotal[]; saved?: boolean }) {
  const warnings = run.warnings ?? []
  return (
    <section aria-label="Dry run result" className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">
          Result {formatYymm(run.yymm)} {run.division}
        </h3>
        <Badge variant="outline">{saved ? `Saved (run #${run.runId})` : "Not saved"}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {run.companyId > 0 && <SummaryItem label="Company" value={`Company #${run.companyId}`} />}
        <SummaryItem label="Employees" value={String(run.employeeCount)} />
        <SummaryItem label="Total Earnings" value={formatNominal(run.totalTunjangan)} mono />
        <SummaryItem label="Total Deductions" value={formatNominal(run.totalPotongan)} mono />
        <SummaryItem label="Duration" value={`${run.durationMs} ms`} />
        <SummaryItem label="Rule set" value={run.ruleSetId ? `#${run.ruleSetId}` : "-"} />
      </dl>
      {warnings.length > 0 && (
        <div role="alert" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium">Warnings ({warnings.length})</p>
          <ul className="list-disc pl-5">
            {warnings.map((w, i) => (
              <li key={`${i}-${w}`}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      <DataTable
        data={employees}
        columns={employeeColumns}
        getRowKey={(row, i) => `${row.nik}-${i}`}
        emptyMessage="No employees calculated"
        emptyDescription="Check the period, division, and NIK list"
      />
    </section>
  )
}

function SummaryItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono font-medium" : "font-medium"}>{value}</dd>
    </div>
  )
}
