"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"
import type { SubsidyRule } from "@/types/generated/payroll/v1/subsidy"

import { formatNominal, formatYymm, type StatusVariant } from "./payroll-format"

/** Rule status badge colour: ACTIVE stands out, RETIRED is muted. */
export function subsidyStatusVariant(status: string): StatusVariant {
  switch (status) {
    case "ACTIVE":
      return "default"
    case "PENDING_APPROVAL":
      return "outline"
    default:
      return "secondary"
  }
}

/** "2026-01 to 2026-12", open end shown as "-". */
export function formatSubsidyValidity(from: number, to: number): string {
  return `${from > 0 ? formatYymm(from) : "-"} to ${to > 0 ? formatYymm(to) : "-"}`
}

/** "COMPONENTS_PERIOD (202601, fallback CURRENT) [tag]". */
export function formatSubsidyBasis(r: SubsidyRule): string {
  const parts = [r.basisKind || "-"]
  const extra = [r.basisPeriodYymm > 0 ? String(r.basisPeriodYymm) : "", r.basisFallback ? `fallback ${r.basisFallback}` : ""].filter(Boolean).join(", ")
  const base = extra ? `${parts[0]} (${extra})` : parts[0]
  return r.basisTag ? `${base} [${r.basisTag}]` : base
}

function Expr({ text }: { text: string }) {
  return text ? <code className="whitespace-pre-wrap break-all font-mono text-xs">{text}</code> : <span>-</span>
}

interface SubsidyRulesTableProps {
  data: SubsidyRule[]
  isLoading?: boolean
}

/** Read-only PPh subsidy rules (T160, D-104 (4)(6)); the backend already orders by priority then valid_from. Expressions are plain text, never evaluated. */
export function SubsidyRulesTable({ data, isLoading }: SubsidyRulesTableProps) {
  const columns: ColumnDef<SubsidyRule>[] = [
    { id: "priority", header: "Priority", cell: (r) => String(r.priority) },
    {
      id: "name",
      header: "Rule",
      cell: (r) => (
        <div>
          <div className="font-medium">{r.name || `#${r.id}`}</div>
          {r.changeReason && <div className="text-xs text-muted-foreground">{r.changeReason}</div>}
        </div>
      ),
    },
    { id: "status", header: "Status", cell: (r) => <Badge variant={subsidyStatusVariant(r.status)}>{r.status || "-"}</Badge> },
    { id: "appliesTo", header: "Applies to", hideOnMobile: true, cell: (r) => r.appliesTo || "-" },
    { id: "validity", header: "Valid", cell: (r) => <span className="whitespace-nowrap">{formatSubsidyValidity(r.validFrom, r.validTo)}</span> },
    { id: "basis", header: "Basis", hideOnMobile: true, cell: (r) => formatSubsidyBasis(r) },
    {
      id: "subsidy",
      header: "Subsidy",
      cell: (r) => (
        <div>
          <div>{r.subsidyKind || "-"}</div>
          {r.subsidyValue !== "" && <div className="text-xs text-muted-foreground">{formatNominal(r.subsidyValue)}</div>}
        </div>
      ),
    },
    { id: "limit", header: "Limit", hideOnMobile: true, cell: (r) => formatNominal(r.limitAmount) },
    { id: "target", header: "Target component", hideOnMobile: true, cell: (r) => r.targetComponentName || (r.targetComponentSysid > 0 ? `#${r.targetComponentSysid}` : "-") },
    { id: "condition", header: "Condition", hideOnMobile: true, cell: (r) => <Expr text={r.conditionExpr} /> },
    { id: "expr", header: "Subsidy expr", hideOnMobile: true, cell: (r) => <Expr text={r.subsidyExpr} /> },
  ]

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowKey={(r) => String(r.id)}
      isLoading={isLoading}
      emptyMessage="No subsidy rules found"
      emptyDescription="Adjust the filters"
    />
  )
}
