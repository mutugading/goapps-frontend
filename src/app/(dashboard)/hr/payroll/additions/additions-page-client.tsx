"use client"

// Payroll additions (T161, D-104 (5)(6)): read-only list of one company + division + period (all three required, the backend rejects
// the query without them), with a total per component over the whole result and "Load more" cursor pagination. Filters (NIK, type,
// component, source) live in the URL. Amounts are shown as the backend sends them ("***" without payroll.salary.amount.view).
// No write buttons: addition input still goes through Oracle (D-62) until G1. 403 = no access.

import { X } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import { AdditionTotalsTable, AdditionsTable, PAYROLL_DIVISIONS, parseYymm } from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { usePayrollAdditions, usePayrollCompanies } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { Addition } from "@/types/generated/payroll/v1/addition"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.report.data.view"
const SOURCES = ["MANUAL", "UPLOAD", "LOAN", "MIGRASI"] as const
const TYPES: { value: string; label: string }[] = [
  { value: "T", label: "T (allowance)" },
  { value: "P", label: "P (deduction)" },
]

/** One flat object so every filter lives in the URL. Empty string = none. */
interface AdditionFilterValues {
  /** Company id as text. */
  company: string
  division: string
  /** Free text, "202701" or "2027-01". */
  yymm: string
  nik: string
  type: string
  /** Component id as text. */
  component: string
  source: string
}

const DEFAULT_FILTERS: AdditionFilterValues = { company: "", division: "", yymm: "", nik: "", type: "", component: "", source: "" }

/** Pages already fetched before the one in `cursor`; both reset to the first page whenever `filterKey` changes. */
function useCursorPager<T>(filterKey: string) {
  const [loaded, setLoaded] = useState<T[]>([])
  const [cursor, setCursor] = useState("")
  const [seenKey, setSeenKey] = useState(filterKey)
  if (seenKey !== filterKey) {
    setSeenKey(filterKey)
    setLoaded([])
    setCursor("")
  }
  return {
    cursor,
    view(page: { data: T[]; nextCursor: string } | undefined) {
      const rows = [...loaded, ...(page?.data ?? [])]
      const nextCursor = page?.nextCursor ?? ""
      return {
        rows,
        nextCursor,
        loadedCount: loaded.length,
        loadMore: () => {
          setLoaded(rows)
          setCursor(nextCursor)
        },
      }
    },
  }
}

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.statusCode === 403
}

function accessMessage(): string {
  return `You do not have access to the additions (${PERM_HINT}).`
}

interface FiltersProps {
  filters: AdditionFilterValues
  onChange: (patch: Partial<AdditionFilterValues>) => void
  companies: Company[] | undefined
  badPeriod: boolean
}

