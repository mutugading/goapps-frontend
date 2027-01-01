"use client"

// Payroll GL (T129, D-97 (6)): Setup / Group map / FX rates / Export history. Tab and filters live in the URL; cursor
// pagination ("Load more" appends the next page). Numbers are shown as the backend sends them. Add/Edit/Close of setup
// rows and Add/Edit/Delete of group map rows (T136, D-98 (7)) appear only with payroll.gl.setup.update (setup rows only
// submit a change that another user approves in the pending-changes panel, T256 / D-133 (3)); the tables
// reload through the hooks' query invalidation. The Export layout tab (T210, D-116 (5)) edits order and header text of
// the 13 upload columns, also only with payroll.gl.setup.update.

import { Plus } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  DEFAULT_GL_FILTERS,
  GL_TABS,
  GLExportsTable,
  GLFilters,
  GLFxRateFormDialog,
  GLFxRatesTable,
  GLLayoutEditor,
  GLGroupMapFormDialog,
  GLGroupMapsTable,
  GLSetupChangesPanel,
  GLSetupFormDialog,
  GLSetupsTable,
  PERM_GL_SETUP_UPDATE,
  glTabFilterKey,
  parseYymm,
  type GLFilterValues,
  type GLFxRateDialogMode,
  type GLGroupMapDialogMode,
  type GLSetupDialogMode,
  type GLTab,
} from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  usePayrollCompanies,
  usePayrollFxRates,
  usePayrollGLExports,
  usePayrollGLGroupMaps,
  usePayrollGLSetups,
} from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import { usePermission } from "@/lib/hooks/use-permission"
import type { FxRate, GLExport, GLGroupMap, GLSetup } from "@/types/generated/payroll/v1/gl"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50

