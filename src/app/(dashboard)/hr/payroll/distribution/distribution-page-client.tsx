"use client"

// Payroll slip distribution (T142, D-99 (5)(6)): read-only batch list (+ "Unduh laporan" xlsx, T146), batch detail (progress + item counts per
// status) and its items, plus the "Pre-check" dialog (T143) that also creates a batch (T226). Filters, the open batch and the item status live in the URL; cursor pagination ("Load more"
// appends the next page). Create / cancel / retry-failed / resend (T226, D-123) only QUEUE and need payroll.slip.mail.send (buttons
// hidden without it); sending is done by the scheduled `mailer` CronJob, not here. Emails come already masked from the backend.

import { Download, X } from "lucide-react"
import { Suspense, useState, type ReactNode } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  DISTRIBUTION_BATCH_STATUSES,
  DISTRIBUTION_DOC_TYPES,
  DISTRIBUTION_ITEM_STATUSES,
  DistributionBatchesTable,
  DistributionItemsTable,
  DistributionPrecheckDialog,
  DistributionReasonDialog,
  PAYROLL_DIVISIONS,
  PERM_SLIP_MAIL_SEND,
  distributionBatchStatusVariant,
  formatDistributionTime,
  formatYymm,
  parseYymm,
} from "@/components/payroll"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  useCancelDistribution,
  useDownloadDistributionReport,
  useResendDistributionItem,
  useRetryFailedDistribution,
  usePayrollCompanies,
  usePayrollDistributionBatch,
  usePayrollDistributionBatches,
  usePayrollDistributionItems,
} from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import { usePermission } from "@/lib/hooks/use-permission"
import type { DistributionBatch, DistributionItem } from "@/types/generated/payroll/v1/distribution"
import type { Company } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50
const ALL = "all"
const PERM_HINT = "payroll.report.data.view + payroll.slip.mail.send"

/** One flat object so every filter, the open batch and the item status live in the URL. Empty string = none. */
interface DistributionFilterValues {
  /** Company id as text. */
  company: string
  division: string
  docType: string
  /** Free text, "202701" or "2027-01". */
  yymm: string
  status: string
  /** Open batch id as text. */
  batch: string
  itemStatus: string
}

