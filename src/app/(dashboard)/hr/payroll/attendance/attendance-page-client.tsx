"use client"

// Payroll attendance (T153, D-103 (4)(5)(6)): read-only snapshot list + the rows of one snapshot (tab Snapshots) and the
// staging / master / latest SYNC snapshot compare (tab Compare). Filters, the open snapshot and the tab live in the URL.
// The compare runs ONLY when "Compare" is clicked (it reads three sources). No write buttons: pulling attendance and
// creating snapshots are CLI `sync` commands until G1.

import { X } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  ATT_COMPARE_CATEGORIES,
  ATT_ROW_KINDS,
  AttCompareSummary,
  AttCompareTable,
  AttSnapshotRowsTable,
  AttSnapshotsTable,
  PAYROLL_DIVISIONS,
  compareGroupOf,
  formatRowCounts,
  formatYymm,
  parseYymm,
} from "@/components/payroll"
import { formatDistributionTime } from "@/components/payroll/distribution-batches-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { usePayrollAttSnapshot, usePayrollAttSnapshotRows, usePayrollAttSnapshots, usePayrollAttendanceCompare, usePayrollCompanies } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import { AttCompareCategory, type AttSnapshot, type AttSnapshotRow } from "@/types/generated/payroll/v1/attendance"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.report.data.view"
const SYNC_CMD = "sync att -company <id> -yymm <yyyymm> -division <SOLO|JAKARTA>"
const SNAPSHOT_CMD = "sync snapshot -company <id> -yymm <yyyymm> -division <SOLO|JAKARTA>"

/** One flat object so every filter, the open snapshot and the tab live in the URL. Empty string = none. */
interface AttendanceFilterValues {
  /** Company id as text. */
  company: string
  division: string
  /** Free text, "202701" or "2027-01". */
  yymm: string
  tab: string
  /** Open snapshot id as text. */
  snap: string
  kind: string
  nik: string
  /** Compare category as the enum number, as text. */
  cat: string
}

const DEFAULT_FILTERS: AttendanceFilterValues = { company: "", division: "", yymm: "", tab: "snapshots", snap: "", kind: "", nik: "", cat: "" }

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

