"use client"

// Payroll PPh subsidy (T160, D-104 (4)(6)): read-only subsidy rules of one company (tab Rules, ordered by priority) and the overrides of one
// company + period (tab Override, needs a period; "Load more" cursor). Filters and the tab live in the URL. Amounts are shown as the backend
// sends them ("***" without payroll.salary.amount.view); expressions are plain text and never evaluated. No write buttons: draft/approve wait for G1.

import { X } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import { PAYROLL_DIVISIONS, SubsidyOverridesTable, SubsidyRulesTable, parseYymm } from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePayrollCompanies, usePayrollSubsidyOverrides, usePayrollSubsidyRules } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { SubsidyOverride } from "@/types/generated/payroll/v1/subsidy"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.report.data.view"
const RULE_STATUSES = ["DRAFT", "PENDING_APPROVAL", "ACTIVE", "RETIRED"] as const
const APPLIES_TO = ["SALARY", "THR", "BONUS"] as const

/** One flat object so every filter and the tab live in the URL. Empty string = none. */
interface SubsidyFilterValues {
  /** Company id as text. */
  company: string
  tab: string
  /** Free text, "202701" or "2027-01". Optional for rules, required for overrides. */
  yymm: string
  /** Rules only. */
  status: string
  appliesTo: string
  /** Overrides only. */
  division: string
  nik: string
}

const DEFAULT_FILTERS: SubsidyFilterValues = { company: "", tab: "rules", yymm: "", status: "", appliesTo: "", division: "", nik: "" }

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
  return `You do not have access to the subsidy rules (${PERM_HINT}).`
}

interface PanelProps {
  filters: SubsidyFilterValues
  onChange: (patch: Partial<SubsidyFilterValues>) => void
}

function CompanySelect({ filters, onChange, companies = [] }: PanelProps & { companies: Company[] | undefined }) {
  return (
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
  )
}