const DEFAULT_FILTERS: DistributionFilterValues = {
  company: "",
  division: "",
  docType: "",
  yymm: "",
  status: "",
  batch: "",
  itemStatus: "",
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

function accessMessage(noun: string): string {
  return `You do not have access to ${noun} (${PERM_HINT}).`
}

function FilterSelect({
  label,
  all,
  value,
  options,
  width = "w-[160px]",
  onChange,
}: {
  label: string
  all: string
  value: string
  options: readonly string[]
  width?: string
  onChange: (v: string) => void
}) {
  return (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger className={width} aria-label={label}>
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

interface FiltersProps {
  filters: DistributionFilterValues
  onChange: (patch: Partial<DistributionFilterValues>) => void
  companies: Company[] | undefined
}

function BatchFilters({ filters, onChange, companies = [] }: FiltersProps) {
  const active = [filters.company, filters.division, filters.docType, filters.yymm, filters.status].some((v) => v !== "")
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={filters.company || ALL} onValueChange={(v) => onChange({ company: v === ALL ? "" : v, batch: "", itemStatus: "" })}>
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
      <FilterSelect label="Division" all="All Divisions" value={filters.division} options={PAYROLL_DIVISIONS} width="w-[150px]" onChange={(v) => onChange({ division: v })} />
      <FilterSelect label="Document type" all="All Types" value={filters.docType} options={DISTRIBUTION_DOC_TYPES} onChange={(v) => onChange({ docType: v })} />
      <Input
        aria-label="Period (yyyymm)"
        placeholder="Period yyyymm"
        inputMode="numeric"
        maxLength={7}
        className="w-[150px]"
        value={filters.yymm}
        onChange={(e) => onChange({ yymm: e.target.value })}
      />
      <FilterSelect label="Batch status" all="All Statuses" value={filters.status} options={DISTRIBUTION_BATCH_STATUSES} width="w-[150px]" onChange={(v) => onChange({ status: v })} />
      {active && (
        <Button variant="ghost" size="sm" onClick={() => onChange({ company: "", division: "", docType: "", yymm: "", status: "" })}>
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

function BatchesCard({ filters, onChange, companies }: FiltersProps) {
  const companyId = Number(filters.company)
  const pager = useCursorPager<DistributionBatch>(JSON.stringify([filters.company, filters.division, filters.docType, filters.yymm, filters.status]))
  const query = usePayrollDistributionBatches({
    companyId: companyId > 0 ? companyId : 0,
    division: filters.division || undefined,
    docType: filters.docType || undefined,
    yymm: parseYymm(filters.yymm),
    status: filters.status || undefined,
    limit: PAGE_SIZE,
    cursor: pager.cursor || undefined,
  })
  const v = pager.view(query.data)
  const { isLoading, isFetching, isError, error } = query
  const needCompany = !(companyId > 0)
  const initialError = isError && v.loadedCount === 0

  return (
    <Card>
      <CardHeader>
        <CardTitle>Batches</CardTitle>
        <CardDescription>
          {needCompany
            ? "Select a company to list its batches."
            : isLoading && v.loadedCount === 0
              ? "Loading..."
              : `${v.rows.length} batch(es) loaded${v.nextCursor ? " - more available" : ""}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <BatchFilters filters={filters} onChange={onChange} companies={companies} />
        {needCompany ? null : initialError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(error) ? accessMessage("slip distribution") : error instanceof Error ? error.message : "Failed to load batches"}
          </p>
        ) : (
          <>
            <DistributionBatchesTable
              data={v.rows}
              isLoading={isLoading && v.loadedCount === 0}
              selectedId={Number(filters.batch) || undefined}
              onSelect={(id) => onChange({ batch: String(id), itemStatus: "" })}
            />
            {isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(error) ? accessMessage("slip distribution") : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={isFetching} onClick={v.loadMore} />
          </>
        )}
        <p className="text-xs text-muted-foreground">
          Membuat, membatalkan dan mengirim ulang hanya memasukkan slip ke antrean; email dikirim otomatis oleh layanan mailer bila diaktifkan IT.
        </p>
      </CardContent>
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  )
}

function BatchDetailCard({ batchId, itemStatus, onChange }: { batchId: number; itemStatus: string; onChange: (patch: Partial<DistributionFilterValues>) => void }) {
  const detail = usePayrollDistributionBatch(batchId)
  const report = useDownloadDistributionReport()
  const pager = useCursorPager<DistributionItem>(JSON.stringify([batchId, itemStatus]))
  const items = usePayrollDistributionItems({ id: batchId, status: itemStatus || undefined, limit: PAGE_SIZE, cursor: pager.cursor || undefined })
  const v = pager.view(items.data)
  const b = detail.data?.data
  const counts = detail.data?.statusCounts ?? {}
  const countedStatuses = Object.keys(counts).filter((s) => counts[s] > 0).sort()
  const percent = b && b.total > 0 ? Math.round((b.sent / b.total) * 100) : 0
  const initialItemsError = items.isError && v.loadedCount === 0
  const { hasPermission } = usePermission()
  const canMail = hasPermission(PERM_SLIP_MAIL_SEND)
  const cancel = useCancelDistribution()
  const retry = useRetryFailedDistribution()
  const resend = useResendDistributionItem()
  const [dialog, setDialog] = useState<"cancel" | "retry" | null>(null)
  const [resendItem, setResendItem] = useState<DistributionItem | null>(null)
  // Only SLIP_GAJI batches can be changed from the API; CANCELLED / SUPERSEDED are final.
  const writable = !!b && b.docType === "SLIP_GAJI" && b.status !== "CANCELLED" && b.status !== "SUPERSEDED"
  const hasFailed = (counts.FAILED ?? 0) + (counts.FAILED_FINAL ?? 0) > 0

  if (detail.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{`Batch #${batchId}`}</CardTitle>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(detail.error) ? accessMessage("this batch") : detail.error instanceof Error ? detail.error.message : "Failed to load the batch"}
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {`Batch #${batchId}`}
          {b && <Badge variant={distributionBatchStatusVariant(b.status)}>{b.status || "-"}</Badge>}
        </CardTitle>
        <CardDescription>
          {b
            ? [
                b.docType,
                b.yymm > 0 ? formatYymm(b.yymm) : "",
                b.division,
                b.isRevision ? `revision of #${b.supersedesBatchId}` : "",
                `created ${formatDistributionTime(b.createdAt)} by ${b.createdBy || "-"}`,
                b.finishedAt ? `finished ${formatDistributionTime(b.finishedAt)}` : "",
              ]
                .filter(Boolean)
                .join(" - ")
            : "Loading..."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {b && (
          <>
            <div className="space-y-2">
              <div className="h-2 w-full overflow-hidden rounded bg-muted" role="progressbar" aria-label="Sent progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Total" value={b.total} />
                <Stat label="Sent" value={b.sent} />
                <Stat label="Failed" value={b.failed} />
                <Stat label="Blocked" value={b.blocked} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2" aria-label="Items per status">
              {countedStatuses.map((s) => (
                <Button
                  key={s}
                  size="sm"
                  variant={itemStatus === s ? "secondary" : "outline"}
                  aria-pressed={itemStatus === s}
                  onClick={() => onChange({ itemStatus: itemStatus === s ? "" : s })}
                >
                  {`${s}: ${counts[s]}`}
                </Button>
              ))}
            </div>
          </>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect label="Item status" all="All Item Statuses" value={itemStatus} options={DISTRIBUTION_ITEM_STATUSES} width="w-[200px]" onChange={(s) => onChange({ itemStatus: s })} />
          <Button variant="outline" size="sm" disabled={report.isDownloading} onClick={() => void report.download(batchId)}>
            <Download className="mr-1 h-4 w-4" />
            Unduh laporan
          </Button>
          {canMail && writable && (
            <>
              <Button variant="outline" size="sm" disabled={!hasFailed} onClick={() => setDialog("retry")}>
                Kirim ulang yang gagal
              </Button>
              <Button variant="destructive" size="sm" onClick={() => setDialog("cancel")}>
                Batalkan
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => onChange({ batch: "", itemStatus: "" })}>
            <X className="mr-1 h-4 w-4" />
            Close detail
          </Button>
        </div>
        {initialItemsError ? (
          <p role="alert" className="text-sm text-destructive">
            {isForbidden(items.error) ? accessMessage("batch items") : items.error instanceof Error ? items.error.message : "Failed to load items"}
          </p>
        ) : (
          <>
            <DistributionItemsTable
              data={v.rows}
              isLoading={items.isLoading && v.loadedCount === 0}
              onResend={canMail && writable ? setResendItem : undefined}
            />
            {items.isError && (
              <p role="alert" className="text-sm text-destructive">
                {isForbidden(items.error) ? accessMessage("batch items") : "Failed to load the next page"}
              </p>
            )}
            <LoadMore show={v.nextCursor !== ""} busy={items.isFetching} onClick={v.loadMore} />
          </>
        )}
        <DistributionReasonDialog
          open={dialog === "cancel"}
          onOpenChange={(o) => !o && setDialog(null)}
          title={`Batalkan batch #${batchId}`}
          description="Batch berstatus CANCELLED dan slip yang belum terkirim tidak akan dikirim. Slip yang sudah terkirim tetap tercatat. Alasan diaudit."
          submitText="Batalkan batch"
          isLoading={cancel.isPending}
          onConfirm={async (reason) => {
            await cancel.mutateAsync({ id: batchId, reason })
          }}
        />
        <DistributionReasonDialog
          open={dialog === "retry"}
          onOpenChange={(o) => !o && setDialog(null)}
          title={`Kirim ulang yang gagal: batch #${batchId}`}
          description="Hanya item TERBARU per NIK yang berstatus gagal yang diantrekan lagi. Item FAILED_FINAL yang diantrekan mendapat satu percobaan lagi sebelum kembali FINAL. Pengiriman dilakukan mailer terjadwal (bisa belum aktif), bukan seketika. Alasan diaudit."
          submitText="Antrekan ulang"
          isLoading={retry.isPending}
          onConfirm={async (reason) => {
            await retry.mutateAsync({ id: batchId, reason })
          }}
        />
        <DistributionReasonDialog
          open={resendItem !== null}
          onOpenChange={(o) => !o && setResendItem(null)}
          title={resendItem ? `Kirim ulang slip NIK ${resendItem.nik}` : "Kirim ulang slip"}
          description="Membuat item baru di antrean memakai alamat email karyawan saat ini; item lama tetap tercatat. Pengiriman dilakukan mailer terjadwal, bukan seketika. Alasan diaudit."
          submitText="Kirim ulang"
          isLoading={resend.isPending}
          confirmLabel={resendItem?.status === "EXCLUDED" ? "Izinkan email ganda (alamat dipakai beberapa NIK)" : undefined}
          onConfirm={async (reason, confirmed) => {
            if (!resendItem) return
            await resend.mutateAsync({ id: resendItem.id, reason, allowDuplicateEmail: confirmed })
          }}
        />
      </CardContent>
    </Card>
  )
}

function DistributionPageContent() {
  const [filters, setFilters] = useUrlState<DistributionFilterValues>({ defaultValues: DEFAULT_FILTERS })
  const companies = usePayrollCompanies()
  const onChange = (patch: Partial<DistributionFilterValues>) => setFilters({ ...filters, ...patch })
  const batchId = Number(filters.batch)
  const [precheckOpen, setPrecheckOpen] = useState(false)
  const { hasPermission } = usePermission()

  return (
    <div className="space-y-4">
      <PageHeader title="Slip Distribution" subtitle="Payslip email batches, their progress and items; create, cancel and resend only queue (the mailer sends)">
        <Button variant="outline" onClick={() => setPrecheckOpen(true)}>
          Pre-check
        </Button>
      </PageHeader>
      <BatchesCard filters={filters} onChange={onChange} companies={companies.data} />
      {Number.isInteger(batchId) && batchId > 0 && (
        <BatchDetailCard batchId={batchId} itemStatus={filters.itemStatus} onChange={onChange} />
      )}
      <DistributionPrecheckDialog
        open={precheckOpen}
        onOpenChange={setPrecheckOpen}
        companies={companies.data}
        canCreate={hasPermission(PERM_SLIP_MAIL_SEND)}
        defaults={{ company: filters.company, division: filters.division, yymm: filters.yymm }}
        onOpenBatch={(id) => onChange({ batch: String(id), itemStatus: "" })}
      />
    </div>
  )
}

export default function DistributionPageClient() {
  return (
    <Suspense>
      <DistributionPageContent />
    </Suspense>
  )
}