function OptionSelect({ label, all, value, options, onValue }: { label: string; all: string; value: string; options: { value: string; label: string }[]; onValue: (v: string) => void }) {
  return (
    <Select value={value || ALL} onValueChange={(v) => onValue(v === ALL ? "" : v)}>
      <SelectTrigger className="w-[150px]" aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function AdditionFilters({ filters, onChange, companies = [], badPeriod }: FiltersProps) {
  const active = [filters.nik, filters.type, filters.component, filters.source].some((v) => v !== "")
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.company || ALL} onValueChange={(v) => onChange({ company: v === ALL ? "" : v })}>
          <SelectTrigger className="w-[170px]" aria-label="Company">
            <SelectValue placeholder="Company" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Select company</SelectItem>
            {companies.map((c) => (
              <SelectItem key={c.companyId} value={String(c.companyId)}>
                {c.name || c.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <OptionSelect label="Division" all="Select division" value={filters.division} options={PAYROLL_DIVISIONS.map((d) => ({ value: d, label: d }))} onValue={(v) => onChange({ division: v })} />
        <Input
          aria-label="Period (yyyymm)"
          placeholder="Period yyyymm"
          className="w-[150px]"
          inputMode="numeric"
          maxLength={7}
          value={filters.yymm}
          onChange={(e) => onChange({ yymm: e.target.value })}
        />
        <Input aria-label="NIK" placeholder="NIK" className="w-[150px]" value={filters.nik} onChange={(e) => onChange({ nik: e.target.value })} />
        <OptionSelect label="Type" all="All types" value={filters.type} options={TYPES} onValue={(v) => onChange({ type: v })} />
        <Input
          aria-label="Component id"
          placeholder="Component id"
          className="w-[130px]"
          inputMode="numeric"
          value={filters.component}
          onChange={(e) => onChange({ component: e.target.value.replace(/\D/g, "") })}
        />
        <OptionSelect label="Source" all="All sources" value={filters.source} options={SOURCES.map((s) => ({ value: s, label: s }))} onValue={(v) => onChange({ source: v })} />
        {active && (
          <Button variant="ghost" size="sm" onClick={() => onChange({ nik: "", type: "", component: "", source: "" })}>
            <X className="mr-1 h-4 w-4" />
            Reset
          </Button>
        )}
      </div>
      {badPeriod && <p className="text-xs text-destructive">Period must be yyyymm (for example 202701).</p>}
    </div>
  )
}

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

function AdditionsPageContent() {
  const [filters, setFilters] = useUrlState<AdditionFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<AdditionFilterValues>) => setFilters({ ...filters, ...patch })

  const companyId = Number(filters.company)
  const parsed = parseYymm(filters.yymm)
  const validPeriod = parsed !== undefined && parsed >= 190001
  const yymm = validPeriod ? parsed : 0
  const badPeriod = filters.yymm !== "" && !validPeriod
  const ready = companyId > 0 && validPeriod && filters.division !== ""
  const componentId = Number(filters.component)

  const pager = useCursorPager<Addition>(JSON.stringify(filters))
  const query = usePayrollAdditions({
    companyId: companyId > 0 ? companyId : 0,
    yymm,
    division: filters.division,
    nik: filters.nik.trim() || undefined,
    type: filters.type || undefined,
    componentId: componentId > 0 ? componentId : undefined,
    source: filters.source || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const initialError = isError && v.loadedCount === 0
  const totals = query.data?.totals ?? []

  return (
    <div className="space-y-4">
      <PageHeader title="Additions" subtitle="Payroll additions of one company, division and period (read-only)" />
      <Card>
        <CardHeader>
          <CardTitle>Entries</CardTitle>
          <CardDescription>
            {!ready
              ? "Select a company, a division and a period (yyyymm) to list the additions."
              : isLoading && v.loadedCount === 0
                ? "Loading..."
                : `${v.rows.length} row(s) loaded${v.nextCursor ? " - more available" : ""}. Ordered by NIK, type and component.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AdditionFilters filters={filters} onChange={onChange} companies={companies.data} badPeriod={badPeriod} />
          {!ready ? null : initialError ? (
            <p role="alert" className="text-sm text-destructive">
              {isForbidden(error) ? accessMessage() : error instanceof Error ? error.message : "Failed to load the additions"}
            </p>
          ) : (
            <>
              <AdditionsTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} />
              {isError && (
                <p role="alert" className="text-sm text-destructive">
                  {isForbidden(error) ? accessMessage() : "Failed to load the next page"}
                </p>
              )}
              <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
            </>
          )}
          <p className="text-xs text-muted-foreground">
            This screen is read-only. Addition input still goes through Oracle until G1. Amounts show *** when you lack payroll.salary.amount.view.
          </p>
        </CardContent>
      </Card>
      {ready && !initialError && (
        <Card>
          <CardHeader>
            <CardTitle>Totals per component</CardTitle>
            <CardDescription>Cover the whole filtered result, not only the loaded rows.</CardDescription>
          </CardHeader>
          <CardContent>
            <AdditionTotalsTable data={totals} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export default function AdditionsPageClient() {
  return (
    <Suspense>
      <AdditionsPageContent />
    </Suspense>
  )
}
