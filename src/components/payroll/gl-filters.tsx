"use client"

import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Company } from "@/types/generated/payroll/v1/master"

import { PAYROLL_DIVISIONS } from "./payroll-format"

export type GLTab = "setup" | "group-map" | "fx" | "exports" | "layout"
export const GL_TABS: readonly GLTab[] = ["setup", "group-map", "fx", "exports", "layout"]

export const GL_JOURNAL_TYPES = ["GAJI", "THR", "BONUS"] as const
export const GL_LINE_KINDS = ["COMPONENT", "EMPLOYEE_BALANCE", "LOAN_PRINCIPAL", "LOAN_INTEREST", "PAYABLE"] as const
export const GL_RATE_TYPES = ["TAX", "BOOK", "PAY"] as const
export const GL_EXPORT_STATUSES = ["PREVIEW", "FINAL", "VOID"] as const

/** One flat object so every filter, and the tab, lives in the URL. Empty string = no filter. */
export interface GLFilterValues {
  tab: GLTab
  /** Company id as text. */
  company: string
  division: string
  journalType: string
  glGroup: string
  lineKind: string
  /** Free text, "202701" or "2027-01". */
  yymm: string
  status: string
  fromCcy: string
  toCcy: string
  rateType: string
  /** YYYY-MM-DD. */
  dateFrom: string
  dateTo: string
}

export const DEFAULT_GL_FILTERS: GLFilterValues = {
  tab: "setup",
  company: "",
  division: "",
  journalType: "",
  glGroup: "",
  lineKind: "",
  yymm: "",
  status: "",
  fromCcy: "",
  toCcy: "",
  rateType: "",
  dateFrom: "",
  dateTo: "",
}

/** The filter fields that apply to each tab (the rest are ignored and not sent). */
const TAB_FIELDS: Record<GLTab, (keyof GLFilterValues)[]> = {
  setup: ["company", "division", "journalType", "glGroup", "lineKind", "yymm"],
  "group-map": ["company", "division"],
  fx: ["fromCcy", "toCcy", "rateType", "dateFrom", "dateTo"],
  exports: ["company", "division", "yymm", "status"],
  layout: [],
}

export function glTabHasFilters(filters: GLFilterValues): boolean {
  return TAB_FIELDS[filters.tab].some((k) => filters[k] !== "")
}

export function glTabFilterKey(filters: GLFilterValues): string {
  return JSON.stringify([filters.tab, ...TAB_FIELDS[filters.tab].map((k) => filters[k])])
}

export function resetGLTabFilters(filters: GLFilterValues): GLFilterValues {
  const next = { ...filters }
  for (const k of TAB_FIELDS[filters.tab]) (next as Record<string, string>)[k] = ""
  return next
}

interface GLFiltersProps {
  filters: GLFilterValues
  onFiltersChange: (filters: GLFilterValues) => void
  companies?: Company[]
}

const ALL = "all"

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

/** Filters of the active GL tab (T129, D-97 (6)). */
export function GLFilters({ filters, onFiltersChange, companies = [] }: GLFiltersProps) {
  const set = (patch: Partial<GLFilterValues>) => onFiltersChange({ ...filters, ...patch })
  const fields = TAB_FIELDS[filters.tab]
  const has = (k: keyof GLFilterValues) => fields.includes(k)

  return (
    <div className="flex flex-wrap items-center gap-2">
      {has("company") && (
        <Select value={filters.company || ALL} onValueChange={(v) => set({ company: v === ALL ? "" : v })}>
          <SelectTrigger className="w-[170px]" aria-label="Company">
            <SelectValue placeholder="Company" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{filters.tab === "exports" ? "All Companies" : "Select company"}</SelectItem>
            {companies.map((c) => (
              <SelectItem key={c.companyId} value={String(c.companyId)}>
                {c.name || c.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {has("division") && (
        <FilterSelect label="Division" all="All Divisions" value={filters.division} options={PAYROLL_DIVISIONS} width="w-[150px]" onChange={(v) => set({ division: v })} />
      )}
      {has("journalType") && (
        <FilterSelect label="Journal type" all="All Journal Types" value={filters.journalType} options={GL_JOURNAL_TYPES} onChange={(v) => set({ journalType: v })} />
      )}
      {has("lineKind") && (
        <FilterSelect label="Line kind" all="All Line Kinds" value={filters.lineKind} options={GL_LINE_KINDS} width="w-[190px]" onChange={(v) => set({ lineKind: v })} />
      )}
      {has("glGroup") && (
        <Input aria-label="GL group" placeholder="GL group" maxLength={50} className="w-[130px]" value={filters.glGroup} onChange={(e) => set({ glGroup: e.target.value })} />
      )}
      {has("yymm") && (
        <Input
          aria-label="Period (yyyymm)"
          placeholder="Period yyyymm"
          inputMode="numeric"
          maxLength={7}
          className="w-[150px]"
          value={filters.yymm}
          onChange={(e) => set({ yymm: e.target.value })}
        />
      )}
      {has("status") && (
        <FilterSelect label="Status" all="All Statuses" value={filters.status} options={GL_EXPORT_STATUSES} width="w-[150px]" onChange={(v) => set({ status: v })} />
      )}
      {has("fromCcy") && (
        <Input aria-label="From currency" placeholder="From ccy" maxLength={3} className="w-[100px] uppercase" value={filters.fromCcy} onChange={(e) => set({ fromCcy: e.target.value })} />
      )}
      {has("toCcy") && (
        <Input aria-label="To currency" placeholder="To ccy" maxLength={3} className="w-[100px] uppercase" value={filters.toCcy} onChange={(e) => set({ toCcy: e.target.value })} />
      )}
      {has("rateType") && (
        <FilterSelect label="Rate type" all="All Rate Types" value={filters.rateType} options={GL_RATE_TYPES} width="w-[150px]" onChange={(v) => set({ rateType: v })} />
      )}
      {has("dateFrom") && (
        <Input aria-label="Date from" type="date" className="w-[150px]" value={filters.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} />
      )}
      {has("dateTo") && (
        <Input aria-label="Date to" type="date" className="w-[150px]" value={filters.dateTo} onChange={(e) => set({ dateTo: e.target.value })} />
      )}
      {glTabHasFilters(filters) && (
        <Button variant="ghost" size="sm" onClick={() => onFiltersChange(resetGLTabFilters(filters))}>
          <X className="mr-1 h-4 w-4" />
          Reset
        </Button>
      )}
    </div>
  )
}
