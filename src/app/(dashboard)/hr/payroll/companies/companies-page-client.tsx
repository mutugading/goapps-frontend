"use client"

// Company + division master (T117, D-94 (1)(2)): read-only. Opening a company row lists its divisions and, below them, the bank report
// text per division (T217, D-121 (5)), which is editable only with payroll.master.company.update.

import { useState } from "react"

import { PageHeader } from "@/components/common/page-header"
import { CompaniesTable, DivisionsTable, ReportDivisionsCard } from "@/components/payroll"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { usePayrollCompanies, usePayrollDivisions } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"

function isForbidden(err: unknown) {
  return err instanceof ApiError && err.statusCode === 403
}

function errorText(err: unknown, forbiddenText: string, fallback: string) {
  if (isForbidden(err)) return forbiddenText
  return err instanceof Error ? err.message : fallback
}

export default function CompaniesPageClient() {
  const [selectedId, setSelectedId] = useState(0)
  const companies = usePayrollCompanies()
  const divisions = usePayrollDivisions(selectedId)
  const selected = companies.data?.find((c) => c.companyId === selectedId)

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll Companies" subtitle="Companies and their divisions" />
      <Card>
        <CardHeader>
          <CardTitle>Companies</CardTitle>
          <CardDescription>Open a company to list its divisions.</CardDescription>
        </CardHeader>
        <CardContent>
          {companies.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {errorText(
                companies.error,
                "You do not have access to companies (payroll.master.company.view).",
                "Failed to load companies"
              )}
            </p>
          ) : (
            <CompaniesTable
              data={companies.data ?? []}
              isLoading={companies.isLoading}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
        </CardContent>
      </Card>
      {selectedId > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Divisions{selected ? ` of ${selected.code}` : ""}</CardTitle>
          </CardHeader>
          <CardContent>
            {divisions.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {errorText(
                  divisions.error,
                  "You do not have access to divisions (payroll.master.company.view).",
                  "Failed to load divisions"
                )}
              </p>
            ) : (
              <DivisionsTable data={divisions.data ?? []} isLoading={divisions.isLoading} />
            )}
          </CardContent>
        </Card>
      )}
      {selectedId > 0 && <ReportDivisionsCard companyId={selectedId} companyCode={selected?.code} />}
    </div>
  )
}
