"use client"

// Payroll component detail (T116, D-94): every field of Component, read-only. A base component links to its own detail.

import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { EmptyState } from "@/components/common/empty-state"
import { PageHeader } from "@/components/common/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { componentStatusVariant, formatYymm } from "@/components/payroll"
import { usePayrollComponent } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children || "-"}</dd>
    </div>
  )
}

const yesNo = (v: boolean) => (v ? "Yes" : "No")

export default function ComponentDetailClient({ sysid }: { sysid: number }) {
  const valid = Number.isInteger(sysid) && sysid > 0
  const query = usePayrollComponent(valid ? sysid : 0)
  const c = query.data
  const forbidden = query.error instanceof ApiError && query.error.statusCode === 403

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader title={c ? c.name || c.code : `Component ${valid ? sysid : ""}`} subtitle={c ? `${c.code} - type ${c.type}` : undefined}>
        <Button variant="outline" asChild>
          <Link href="/hr/payroll/components">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Link>
        </Button>
      </PageHeader>

      {!valid && <EmptyState title="Component not found" />}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {forbidden
            ? "You do not have access to component master data (payroll.master.component.view)."
            : query.error instanceof Error
              ? query.error.message
              : "Failed to load component"}
        </p>
      )}
      {valid && query.isLoading && <div className="h-48 animate-pulse rounded-md bg-muted" />}
      {valid && !query.isLoading && !query.isError && !c && <EmptyState title="Component not found" />}

      {c && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Component</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Field label="Code">{c.code}</Field>
              <Field label="Name">{c.name}</Field>
              <Field label="Type">{c.type}</Field>
              <Field label="Status">
                <Badge variant={componentStatusVariant(c.status)}>{c.status || "-"}</Badge>
              </Field>
              <Field label="Company ID">{String(c.companyId)}</Field>
              <Field label="Division scope">{c.scopeDivisions.length > 0 ? c.scopeDivisions.join(", ") : "All divisions"}</Field>
              <Field label="Currency">{c.currency || "Follows employee"}</Field>
              <Field label="Default F/D">{c.defaultSts}</Field>
              <Field label="Tax class">{c.taxClass}</Field>
              <Field label="Subsidy eligible">{yesNo(c.subsidyEligible)}</Field>
              <Field label="Fix income">{c.fixIncome}</Field>
              <Field label="Include in estimate">{yesNo(c.includeInEstimate)}</Field>
              <Field label="Tags">{c.tags.join(", ")}</Field>
              <Field label="Payslip serial">{c.serial > 0 ? String(c.serial) : ""}</Field>
              <Field label="Base component">
                {c.baseComponentSysid > 0 ? (
                  <Link href={`/hr/payroll/components/${c.baseComponentSysid}`} className="text-primary hover:underline">
                    #{c.baseComponentSysid}
                  </Link>
                ) : (
                  ""
                )}
              </Field>
              <Field label="Valid from">{c.validFrom > 0 ? formatYymm(c.validFrom) : ""}</Field>
              <Field label="Valid to">{c.validTo > 0 ? formatYymm(c.validTo) : "Open-ended"}</Field>
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
