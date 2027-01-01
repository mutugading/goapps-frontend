"use client"

// Payroll component list (T116, D-94): read-only, filters in the URL, cursor pagination ("Load more" appends the next page).

import { Suspense, useState } from "react"

import { PageHeader } from "@/components/common/page-header"
import {
  ComponentsFilters,
  ComponentsTable,
  DEFAULT_COMPONENTS_FILTERS,
  type ComponentsFilterValues,
} from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { usePayrollCompanies, usePayrollComponents } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"
import { useUrlState } from "@/lib/hooks"
import type { Component } from "@/types/generated/payroll/v1/component"

const PAGE_SIZE = 50

function ComponentsPageContent() {
  const [filters, setFilters] = useUrlState<ComponentsFilterValues>({ defaultValues: DEFAULT_COMPONENTS_FILTERS })
  // Pages already fetched before the one in `cursor`; reset whenever a filter changes.
  const [loaded, setLoaded] = useState<Component[]>([])
  const [cursor, setCursor] = useState("")

  const companies = usePayrollCompanies()
  const companyId = Number(filters.company)
  const { data, isLoading, isFetching, isError, error } = usePayrollComponents({
    companyId: companyId > 0 ? companyId : undefined,
    type: filters.type || undefined,
    status: filters.status || undefined,
    q: filters.q.trim() || undefined,
    limit: PAGE_SIZE,
    cursor: cursor || undefined,
  })

  const rows = [...loaded, ...(data?.data ?? [])]
  const nextCursor = data?.nextCursor ?? ""

  const onFiltersChange = (next: ComponentsFilterValues) => {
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
      <PageHeader title="Payroll Components" subtitle="Earning and deduction components (read-only)" />
      <Card>
        <CardHeader>
          <CardTitle>Components</CardTitle>
          <CardDescription>
            {isLoading && loaded.length === 0 ? "Loading..." : `${rows.length} component(s) loaded${nextCursor ? " - more available" : ""}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ComponentsFilters filters={filters} onFiltersChange={onFiltersChange} companies={companies.data} />
          {isError && loaded.length === 0 ? (
            <p role="alert" className="text-sm text-destructive">
              {forbidden
                ? "You do not have access to component master data (payroll.master.component.view)."
                : error instanceof Error
                  ? error.message
                  : "Failed to load components"}
            </p>
          ) : (
            <>
              <ComponentsTable data={rows} isLoading={isLoading && loaded.length === 0} />
              {isError && (
                <p role="alert" className="text-sm text-destructive">
                  {forbidden ? "You do not have access to component master data." : "Failed to load the next page"}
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

export default function ComponentsPageClient() {
  return (
    <Suspense>
      <ComponentsPageContent />
    </Suspense>
  )
}
