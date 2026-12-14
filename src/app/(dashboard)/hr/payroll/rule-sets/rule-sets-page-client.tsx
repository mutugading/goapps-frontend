"use client"

// Payroll rule sets (T152, D-103 (3)(6)): read-only list of the company's rule sets and the detail of one (tabs Constants and
// Components, division filter, "Used"/"Overridden" mark, params JSON formatted). Company, division, the open rule set and
// the tab live in the URL. No write buttons: clone, edit and activation wait for G1.

import { X } from "lucide-react"
import { Suspense } from "react"

import { PageHeader } from "@/components/common/page-header"
import { PAYROLL_DIVISIONS, RuleSetComponentsTable, RuleSetConstantsTable, RuleSetsTable, formatYymm, ruleSetStatusVariant } from "@/components/payroll"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePayrollCompanies, usePayrollRuleSet, usePayrollRuleSets } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { Company } from "@/types/generated/payroll/v1/master"

const ALL = "all"
const PERM_HINT = "payroll.report.data.view"
const TABS = ["constants", "components"] as const
type RuleSetTab = (typeof TABS)[number]

/** One flat object so every filter, the open rule set and the tab live in the URL. Empty string = none. */
interface RuleSetFilterValues {
  /** Company id as text. */
  company: string
  division: string
  /** Open rule set id as text. */
  rs: string
  tab: string
}

const DEFAULT_FILTERS: RuleSetFilterValues = { company: "", division: "", rs: "", tab: "constants" }

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.statusCode === 403
}

function accessMessage(noun: string): string {
  return `You do not have access to ${noun} (${PERM_HINT}).`
}

interface PanelProps {
  filters: RuleSetFilterValues
  onChange: (patch: Partial<RuleSetFilterValues>) => void
}

function RuleSetsCard({ filters, onChange, companies = [] }: PanelProps & { companies: Company[] | undefined }) {
  const companyId = Number(filters.company)
  const query = usePayrollRuleSets(companyId > 0 ? companyId : 0)
  const needCompany = !(companyId > 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rule sets</CardTitle>
        <CardDescription>
          {needCompany ? "Select a company to list its rule sets." : query.isLoading ? "Loading..." : `${query.data?.length ?? 0} rule set(s)`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Select value={filters.company || ALL} onValueChange={(v) => onChange({ company: v === ALL ? "" : v, rs: "", division: "" })}>
          <SelectTrigger className="w-[220px]" aria-label="Company">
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
        {needCompany ? null : query.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(query.error) ? accessMessage("rule sets") : query.error instanceof Error ? query.error.message : "Failed to load rule sets"}
          </p>
        ) : (
          <RuleSetsTable data={query.data ?? []} isLoading={query.isLoading} selectedId={Number(filters.rs) || undefined} onSelect={(id) => onChange({ rs: String(id) })} />
        )}
        <p className="text-xs text-muted-foreground">This screen is read-only. Clone, edit and activation of a rule set are not available yet.</p>
      </CardContent>
    </Card>
  )
}

function RuleSetDetailCard({ ruleSetId, filters, onChange }: PanelProps & { ruleSetId: number }) {
  const companyId = Number(filters.company)
  const detail = usePayrollRuleSet({ id: ruleSetId, companyId, division: filters.division || undefined })
  const rs = detail.data?.data
  const tab: RuleSetTab = filters.tab === "components" ? "components" : "constants"
  const filtered = filters.division !== ""

  if (detail.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{`Rule set #${ruleSetId}`}</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(detail.error) ? accessMessage("this rule set") : detail.error instanceof Error ? detail.error.message : "Failed to load the rule set"}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {rs ? `Rule set #${rs.id} - ${rs.name}` : `Rule set #${ruleSetId}`}
          {rs && <Badge variant={ruleSetStatusVariant(rs.status)}>{rs.status || "-"}</Badge>}
        </CardTitle>
        <CardDescription>
          {rs ? [rs.effectiveFrom > 0 ? `from ${formatYymm(rs.effectiveFrom)}` : "", rs.legacyCompat ? "legacy compat" : ""].filter(Boolean).join(" - ") || "-" : "Loading..."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={filters.division || ALL} onValueChange={(v) => onChange({ division: v === ALL ? "" : v })}>
            <SelectTrigger className="w-[170px]" aria-label="Division">
              <SelectValue placeholder="Division" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Divisions</SelectItem>
              {PAYROLL_DIVISIONS.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" onClick={() => onChange({ rs: "" })}>
            <X className="mr-1 h-4 w-4" />
            Close detail
          </Button>
        </div>
        {filtered && (
          <p className="text-xs text-muted-foreground">
            Showing the {filters.division} rows and the all-division rows. Used = applied by the engine; Overridden = replaced by a {filters.division} row.
          </p>
        )}
        <Tabs value={tab} onValueChange={(v) => onChange({ tab: v })}>
          <TabsList>
            <TabsTrigger value="constants" className="cursor-pointer">
              {`Constants${detail.data ? ` (${detail.data.constants.length})` : ""}`}
            </TabsTrigger>
            <TabsTrigger value="components" className="cursor-pointer">
              {`Components${detail.data ? ` (${detail.data.components.length})` : ""}`}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {tab === "constants" ? (
          <RuleSetConstantsTable data={detail.data?.constants ?? []} isLoading={detail.isLoading} filtered={filtered} />
        ) : (
          <RuleSetComponentsTable data={detail.data?.components ?? []} isLoading={detail.isLoading} filtered={filtered} />
        )}
      </CardContent>
    </Card>
  )
}

function RuleSetsPageContent() {
  const [filters, setFilters] = useUrlState<RuleSetFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<RuleSetFilterValues>) => setFilters({ ...filters, ...patch })
  const ruleSetId = Number(filters.rs)

  return (
    <div className="space-y-4">
      <PageHeader title="Rule Sets" subtitle="Payroll rule sets, their constants and components (read-only)" />
      <RuleSetsCard filters={filters} onChange={onChange} companies={companies.data} />
      {Number.isInteger(ruleSetId) && ruleSetId > 0 && Number(filters.company) > 0 && (
        <RuleSetDetailCard ruleSetId={ruleSetId} filters={filters} onChange={onChange} />
      )}
    </div>
  )
}

export default function RuleSetsPageClient() {
  return (
    <Suspense>
      <RuleSetsPageContent />
    </Suspense>
  )
}
