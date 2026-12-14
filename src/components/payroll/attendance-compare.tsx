"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import { AttCompareCategory, type AttCompareGroup, type AttCompareItem } from "@/types/generated/payroll/v1/attendance"

/** Display order of the 05 section 9 categories (NIK_CHANGED is deferred by D-103 (5)). */
export const ATT_COMPARE_CATEGORIES: { category: AttCompareCategory; label: string; hint: string }[] = [
  { category: AttCompareCategory.ATT_COMPARE_CATEGORY_NEW_IN_HRIS, label: "New in HRIS", hint: "In staging, not an active payroll employee of this division" },
  { category: AttCompareCategory.ATT_COMPARE_CATEGORY_MISSING_IN_HRIS, label: "Missing in HRIS", hint: "Active payroll employee without a staging rekap row" },
  { category: AttCompareCategory.ATT_COMPARE_CATEGORY_DIVISION_MISMATCH, label: "Division mismatch", hint: "The NIK is found under another division" },
  { category: AttCompareCategory.ATT_COMPARE_CATEGORY_CHANGED, label: "Changed", hint: "Staging differs from the latest SYNC snapshot, per column" },
  { category: AttCompareCategory.ATT_COMPARE_CATEGORY_DERIVED_DIFF, label: "Derived diff", hint: "Payroll-derived shift / otiw_decr differ from the view value" },
]

export const COMPARE_ITEM_LIMIT = 2000

export function compareGroupOf(groups: AttCompareGroup[], category: AttCompareCategory): AttCompareGroup | undefined {
  return groups.find((g) => g.category === category)
}

interface AttCompareSummaryProps {
  groups: AttCompareGroup[]
  selected: AttCompareCategory
  onSelect: (category: AttCompareCategory) => void
}

/** One count card per category; the pressed card decides which item table is shown. */
export function AttCompareSummary({ groups, selected, onSelect }: AttCompareSummaryProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {ATT_COMPARE_CATEGORIES.map(({ category, label, hint }) => {
        const g = compareGroupOf(groups, category)
        return (
          <button
            key={category}
            type="button"
            title={hint}
            aria-label={`Category ${label}`}
            aria-pressed={category === selected}
            onClick={() => onSelect(category)}
            className={`rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted/50 ${category === selected ? "border-primary bg-muted" : ""}`}
          >
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="text-lg font-semibold tabular-nums">{g?.count ?? 0}</div>
          </button>
        )
      })}
    </div>
  )
}

function Diffs({ item }: { item: AttCompareItem }) {
  if (item.diffs.length === 0) return <span className="text-muted-foreground">-</span>
  return (
    <ul className="space-y-0.5 text-xs">
      {item.diffs.map((d) => (
        <li key={d.column}>
          <code>{d.column}</code>: <span className="tabular-nums">{d.oldValue === "" ? "(empty)" : d.oldValue}</span>
          {" -> "}
          <span className="tabular-nums">{d.newValue === "" ? "(empty)" : d.newValue}</span>
        </li>
      ))}
    </ul>
  )
}

interface AttCompareTableProps {
  group: AttCompareGroup | undefined
  category: AttCompareCategory
}

/** Items of one category: NIK, name, other division (DIVISION_MISMATCH) and old -> new columns (CHANGED, DERIVED_DIFF). */
export function AttCompareTable({ group, category }: AttCompareTableProps) {
  const items = group?.items ?? []
  const mismatch = category === AttCompareCategory.ATT_COMPARE_CATEGORY_DIVISION_MISMATCH
  const withDiffs = category === AttCompareCategory.ATT_COMPARE_CATEGORY_CHANGED || category === AttCompareCategory.ATT_COMPARE_CATEGORY_DERIVED_DIFF
  const columns: ColumnDef<AttCompareItem>[] = [
    { id: "nik", header: "NIK", cell: (r) => r.nik },
    { id: "nama", header: "Name", cell: (r) => r.nama || "-" },
    ...(mismatch ? [{ id: "other", header: "Found under", cell: (r: AttCompareItem) => <Badge variant="outline">{r.otherDivision || "-"}</Badge> }] : []),
    ...(withDiffs ? [{ id: "diffs", header: "Old -> new", cell: (r: AttCompareItem) => <Diffs item={r} /> }] : []),
  ]
  return (
    <div className="space-y-2">
      {group?.truncated && (
        <p role="alert" className="text-sm text-amber-600 dark:text-amber-400">
          {`Showing the first ${items.length} of ${group.count} NIK. The list is cut at ${COMPARE_ITEM_LIMIT} per category; the count is complete.`}
        </p>
      )}
      <DataTable
        data={items}
        columns={columns}
        getRowKey={(r, i) => `${r.nik}|${i}`}
        emptyMessage="No differences"
        emptyDescription="Nothing in this category"
      />
    </div>
  )
}
