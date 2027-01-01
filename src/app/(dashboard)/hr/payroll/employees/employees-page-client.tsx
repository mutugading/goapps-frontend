"use client"

// Payroll employee list (T114, D-94): read-only, filters in the URL, cursor pagination ("Load more" appends the next page).

import Link from "next/link"
import { Suspense, useState } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  DEFAULT_EMPLOYEES_FILTERS,
  EmployeesFilters,
  EmployeesTable,
  stsPayrollOf,
  type EmployeesFilterValues,
} from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { usePayrollCompanies, usePayrollEmployees } from "@/hooks/payroll"
import { useUrlState } from "@/lib/hooks"
import { ApiError } from "@/lib/api"
import type { Employee } from "@/types/generated/payroll/v1/master"

const PAGE_SIZE = 50

function EmployeesPageContent() {
  const [filters, setFilters] = useUrlState<EmployeesFilterValues>({ defaultValues: DEFAULT_EMPLOYEES_FILTERS })
  // Pages already fetched before the one in `cursor`; reset whenever a filter changes.
  const [loaded, setLoaded] = useState<Employee[]>([])
  const [cursor, setCursor] = useState("")

  const companies = usePayrollCompanies()
  const companyId = Number(filters.company)
  const { data, isLoading, isFetching, isError, error } = usePayrollEmployees({
    companyId: companyId > 0 ? companyId : undefined,
    division: filters.division || undefined,
    stsPayroll: stsPayrollOf(filters.status),
    q: filters.q.trim() || undefined,
    limit: PAGE_SIZE,
    cursor: cursor || undefined,
  })

  const rows = [...loaded, ...(data?.data ?? [])]
  const nextCursor = data?.nextCursor ?? ""

  const onFiltersChange = (next: EmployeesFilterValues) => {
    setLoaded([])
    setCursor("")
    setFilters(next)
  }
  const loadMore = () => {
    setLoaded(rows)
    setCursor(nextCursor)
  }

  const forbidden = error instanceof ApiError && error.statusCode === 403

  return (
    <div>
      <PageHeader title="Payroll Employees" subtitle="Employee master data (read-only)" />
      <p className="mb-4 text-sm">
        <Link href="/hr/payroll/employees/sync" className="text-primary underline-offset-4 hover:underline">
          HRIS sync report
        </Link>
      </p>
      <Card>
        <CardHeader>
          <CardTitle>Employees</CardTitle>
          <CardDescription>
            {isLoading && loaded.length === 0 ? "Loading..." : `${rows.length} employee(s) loaded${nextCursor ? " - more available" : ""}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <EmployeesFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies.data} />
          {isError && loaded.length === 0 ? (
            <p role="alert" className="text-sm text-destructive">
              {forbidden
                ? "You do not have access to employee master data (payroll.master.employee.view)."
                : error instanceof Error
                  ? error.message
                  : "Failed to load employees"}
            </p>
          ) : (
            <>
              <EmployeesTable data={rows} isLoading={isLoading && loaded.length === 0} />
              {isError && (
                <p role="alert" className="text-sm text-destructive">
                  {forbidden ? "You do not have access to employee master data." : "Failed to load the next page"}
                </p>
              )}
              {nextCursor !== "" && (
                <div className="flex justify-center">
                  <Button variant="outline" onClick={loadMore} disabled={isFetching}>
                    Load more
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function EmployeesPageClient() {
  return (
    <Suspense>
      <EmployeesPageContent />
    </Suspense>
  )
}
