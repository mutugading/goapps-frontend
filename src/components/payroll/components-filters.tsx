"use client"

import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Company } from "@/types/generated/payroll/v1/master"

/** company: company id as text, "" = all. type: "T" | "P" | "" = all. status: DRAFT|ACTIVE|RETIRED | "" = all. */
export interface ComponentsFilterValues {
  company: string
  type: string
  status: string
  q: string
}

export const DEFAULT_COMPONENTS_FILTERS: ComponentsFilterValues = { company: "", type: "", status: "", q: "" }

interface ComponentsFiltersProps {
  filters: ComponentsFilterValues
  onFiltersChange: (filters: ComponentsFilterValues) => void
  companies?: Company[]
}

const ALL = "all"

export function ComponentsFilters({ filters, onFiltersChange, companies = [] }: ComponentsFiltersProps) {
  const isDefault = filters.company === "" && filters.type === "" && filters.status === "" && filters.q === ""

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="Search code or name"
        placeholder="Search code or name"
        className="w-[200px]"
        value={filters.q}
        onChange={(e) => onFiltersChange({ ...filters, q: e.target.value })}
      />
      <Select
        value={filters.company || ALL}
        onValueChange={(v) => onFiltersChange({ ...filters, company: v === ALL ? "" : v })}
      >
        <SelectTrigger className="w-[170px]" aria-label="Company">
          <SelectValue placeholder="Company" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All Companies</SelectItem>
          {companies.map((c) => (
            <SelectItem key={c.companyId} value={String(c.companyId)}>
              {c.name || c.code}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.type || ALL} onValueChange={(v) => onFiltersChange({ ...filters, type: v === ALL ? "" : v })}>
        <SelectTrigger className="w-[150px]" aria-label="Type">
          <SelectValue placeholder="Type" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All Types</SelectItem>
          <SelectItem value="T">T (Earning)</SelectItem>
          <SelectItem value="P">P (Deduction)</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={filters.status || ALL}
        onValueChange={(v) => onFiltersChange({ ...filters, status: v === ALL ? "" : v })}
      >
        <SelectTrigger className="w-[150px]" aria-label="Status">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All Statuses</SelectItem>
          <SelectItem value="DRAFT">Draft</SelectItem>
          <SelectItem value="ACTIVE">Active</SelectItem>
          <SelectItem value="RETIRED">Retired</SelectItem>
        </SelectContent>
      </Select>
      {!isDefault && (
        <Button variant="ghost" size="sm" onClick={() => onFiltersChange(DEFAULT_COMPONENTS_FILTERS)}>
          <X className="mr-1 h-4 w-4" />
          Reset
        </Button>
      )}
    </div>
  )
}
