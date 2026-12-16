"use client"

// Employee sync report (T189, D-112 (1)): read-only history of `sync hris-emp` runs (dry-run and -apply) of one company, newest first, with one
// run's report items filtered by category. Company, open run and category live in the URL; cursor pagination ("Load more" appends). PII is
// masked by the backend (D-94 (2)); nothing is written or logged here. 403 = no access. Runs without a division are visible only to a
// user with scope on every division of the company, so a division-scoped user sees fewer (or no) runs.

import Link from "next/link"
import { X } from "lucide-react"
import { Suspense, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import { SyncItemsTable, SyncRunsTable, formatSyncCounts, syncRunMode } from "@/components/payroll"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCursorPager, usePayrollCompanies, usePayrollSyncRun, usePayrollSyncRuns } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { EmployeeSyncItem, EmployeeSyncRun } from "@/types/generated/payroll/v1/empsync"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.employee.sync.view"

/** One flat object so everything lives in the URL. Empty string = none. */
interface SyncFilterValues {
  /** Company id as text. */
  company: string
  /** Open run id as text. */
  run: string
  category: string
}

const DEFAULT_FILTERS: SyncFilterValues = { company: "", run: "", category: "" }

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.statusCode === 403
}

const accessMessage = () => `You do not have access to the employee sync report (${PERM_HINT}).`

function LoadMore({ show, busy, onClick }: { show: boolean; busy: boolean; onClick: () => void }): ReactNode {
  if (!show) return null
  return (
    <div className="flex justify-center">
      <Button variant="outline" onClick={onClick} disabled={busy}>
        Load more
      </Button>
    </div>
  )
}

function RunDetailCard({ companyId, runId, category, onCategory, onClose }: { companyId: number; runId: number; category: string; onCategory: (c: string) => void; onClose: () => void }) {
  const pager = useCursorPager<EmployeeSyncItem>(`${runId}|${category}`)
  const query = usePayrollSyncRun({ id: runId, companyId, category: category || undefined, limit: PAGE_SIZE, cursor: pager.cursor || undefined })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const run = query.data?.run
  const initialError = isError && v.loadedCount === 0
  // Category choices come from the run's own counts (plus the one currently selected, so a stale URL value stays visible).
  const categories = Array.from(new Set([...Object.keys(run?.counts ?? {}), ...(category ? [category] : [])])).sort()
  const mode = run ? syncRunMode(run) : undefined

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
          {`Run #${runId}`}
          {mode && <Badge variant={mode.variant}>{mode.label}</Badge>}
        </CardTitle>
        <CardDescription>
          {run
            ? `${run.division || "All divisions"} - HRIS ${run.hrisRows} / Payroll ${run.payrollRows} rows - ${formatSyncCounts(run.counts)}`
            : isLoading
              ? "Loading..."
              : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(error) ? accessMessage() : error instanceof Error ? error.message : "Failed to load the run"}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={category || ALL} onValueChange={(c) => onCategory(c === ALL ? "" : c)}>
                <SelectTrigger className="w-[220px]" aria-label="Category">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All categories</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-sm text-muted-foreground">{`${v.rows.length} item(s) loaded${v.nextCursor ? " - more available" : ""}`}</span>
            </div>
            <SyncItemsTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} />
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(error) ? accessMessage() : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
          </>
        )}
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="mr-1 h-4 w-4" />
          Close detail
        </Button>
      </CardContent>
    </Card>
  )
}

function SyncPageContent() {
  const [filters, setFilters] = useUrlState<SyncFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const companyId = Number(filters.company)
  const runId = Number(filters.run)
  const needCompany = !(companyId > 0)
  const pager = useCursorPager<EmployeeSyncRun>(filters.company)
  const query = usePayrollSyncRuns({ companyId: companyId > 0 ? companyId : 0, limit: PAGE_SIZE, cursor: pager.cursor || undefined })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const initialError = isError && v.loadedCount === 0

  return (
    <div className="space-y-4">
      <PageHeader title="Employee Sync Report" subtitle="History of the HRIS employee sync (sync hris-emp), newest first (read-only)" />
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Runs</CardTitle>
          <CardDescription>
            {needCompany
              ? "Select a company to list its sync runs."
              : isLoading && v.loadedCount === 0
                ? "Loading..."
                : `${v.rows.length} run(s) loaded${v.nextCursor ? " - more available" : ""}. Runs covering all divisions are visible only to users with access to every division of the company.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filters.company || ALL} onValueChange={(c) => setFilters({ company: c === ALL ? "" : c, run: "", category: "" })}>
              <SelectTrigger className="w-[200px]" aria-label="Company">
                <SelectValue placeholder="Company" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Select company</SelectItem>
                {(companies.data ?? []).map((c) => (
                  <SelectItem key={c.companyId} value={String(c.companyId)}>
                    {c.name || c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="link" size="sm" asChild>
              <Link href="/hr/payroll/employees">Back to employees</Link>
            </Button>
          </div>
          {needCompany ? null : initialError ? (
            <p role="alert" className="text-sm text-destructive">
              {isForbidden(error) ? accessMessage() : error instanceof Error ? error.message : "Failed to load the sync runs"}
            </p>
          ) : (
            <>
              <SyncRunsTable
                data={v.rows}
                isLoading={isLoading && v.loadedCount === 0}
                selectedId={runId > 0 ? runId : undefined}
                onSelect={(id) => setFilters({ ...filters, run: String(id), category: "" })}
              />
              {isError && (
                <p role="alert" className="text-sm text-destructive">
                  {isForbidden(error) ? accessMessage() : "Failed to load the next page"}
                </p>
              )}
              <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
            </>
          )}
          <p className="text-xs text-muted-foreground">This screen is read-only. Applying the sync stays with the operator (runbook).</p>
        </CardContent>
      </Card>
      {!needCompany && runId > 0 && (
        <RunDetailCard
          companyId={companyId}
          runId={runId}
          category={filters.category}
          onCategory={(c) => setFilters({ ...filters, category: c })}
          onClose={() => setFilters({ ...filters, run: "", category: "" })}
        />
      )}
    </div>
  )
}

export default function SyncPageClient() {
  return (
    <Suspense>
      <SyncPageContent />
    </Suspense>
  )
}
