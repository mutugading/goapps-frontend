"use client"

// Company holiday calendar (T208, D-116 (1)(2)): holidays of one company-year, and the work days each division would use for a period
// with their source (ATTD_DAYS / CALENDAR / NULL). Company, year and period live in the URL. Add/Edit/Delete appear only with
// payroll.master.company.update (reading needs payroll.master.company.view); the tables reload through the hooks' query
// invalidation. Backend messages (CONFLICT, PERIOD_CLOSED, 403 on a division outside the user's scope) are shown as sent.

import { Plus } from "lucide-react"
import { Suspense, useState } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  HolidayFormDialog,
  HolidaysTable,
  PERM_CALENDAR_UPDATE,
  WorkdaysCard,
  formatYymm,
  parseYymm,
  type HolidayDialogMode,
} from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { usePayrollCompanies, usePayrollDivisions, usePayrollHolidays, usePayrollWorkdays } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import { usePermission } from "@/lib/hooks/use-permission"

const ALL = "all"
const PERM_VIEW_HINT = "payroll.master.company.view"

/** One flat object so everything lives in the URL. Empty string = none. */
interface CalendarFilterValues {
  /** Company id as text. */
  company: string
  /** Calendar year as text. */
  year: string
  /** Period as YYYYMM or YYYY-MM. */
  period: string
}

const NOW = new Date()
const DEFAULT_FILTERS: CalendarFilterValues = {
  company: "",
  year: String(NOW.getFullYear()),
  period: `${NOW.getFullYear()}${String(NOW.getMonth() + 1).padStart(2, "0")}`,
}

function parseYear(input: string): number | undefined {
  return /^\d{4}$/.test(input.trim()) && Number(input) >= 1900 ? Number(input) : undefined
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.statusCode === 403) return `You do not have access to the calendar (${PERM_VIEW_HINT}) or to this division.`
  return error instanceof Error ? error.message : fallback
}

function DivisionWorkdays({ companyId, yymm, division }: { companyId: number; yymm: number; division: string }) {
  const query = usePayrollWorkdays({ companyId, yymm, division })
  return <WorkdaysCard division={division} data={query.data} isLoading={query.isLoading} error={query.isError ? errorText(query.error, "Failed to load work days") : undefined} />
}

function CalendarPageContent() {
  const [filters, setFilters] = useUrlState<CalendarFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const { hasPermission } = usePermission()
  const canWrite = hasPermission(PERM_CALENDAR_UPDATE)
  const [dialog, setDialog] = useState<HolidayDialogMode | null>(null)
  const companies = usePayrollCompanies()
  const companyId = Number(filters.company) > 0 ? Number(filters.company) : 0
  const year = parseYear(filters.year)
  const yymm = parseYymm(filters.period)
  const holidays = usePayrollHolidays({ companyId, year: year ?? 0 })
  const divisions = usePayrollDivisions(companyId)
  const company = companies.data?.find((c) => c.companyId === companyId)
  const companyName = company ? company.name || company.code : `#${companyId}`

  const holidayHint = companyId === 0 ? "Select a company to list its holidays." : year === undefined ? "Enter a valid year (YYYY)." : undefined
  const workdaysHint =
    companyId === 0 ? "Select a company first." : yymm === undefined ? "Enter a valid period (YYYYMM)." : undefined

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll Calendar" subtitle="Company holidays and the work days a run uses" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="cal-company">Company</Label>
          <Select value={filters.company || ALL} onValueChange={(c) => setFilters({ ...filters, company: c === ALL ? "" : c })}>
            <SelectTrigger id="cal-company" className="w-[200px]" aria-label="Company">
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
        </div>
        <div className="space-y-1">
          <Label htmlFor="cal-year">Year</Label>
          <Input id="cal-year" className="w-[100px]" inputMode="numeric" maxLength={4} value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cal-period">Period (YYYYMM)</Label>
          <Input id="cal-period" className="w-[130px]" inputMode="numeric" maxLength={7} value={filters.period} onChange={(e) => setFilters({ ...filters, period: e.target.value })} />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Holidays</CardTitle>
          <CardDescription>
            {holidayHint ?? (holidays.isLoading ? "Loading..." : `${holidays.data?.length ?? 0} holiday(s) in ${filters.year} for ${companyName}`)}
          </CardDescription>
          {canWrite && companyId > 0 && year !== undefined && (
            <CardAction>
              <Button size="sm" onClick={() => setDialog({ kind: "create", companyId, companyName, year })}>
                <Plus className="mr-1 h-4 w-4" />
                Add holiday
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <HolidayFormDialog mode={dialog} onOpenChange={(open) => !open && setDialog(null)} />
          {holidayHint ? null : holidays.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {errorText(holidays.error, "Failed to load holidays")}
            </p>
          ) : (
            <HolidaysTable
              data={holidays.data ?? []}
              isLoading={holidays.isLoading}
              onEdit={canWrite ? (row) => setDialog({ kind: "edit", row }) : undefined}
              onDelete={canWrite ? (row) => setDialog({ kind: "delete", row }) : undefined}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Work days of the period</CardTitle>
          <CardDescription>
            {workdaysHint ?? `Period ${formatYymm(yymm ?? 0)} per division, with the source a run would use`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workdaysHint ? null : divisions.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {errorText(divisions.error, "Failed to load divisions")}
            </p>
          ) : divisions.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (divisions.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">This company has no divisions.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(divisions.data ?? []).map((d) => (
                <DivisionWorkdays key={d.code} companyId={companyId} yymm={yymm ?? 0} division={d.code} />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function CalendarPageClient() {
  return (
    <Suspense>
      <CalendarPageContent />
    </Suspense>
  )
}