const TAB_LABEL: Record<GLTab, string> = {
  setup: "Setup",
  "group-map": "Group map",
  fx: "FX rates",
  exports: "Export history",
  layout: "Export layout",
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

interface TabCardProps {
  title: string
  noun: string
  /** Shown instead of the table, e.g. "select a company first". */
  hint?: string
  query: { isLoading: boolean; isFetching: boolean; isError: boolean; error: unknown }
  rows: number
  loadedCount: number
  nextCursor: string
  onLoadMore: () => void
  filters: ReactNode
  /** Shown top right of the card header, e.g. the Add button. */
  headerAction?: ReactNode
  table: (isLoading: boolean) => ReactNode
}

function TabCard({ title, noun, hint, query, rows, loadedCount, nextCursor, onLoadMore, filters, headerAction, table }: TabCardProps) {
  const { isLoading, isFetching, isError, error } = query
  const forbidden = error instanceof ApiError && error.statusCode === 403
  const accessMsg = `You do not have access to ${noun} (payroll.report.data.view).`
  const initialError = isError && loadedCount === 0

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {hint
            ? hint
            : isLoading && loadedCount === 0
              ? "Loading..."
              : `${rows} row(s) loaded${nextCursor ? " - more available" : ""}`}
        </CardDescription>
        {headerAction && <CardAction>{headerAction}</CardAction>}
      </CardHeader>
      <CardContent className="space-y-4">
        {filters}
        {hint ? null : initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {forbidden ? accessMsg : error instanceof Error ? error.message : `Failed to load ${noun}`}
          </p>
        ) : (
          <>
            {table(isLoading && loadedCount === 0)}
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {forbidden ? accessMsg : "Failed to load the next page"}
              </p>
            )}
            {nextCursor !== "" && (
              <div className="flex justify-center">
                <Button variant="outline" onClick={onLoadMore} disabled={isFetching}>
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

interface TabProps {
  filters: GLFilterValues
  onFiltersChange: (f: GLFilterValues) => void
  companies: Company[] | undefined
}

const NEED_COMPANY = "Select a company to list its rows."

function companyName(companies: Company[] | undefined, id: number): string {
  const c = companies?.find((x) => x.companyId === id)
  return c ? c.name || c.code : `#${id}`
}

function SetupTab({ filters, onFiltersChange, companies }: TabProps) {
  const { hasPermission } = usePermission()
  const canWrite = hasPermission(PERM_GL_SETUP_UPDATE)
  const [dialog, setDialog] = useState<GLSetupDialogMode | null>(null)
  const pager = useCursorPager<GLSetup>(glTabFilterKey(filters))
  const companyId = Number(filters.company)
  const query = usePayrollGLSetups({
    companyId: companyId > 0 ? companyId : 0,
    division: filters.division || undefined,
    journalType: filters.journalType || undefined,
    glGroup: filters.glGroup.trim() || undefined,
    lineKind: filters.lineKind || undefined,
    yymm: parseYymm(filters.yymm),
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  return (
    <TabCard
      title="GL setup"
      noun="GL setup"
      hint={companyId > 0 ? undefined : NEED_COMPANY}
      query={query}
      rows={v.rows.length}
      loadedCount={v.loadedCount}
      nextCursor={v.nextCursor}
      onLoadMore={v.loadMore}
      filters={
        <>
          <GLFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies} />
          <GLSetupFormDialog mode={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </>
      }
      headerAction={
        canWrite && companyId > 0 ? (
          <Button size="sm" onClick={() => setDialog({ kind: "create", companyId, companyName: companyName(companies, companyId) })}>
            <Plus className="mr-1 h-4 w-4" />
            Add setup
          </Button>
        ) : undefined
      }
      table={(loading) => (
        <>
          <GLSetupChangesPanel key={`${companyId}-${filters.division}`} companyId={companyId} division={filters.division} canDecide={canWrite} />
          <GLSetupsTable
            data={v.rows}
            isLoading={loading}
            onEdit={canWrite ? (row) => setDialog({ kind: "edit", row }) : undefined}
            onClose={canWrite ? (row) => setDialog({ kind: "close", row }) : undefined}
          />
        </>
      )}
    />
  )
}

function GroupMapTab({ filters, onFiltersChange, companies }: TabProps) {
  const { hasPermission } = usePermission()
  const canWrite = hasPermission(PERM_GL_SETUP_UPDATE)
  const [dialog, setDialog] = useState<GLGroupMapDialogMode | null>(null)
  const pager = useCursorPager<GLGroupMap>(glTabFilterKey(filters))
  const companyId = Number(filters.company)
  const query = usePayrollGLGroupMaps({
    companyId: companyId > 0 ? companyId : 0,
    division: filters.division || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  return (
    <TabCard
      title="GL group map"
      noun="the GL group map"
      hint={companyId > 0 ? undefined : NEED_COMPANY}
      query={query}
      rows={v.rows.length}
      loadedCount={v.loadedCount}
      nextCursor={v.nextCursor}
      onLoadMore={v.loadMore}
      filters={
        <>
          <GLFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies} />
          <GLGroupMapFormDialog mode={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </>
      }
      headerAction={
        canWrite && companyId > 0 ? (
          <Button size="sm" onClick={() => setDialog({ kind: "create", companyId, companyName: companyName(companies, companyId) })}>
            <Plus className="mr-1 h-4 w-4" />
            Add mapping
          </Button>
        ) : undefined
      }
      table={(loading) => (
        <GLGroupMapsTable
          data={v.rows}
          isLoading={loading}
          onEdit={canWrite ? (row) => setDialog({ kind: "edit", row }) : undefined}
          onDelete={canWrite ? (row) => setDialog({ kind: "delete", row }) : undefined}
        />
      )}
    />
  )
}

const CCY = /^[A-Za-z]{3}$/

function FxTab({ filters, onFiltersChange, companies }: TabProps) {
  const { hasPermission } = usePermission()
  const canWrite = hasPermission(PERM_GL_SETUP_UPDATE)
  const [dialog, setDialog] = useState<GLFxRateDialogMode | null>(null)
  const pager = useCursorPager<FxRate>(glTabFilterKey(filters))
  const from = filters.fromCcy.trim()
  const to = filters.toCcy.trim()
  const query = usePayrollFxRates({
    fromCcy: CCY.test(from) ? from.toUpperCase() : undefined,
    toCcy: CCY.test(to) ? to.toUpperCase() : undefined,
    rateType: filters.rateType || undefined,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  return (
    <TabCard
      title="FX rates"
      noun="FX rates"
      query={query}
      rows={v.rows.length}
      loadedCount={v.loadedCount}
      nextCursor={v.nextCursor}
      onLoadMore={v.loadMore}
      filters={
        <>
          <GLFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies} />
          <GLFxRateFormDialog mode={dialog} onOpenChange={(open) => !open && setDialog(null)} />
        </>
      }
      headerAction={
        canWrite ? (
          <Button size="sm" onClick={() => setDialog({ kind: "create" })}>
            <Plus className="mr-1 h-4 w-4" />
            Add rate
          </Button>
        ) : undefined
      }
      table={(loading) => (
        <GLFxRatesTable data={v.rows} isLoading={loading} onEdit={canWrite ? (row) => setDialog({ kind: "edit", row }) : undefined} />
      )}
    />
  )
}

function ExportsTab({ filters, onFiltersChange, companies }: TabProps) {
  const pager = useCursorPager<GLExport>(glTabFilterKey(filters))
  const companyId = Number(filters.company)
  const query = usePayrollGLExports({
    companyId: companyId > 0 ? companyId : undefined,
    division: filters.division || undefined,
    yymm: parseYymm(filters.yymm),
    status: filters.status || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  return (
    <TabCard
      title="Export history"
      noun="the GL export history"
      query={query}
      rows={v.rows.length}
      loadedCount={v.loadedCount}
      nextCursor={v.nextCursor}
      onLoadMore={v.loadMore}
      filters={<GLFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies} />}
      table={(loading) => <GLExportsTable data={v.rows} isLoading={loading} companies={companies} />}
    />
  )
}

function LayoutTab() {
  const { hasPermission } = usePermission()
  return (
    <Card>
      <CardHeader>
        <CardTitle>Export layout</CardTitle>
        <CardDescription>Order and header text of the 13 columns of the GL upload sheet and CSV</CardDescription>
      </CardHeader>
      <CardContent>
        <GLLayoutEditor canWrite={hasPermission(PERM_GL_SETUP_UPDATE)} />
      </CardContent>
    </Card>
  )
}

function GLPageContent() {
  const [filters, setFilters] = useUrlState<GLFilterValues>({ defaultValues: DEFAULT_GL_FILTERS })
  const companies = usePayrollCompanies()
  const tab: GLTab = GL_TABS.includes(filters.tab) ? filters.tab : "setup"
  const props: TabProps = { filters: { ...filters, tab }, onFiltersChange: setFilters, companies: companies.data }

  return (
    <div className="space-y-4">
      <PageHeader title="Payroll GL" subtitle="GL setup, group map, FX rates and export history" />
      <Tabs value={tab} onValueChange={(v) => setFilters({ ...filters, tab: v as GLTab })}>
        <TabsList>
          {GL_TABS.map((t) => (
            <TabsTrigger key={t} value={t} className="cursor-pointer">
              {TAB_LABEL[t]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {tab === "setup" && <SetupTab {...props} />}
      {tab === "group-map" && <GroupMapTab {...props} />}
      {tab === "fx" && <FxTab {...props} />}
      {tab === "exports" && <ExportsTab {...props} />}
      {tab === "layout" && <LayoutTab />}
    </div>
  )
}

export default function GLPageClient() {
  return (
    <Suspense>
      <GLPageContent />
    </Suspense>
  )
}