function OptionSelect({ label, all, value, options, onValue }: { label: string; all: string; value: string; options: readonly string[]; onValue: (v: string) => void }) {
  return (
    <Select value={value || ALL} onValueChange={(v) => onValue(v === ALL ? "" : v)}>
      <SelectTrigger className="w-[170px]" aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function PeriodInput({ filters, onChange }: PanelProps) {
  return (
    <Input
      aria-label="Period (yyyymm)"
      placeholder="Period yyyymm"
      inputMode="numeric"
      maxLength={7}
      className="w-[150px]"
      value={filters.yymm}
      onChange={(e) => onChange({ yymm: e.target.value })}
    />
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

function ResetButton({ show, onClick }: { show: boolean; onClick: () => void }) {
  if (!show) return null
  return (
    <Button variant="ghost" size="sm" onClick={onClick}>
      <X className="mr-1 h-4 w-4" />
      Reset
    </Button>
  )
}

function RulesCard({ filters, onChange, companies }: PanelProps & { companies: Company[] | undefined }) {
  const companyId = Number(filters.company)
  const needCompany = !(companyId > 0)
  const yymm = parseYymm(filters.yymm)
  const badPeriod = filters.yymm !== "" && yymm === undefined
  const query = usePayrollSubsidyRules({
    companyId: companyId > 0 ? companyId : 0,
    status: filters.status || undefined,
    appliesTo: filters.appliesTo || undefined,
    yymm,
  })
  const rows = query.data ?? []
  const active = [filters.status, filters.appliesTo, filters.yymm].some((v) => v !== "")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rules</CardTitle>
        <CardDescription>
          {needCompany ? "Select a company to list its subsidy rules." : query.isLoading ? "Loading..." : `${rows.length} rule(s), ordered by priority. The expressions are shown as text and are not evaluated here.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <CompanySelect filters={filters} onChange={onChange} companies={companies} />
          <OptionSelect label="Status" all="All statuses" value={filters.status} options={RULE_STATUSES} onValue={(v) => onChange({ status: v })} />
          <OptionSelect label="Applies to" all="All kinds" value={filters.appliesTo} options={APPLIES_TO} onValue={(v) => onChange({ appliesTo: v })} />
          <PeriodInput filters={filters} onChange={onChange} />
          <ResetButton show={active} onClick={() => onChange({ status: "", appliesTo: "", yymm: "" })} />
        </div>
        {badPeriod && <p className="text-xs text-destructive">Period must be yyyymm (for example 202701); the period filter is ignored until it is valid.</p>}
        {needCompany ? null : query.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(query.error) ? accessMessage() : query.error instanceof Error ? query.error.message : "Failed to load the subsidy rules"}
          </p>
        ) : (
          <SubsidyRulesTable data={rows} isLoading={query.isLoading} />
        )}
      </CardContent>
    </Card>
  )
}

function OverridesCard({ filters, onChange, companies }: PanelProps & { companies: Company[] | undefined }) {
  const companyId = Number(filters.company)
  const yymm = parseYymm(filters.yymm)
  const validPeriod = yymm !== undefined && yymm >= 190001
  const ready = companyId > 0 && validPeriod
  const badPeriod = filters.yymm !== "" && !validPeriod
  const pager = useCursorPager<SubsidyOverride>(JSON.stringify([filters.company, filters.yymm, filters.division, filters.nik]))
  const query = usePayrollSubsidyOverrides({
    companyId: companyId > 0 ? companyId : 0,
    yymm: validPeriod ? yymm : 0,
    division: filters.division || undefined,
    nik: filters.nik.trim() || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const initialError = isError && v.loadedCount === 0
  const active = [filters.yymm, filters.division, filters.nik].some((x) => x !== "")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Overrides</CardTitle>
        <CardDescription>
          {!ready
            ? "Choose a company and a period (yyyymm) to list the subsidy overrides."
            : isLoading && v.loadedCount === 0
              ? "Loading..."
              : `${v.rows.length} override(s) loaded${v.nextCursor ? " - more available" : ""}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <CompanySelect filters={filters} onChange={onChange} companies={companies} />
          <PeriodInput filters={filters} onChange={onChange} />
          <OptionSelect label="Division" all="All Divisions" value={filters.division} options={PAYROLL_DIVISIONS} onValue={(d) => onChange({ division: d })} />
          <Input aria-label="NIK" placeholder="NIK" className="w-[150px]" value={filters.nik} onChange={(e) => onChange({ nik: e.target.value })} />
          <ResetButton show={active} onClick={() => onChange({ yymm: "", division: "", nik: "" })} />
        </div>
        {badPeriod && <p className="text-xs text-destructive">Period must be yyyymm (for example 202701).</p>}
        {!ready ? null : initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(error) ? accessMessage() : error instanceof Error ? error.message : "Failed to load the subsidy overrides"}
          </p>
        ) : (
          <>
            <SubsidyOverridesTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} />
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(error) ? accessMessage() : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

function SubsidyPageContent() {
  const [filters, setFilters] = useUrlState<SubsidyFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<SubsidyFilterValues>) => setFilters({ ...filters, ...patch })
  const tab = filters.tab === "overrides" ? "overrides" : "rules"

  return (
    <div className="space-y-4">
      <PageHeader title="PPh Subsidy" subtitle="PPh subsidy rules and per-period overrides (read-only)" />
      <Tabs value={tab} onValueChange={(v) => onChange({ tab: v })}>
        <TabsList>
          <TabsTrigger value="rules" className="cursor-pointer">
            Rules
          </TabsTrigger>
          <TabsTrigger value="overrides" className="cursor-pointer">
            Overrides
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "rules" ? <RulesCard filters={filters} onChange={onChange} companies={companies.data} /> : <OverridesCard filters={filters} onChange={onChange} companies={companies.data} />}
      <p className="text-xs text-muted-foreground">This screen is read-only. Drafting, submitting and approving rules and overrides stay disabled until G1 (4-eyes).</p>
    </div>
  )
}

export default function SubsidyPageClient() {
  return (
    <Suspense>
      <SubsidyPageContent />
    </Suspense>
  )
}
