"use client"

import { Badge } from "@/components/ui/badge"
import { DataTable, type ColumnDef } from "@/components/shared"

export type AuditChangeKind = "added" | "removed" | "changed"

export interface AuditChange {
  key: string
  kind: AuditChangeKind
  /** JSON text of the value, "" when absent. */
  before: string
  after: string
}

/** Parses stored JSON ("" = null). `ok` false when the text is not valid JSON. */
export function parseAuditJson(text: string): { ok: boolean; value: unknown } {
  if (text.trim() === "") return { ok: true, value: null }
  try {
    return { ok: true, value: JSON.parse(text) as unknown }
  } catch {
    return { ok: false, value: text }
  }
}

/** Pretty JSON, or the raw text when it does not parse. Empty = "-". */
export function prettyAuditJson(text: string): string {
  if (text.trim() === "") return "-"
  const p = parseAuditJson(text)
  return p.ok ? JSON.stringify(p.value, null, 2) : text
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

const show = (v: unknown): string => JSON.stringify(v) ?? ""

/** Top-level keys whose value differs between before and after; null when either side is not a JSON object. */
export function diffAuditJson(beforeJson: string, afterJson: string): AuditChange[] | null {
  const b = parseAuditJson(beforeJson)
  const a = parseAuditJson(afterJson)
  if (!b.ok || !a.ok) return null
  const bo = b.value === null ? {} : b.value
  const ao = a.value === null ? {} : a.value
  if (!isObject(bo) || !isObject(ao)) return null
  const keys = Array.from(new Set([...Object.keys(bo), ...Object.keys(ao)])).sort()
  const out: AuditChange[] = []
  for (const key of keys) {
    const inB = key in bo
    const inA = key in ao
    if (inB && inA) {
      if (show(bo[key]) !== show(ao[key])) out.push({ key, kind: "changed", before: show(bo[key]), after: show(ao[key]) })
    } else if (inA) {
      out.push({ key, kind: "added", before: "", after: show(ao[key]) })
    } else {
      out.push({ key, kind: "removed", before: show(bo[key]), after: "" })
    }
  }
  return out
}

const KIND_VARIANT = { added: "default", removed: "destructive", changed: "secondary" } as const

/** Changed keys table (when both sides are objects) plus the formatted before/after JSON. Values come already masked. */
export function AuditBeforeAfter({ beforeJson, afterJson }: { beforeJson: string; afterJson: string }) {
  const changes = diffAuditJson(beforeJson, afterJson)
  const columns: ColumnDef<AuditChange>[] = [
    { id: "key", header: "Key", cell: (r) => <code>{r.key}</code> },
    { id: "kind", header: "Change", cell: (r) => <Badge variant={KIND_VARIANT[r.kind]}>{r.kind}</Badge> },
    { id: "before", header: "Before", cell: (r) => <code className="break-all">{r.before || "-"}</code> },
    { id: "after", header: "After", cell: (r) => <code className="break-all">{r.after || "-"}</code> },
  ]
  return (
    <div className="space-y-4">
      {changes && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Changed keys</h3>
          <DataTable data={changes} columns={columns} getRowKey={(r) => r.key} emptyMessage="No changed keys" emptyDescription="Before and after are identical" />
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Before</h3>
          <pre aria-label="Before JSON" className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">
            {prettyAuditJson(beforeJson)}
          </pre>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">After</h3>
          <pre aria-label="After JSON" className="max-h-96 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">
            {prettyAuditJson(afterJson)}
          </pre>
        </div>
      </div>
    </div>
  )
}
