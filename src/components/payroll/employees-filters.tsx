"use client"

import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Company } from "@/types/generated/payroll/v1/master"

import { PAYROLL_DIVISIONS } from "./payroll-format"

/** status: "2" active (default), "1" inactive, "all". company: company id as text, "" = all. */
export interface EmployeesFilterValues {
  company: string
  division: string
  status: string
  q: string
}

export const DEFAULT_EMPLOYEES_FILTERS: EmployeesFilterValues = { company: "", division: "", status: "2", q: "" }

/** sts_payroll for the request: 2 active, 1 inactive, 0 = all (legacy values). */
export function stsPayrollOf(status: string): number {
  return status === "1" ? 1 : status === "all" ? 0 : 2
}

interface EmployeesFiltersProps {
  filters: EmployeesFilterValues
  onFiltersChange: (filters: EmployeesFilterValues) => void
  companies?: Company[]
}

const ALL = "all"

export function EmployeesFilters({ filters, onFiltersChange, companies = [] }: EmployeesFiltersProps) {
  const isDefault =
    filters.company === "" && filters.division === "" && filters.status === DEFAULT_EMPLOYEES_FILTERS.status && filters.q === ""

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label="Search NIK or name"
        placeholder="Search NIK or name"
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
      <Select
        value={filters.division || ALL}
        onValueChange={(v) => onFiltersChange({ ...filters, division: v === ALL ? "" : v })}
      >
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
      <Select value={filters.status} onValueChange={(v) => onFiltersChange({ ...filters, status: v })}>
        <SelectTrigger className="w-[150px]" aria-label="Status">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="2">Active</SelectItem>
          <SelectItem value="1">Inactive</SelectItem>
          <SelectItem value={ALL}>All Statuses</SelectItem>
        </SelectContent>
      </Select>
      {!isDefault && (
        <Button variant="ghost" size="sm" onClick={() => onFiltersChange(DEFAULT_EMPLOYEES_FILTERS)}>
          <X className="mr-1 h-4 w-4" />
          Reset
        </Button>
      )}
    </div>
  )
}
