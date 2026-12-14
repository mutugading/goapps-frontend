"use client"

// Payroll audit log (T159, D-104 (3)(6)): read-only list of one company's audit entries, newest first. Filters (company, division, entity,
// entity key, action, actor, date range) live in the URL; cursor pagination ("Load more" appends the next page). A row opens its before/after
// JSON (already masked by the backend allowlist) with the changed keys. Reading the log writes nothing. 403 = no access.

import { X } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import { AuditBeforeAfter, AuditLogsTable, PAYROLL_DIVISIONS, formatDistributionTime } from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { usePayrollAuditLogs, usePayrollCompanies } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { AuditLog } from "@/types/generated/payroll/v1/audit"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.audit.log.view"
const JAKARTA = "+07:00"

/** One flat object so every filter lives in the URL. Empty string = none. */
interface AuditFilterValues {
  /** Company id as text. */
  company: string
  division: string
  entity: string
  entityKey: string
  action: string
  actor: string
  /** yyyy-mm-dd (Asia/Jakarta); empty = backend default (last 7 days). */
  from: string
  to: string
}

const DEFAULT_FILTERS: AuditFilterValues = { company: "", division: "", entity: "", entityKey: "", action: "", actor: "", from: "", to: "" }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Start of the picked day in Jakarta time as RFC 3339; undefined when not a full date. */
function dayStart(d: string): string | undefined {
  return DATE_RE.test(d) ? `${d}T00:00:00${JAKARTA}` : undefined
}

/** End of the picked day (inclusive) in Jakarta time as RFC 3339. */
function dayEnd(d: string): string | undefined {
  return DATE_RE.test(d) ? `${d}T23:59:59${JAKARTA}` : undefined
}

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
  return `You do not have access to the audit log (${PERM_HINT}).`
}

interface FiltersProps {
  filters: AuditFilterValues
  onChange: (patch: Partial<AuditFilterValues>) => void
  companies: Company[] | undefined
}

function TextFilter({ label, field, filters, onChange, width = "w-[150px]" }: { label: string; field: keyof AuditFilterValues; filters: AuditFilterValues; onChange: FiltersProps["onChange"]; width?: string }) {
  return <Input aria-label={label} placeholder={label} className={width} value={filters[field]} onChange={(e) => onChange({ [field]: e.target.value })} />
}

function AuditFilters({ filters, onChange, companies = [] }: FiltersProps) {
  const active = [filters.division, filters.entity, filters.entityKey, filters.action, filters.actor, filters.from, filters.to].some((v) => v !== "")
  return (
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
      <Select value={filters.division || ALL} onValueChange={(v) => onChange({ division: v === ALL ? "" : v })}>
        <SelectTrigger className="w-[150px]" aria-label="Division">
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
      <TextFilter label="Entity" field="entity" filters={filters} onChange={onChange} />
      <TextFilter label="Entity key" field="entityKey" filters={filters} onChange={onChange} />
      <TextFilter label="Action" field="action" filters={filters} onChange={onChange} />
      <TextFilter label="Actor" field="actor" filters={filters} onChange={onChange} />
      <Input aria-label="From date" type="date" className="w-[150px]" value={filters.from} onChange={(e) => onChange({ from: e.target.value })} />
      <Input aria-label="To date" type="date" className="w-[150px]" value={filters.to} onChange={(e) => onChange({ to: e.target.value })} />
      {active && (
        <Button variant="ghost" size="sm" onClick={() => onChange({ division: "", entity: "", entityKey: "", action: "", actor: "", from: "", to: "" })}>
          <X className="mr-1 h-4 w-4" />
          Reset
        </Button>
      )}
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

function AuditDetailCard({ log, onClose }: { log: AuditLog; onClose: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{`Audit #${log.id}`}</CardTitle>
        <CardDescription>
          {[log.action, log.entity ? (log.entityKey ? `${log.entity} / ${log.entityKey}` : log.entity) : "", formatDistributionTime(log.at), log.actor ? `by ${log.actor}` : "", log.ip ? `from ${log.ip}` : ""]
            .filter(Boolean)
            .join(" - ")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <AuditBeforeAfter beforeJson={log.beforeJson} afterJson={log.afterJson} />
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="mr-1 h-4 w-4" />
          Close detail
        </Button>
      </CardContent>
    </Card>
  )
}

function AuditPageContent() {
  const [filters, setFilters] = useUrlState<AuditFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<AuditFilterValues>) => setFilters({ ...filters, ...patch })
  const [openId, setOpenId] = useState(0)

  const companyId = Number(filters.company)
  const needCompany = !(companyId > 0)
  const pager = useCursorPager<AuditLog>(JSON.stringify(filters))
  const query = usePayrollAuditLogs({
    companyId: companyId > 0 ? companyId : 0,
    division: filters.division || undefined,
    entity: filters.entity || undefined,
    entityKey: filters.entityKey || undefined,
    action: filters.action || undefined,
    actor: filters.actor || undefined,
    from: dayStart(filters.from),
    to: dayEnd(filters.to),
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const initialError = isError && v.loadedCount === 0
  const open = v.rows.find((r) => r.id === openId)

  return (
    <div className="space-y-4">
      <PageHeader title="Audit Log" subtitle="Payroll audit entries of one company, newest first (read-only)" />
      <Card>
        <CardHeader>
          <CardTitle>Entries</CardTitle>
          <CardDescription>
            {needCompany
              ? "Select a company to list its audit log."
              : isLoading && v.loadedCount === 0
                ? "Loading..."
                : `${v.rows.length} entr(ies) loaded${v.nextCursor ? " - more available" : ""}. Without a date range the last 7 days are shown (at most 93 days).`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AuditFilters filters={filters} onChange={onChange} companies={companies.data} />
          {needCompany ? null : initialError ? (
            <p role="alert" className="text-sm text-destructive">
              {isForbidden(error) ? accessMessage() : error instanceof Error ? error.message : "Failed to load the audit log"}
            </p>
          ) : (
            <>
              <AuditLogsTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} selectedId={open?.id} onSelect={setOpenId} />
              {isError && (
                <p role="alert" className="text-sm text-destructive">
                  {isForbidden(error) ? accessMessage() : "Failed to load the next page"}
                </p>
              )}
              <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
            </>
          )}
          <p className="text-xs text-muted-foreground">This screen is read-only. Opening the log does not write an audit entry.</p>
        </CardContent>
      </Card>
      {open && <AuditDetailCard log={open} onClose={() => setOpenId(0)} />}
    </div>
  )
}

export default function AuditPageClient() {
  return (
    <Suspense>
      <AuditPageContent />
    </Suspense>
  )
}