function accessMessage(noun: string): string {
  return `You do not have access to ${noun} (${PERM_HINT}).`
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

interface PanelProps {
  filters: AttendanceFilterValues
  onChange: (patch: Partial<AttendanceFilterValues>) => void
}

function CompanySelect({ filters, onChange, companies = [] }: PanelProps & { companies: Company[] | undefined }) {
  return (
    <Select value={filters.company || ALL} onValueChange={(v) => onChange({ company: v === ALL ? "" : v, snap: "", cat: "" })}>
      <SelectTrigger className="w-[190px]" aria-label="Company">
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

function DivisionSelect({ filters, onChange, allLabel }: PanelProps & { allLabel: string }) {
  return (
    <Select value={filters.division || ALL} onValueChange={(v) => onChange({ division: v === ALL ? "" : v, snap: "", cat: "" })}>
      <SelectTrigger className="w-[160px]" aria-label="Division">
        <SelectValue placeholder="Division" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {PAYROLL_DIVISIONS.map((d) => (
          <SelectItem key={d} value={d}>
            {d}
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
      onChange={(e) => onChange({ yymm: e.target.value, snap: "", cat: "" })}
    />
  )
}

function SnapshotsCard({ filters, onChange, companies }: PanelProps & { companies: Company[] | undefined }) {
  const companyId = Number(filters.company)
  const yymm = parseYymm(filters.yymm)
  const badPeriod = filters.yymm !== "" && yymm === undefined
  const pager = useCursorPager<AttSnapshot>(JSON.stringify([filters.company, filters.division, filters.yymm]))
  const query = usePayrollAttSnapshots({
    companyId: companyId > 0 ? companyId : 0,
    division: filters.division || undefined,
    yymm,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const needCompany = !(companyId > 0)
  const initialError = isError && v.loadedCount === 0
  const active = [filters.division, filters.yymm].some((x) => x !== "")

  return (
    <Card>
      <CardHeader>
        <CardTitle>Snapshots</CardTitle>
        <CardDescription>
          {needCompany
            ? "Select a company to list its attendance snapshots."
            : isLoading && v.loadedCount === 0
              ? "Loading..."
              : `${v.rows.length} snapshot(s) loaded${v.nextCursor ? " - more available" : ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <CompanySelect filters={filters} onChange={onChange} companies={companies} />
          <DivisionSelect filters={filters} onChange={onChange} allLabel="All Divisions" />
          <PeriodInput filters={filters} onChange={onChange} />
          {active && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ division: "", yymm: "", snap: "" })}>
              <X className="mr-1 h-4 w-4" />
              Reset
            </Button>
          )}
        </div>
        {badPeriod && <p className="text-xs text-destructive">Period must be yyyymm (for example 202701); the period filter is ignored until it is valid.</p>}
        {needCompany ? null : initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(error) ? accessMessage("attendance snapshots") : error instanceof Error ? error.message : "Failed to load snapshots"}
          </p>
        ) : (
          <>
            <AttSnapshotsTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} selectedId={Number(filters.snap) || undefined} onSelect={(id) => onChange({ snap: String(id), kind: "", nik: "" })} />
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(error) ? accessMessage("attendance snapshots") : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
          </>
        )}
        <p className="text-xs text-muted-foreground">
          This screen is read-only. Pull attendance from HRIS with the CLI <code>{SYNC_CMD}</code> and freeze a snapshot with <code>{SNAPSHOT_CMD}</code>. A snapshot is never changed after it is created.
        </p>
      </CardContent>
    </Card>
  )
}

function SnapshotDetailCard({ snapId, filters, onChange }: PanelProps & { snapId: number }) {
  const header = usePayrollAttSnapshot(snapId)
  const pager = useCursorPager<AttSnapshotRow>(JSON.stringify([snapId, filters.kind, filters.nik]))
  const query = usePayrollAttSnapshotRows({
    id: snapId,
    kind: filters.kind || undefined,
    nik: filters.nik.trim() || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const initialError = isError && v.loadedCount === 0
  const s = header.data

  if (header.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{`Snapshot #${snapId}`}</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(header.error) ? accessMessage("this snapshot") : header.error instanceof Error ? header.error.message : "Failed to load the snapshot"}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {s ? `Snapshot #${s.id} - ${s.division || "-"} ${s.yymm > 0 ? formatYymm(s.yymm) : ""}` : `Snapshot #${snapId}`}
          {s && <Badge variant={s.source === "SYNC" ? "default" : "secondary"}>{s.source || "-"}</Badge>}
          {s?.locked && <Badge variant="outline">Locked</Badge>}
        </CardTitle>
        <CardDescription>
          {s ? `${formatRowCounts(s.rowCounts)} - ${s.createdBy || "-"} - ${formatDistributionTime(s.createdAt)}` : "Loading..."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {s && (
          <p className="text-xs text-muted-foreground">
            {`Checksum ${s.checksum || "-"}. Used by run(s): ${s.runIds.length > 0 ? s.runIds.map((x) => `#${x}`).join(", ") : "none"}.`}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Select value={filters.kind || ALL} onValueChange={(x) => onChange({ kind: x === ALL ? "" : x })}>
            <SelectTrigger className="w-[150px]" aria-label="Row kind">
              <SelectValue placeholder="Kind" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All Kinds</SelectItem>
              {ATT_ROW_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input aria-label="NIK" placeholder="NIK" className="w-[170px]" value={filters.nik} onChange={(e) => onChange({ nik: e.target.value })} />
          <Button variant="ghost" size="sm" onClick={() => onChange({ snap: "", kind: "", nik: "" })}>
            <X className="mr-1 h-4 w-4" />
            Close detail
          </Button>
        </div>
        {initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(error) ? accessMessage("snapshot rows") : error instanceof Error ? error.message : "Failed to load the rows"}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">{isLoading && v.loadedCount === 0 ? "Loading..." : `${v.rows.length} row(s) loaded${v.nextCursor ? " - more available" : ""}`}</p>
            <AttSnapshotRowsTable data={v.rows} isLoading={isLoading && v.loadedCount === 0} />
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(error) ? accessMessage("snapshot rows") : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

function CompareCard({ filters, onChange, companies }: PanelProps & { companies: Company[] | undefined }) {
  const compare = usePayrollAttendanceCompare()
  const companyId = Number(filters.company)
  const yymm = parseYymm(filters.yymm)
  const validPeriod = yymm !== undefined && yymm >= 190001
  const ready = companyId > 0 && validPeriod && filters.division !== ""
  const vars = compare.variables
  // A result belongs to the inputs it was fetched with; once they change it is hidden until the user compares again.
  const fresh = !!vars && vars.companyId === companyId && vars.yymm === yymm && vars.division === filters.division
  const result = compare.data && fresh ? compare.data : undefined
  const selected: AttCompareCategory = Number(filters.cat) || ATT_COMPARE_CATEGORIES[0].category
  const group = result ? compareGroupOf(result.groups, selected) : undefined

  return (
    <Card>
      <CardHeader>
        <CardTitle>Compare</CardTitle>
        <CardDescription>HRIS staging against the active payroll master and the latest SYNC snapshot, for one company, period and division.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <CompanySelect filters={filters} onChange={onChange} companies={companies} />
          <DivisionSelect filters={filters} onChange={onChange} allLabel="Select division" />
          <PeriodInput filters={filters} onChange={onChange} />
          <Button
            disabled={!ready || compare.isPending}
            onClick={() => compare.mutate({ companyId, yymm: yymm as number, division: filters.division })}
          >
            {compare.isPending ? "Comparing..." : "Compare"}
          </Button>
        </div>
        {!ready && <p className="text-xs text-muted-foreground">Choose a company, a division and a period (yyyymm) to compare. Nothing is loaded until you click Compare.</p>}
        {compare.isError && (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(compare.error) ? accessMessage("the attendance compare") : compare.error instanceof Error ? compare.error.message : "Failed to compare"}
          </p>
        )}
        {result && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {result.snapshotId > 0
                ? `Compared with the latest SYNC snapshot #${result.snapshotId}.`
                : "There is no SYNC snapshot for this period yet, so the Changed category is empty."}
            </p>
            <AttCompareSummary groups={result.groups} selected={selected} onSelect={(c) => onChange({ cat: String(c) })} />
            <AttCompareTable group={group} category={selected} />
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Categories overlap, so one NIK can appear in several of them. A NIK in both New in HRIS and Changed has every column changed from empty to a value.</li>
              <li>Derived diff is computed from the current data and can come from a different SYNC snapshot than the one shown above.</li>
              <li>Only the counts are audited; nothing is written by this screen.</li>
            </ul>
          </div>
        )}
        {!result && fresh === false && compare.data && <p className="text-xs text-muted-foreground">The inputs changed since the last comparison. Click Compare again.</p>}
      </CardContent>
    </Card>
  )
}

function AttendancePageContent() {
  const [filters, setFilters] = useUrlState<AttendanceFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<AttendanceFilterValues>) => setFilters({ ...filters, ...patch })
  const tab = filters.tab === "compare" ? "compare" : "snapshots"
  const snapId = Number(filters.snap)

  return (
    <div className="space-y-4">
      <PageHeader title="Attendance" subtitle="Attendance snapshots and the HRIS compare (read-only)" />
      <Tabs value={tab} onValueChange={(v) => onChange({ tab: v })}>
        <TabsList>
          <TabsTrigger value="snapshots" className="cursor-pointer">
            Snapshots
          </TabsTrigger>
          <TabsTrigger value="compare" className="cursor-pointer">
            Compare
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "snapshots" ? (
        <>
          <SnapshotsCard filters={filters} onChange={onChange} companies={companies.data} />
          {Number.isInteger(snapId) && snapId > 0 && <SnapshotDetailCard snapId={snapId} filters={filters} onChange={onChange} />}
        </>
      ) : (
        <CompareCard filters={filters} onChange={onChange} companies={companies.data} />
      )}
    </div>
  )
}

export default function AttendancePageClient() {
  return (
    <Suspense>
      <AttendancePageContent />
    </Suspense>
  )
}
