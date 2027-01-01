import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { bStr, firstError, maxLen, readBody } from "../../_lib/gl-query"
import { GL_LAYOUT_JOURNAL_TYPE, validateGLLayout } from "@/components/payroll/gl-layout-rules"

// GET /api/v1/payroll/gl/layout?journalType=GAJI (T210, D-116 (5)): the 13 columns of the export layout in position order
// (payroll.report.data.view). Only GAJI exists; an absent journalType means GAJI. Relayed as the backend sent it.
export async function GET(request: NextRequest) {
  const jt = maxLen(request.nextUrl.searchParams, "journalType", "journal_type", 10)
  if (jt.error) return badRequest(jt.error)
  const journalType = jt.value || GL_LAYOUT_JOURNAL_TYPE
  if (journalType !== GL_LAYOUT_JOURNAL_TYPE) return badRequest(`journalType must be ${GL_LAYOUT_JOURNAL_TYPE}`)
  return payrollProxy(request, "Failed to load GL export layout", (c, m) => c.getGLExportLayout({ journalType }, m))
}

// PUT /api/v1/payroll/gl/layout (T210, D-116 (5)): replace the whole layout (payroll.gl.setup.update). Body
// { journalType?: "GAJI", columns: [{ fieldKey, header }] x 13 }. The same rules as the backend are checked first (13 keys
// once each, header 1..60, no control characters, no leading = + - @), so a bad body never reaches gRPC; the backend still
// has the last word and its message is relayed as sent. The array order is the new position order.
export async function PUT(request: NextRequest) {
  const b = await readBody(request)
  const jt = bStr(b, "journalType", 0, 10)
  const journalType = jt.value || GL_LAYOUT_JOURNAL_TYPE
  const err = firstError(jt.error, journalType === GL_LAYOUT_JOURNAL_TYPE ? null : `journalType must be ${GL_LAYOUT_JOURNAL_TYPE}`)
  if (err) return badRequest(err)
  if (!Array.isArray(b.columns)) return badRequest("columns must be an array")
  const columns: { fieldKey: string; header: string }[] = []
  for (const [i, raw] of (b.columns as unknown[]).entries()) {
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return badRequest(`columns[${i}] must be an object`)
    const o = raw as Record<string, unknown>
    if (typeof o.fieldKey !== "string" || typeof o.header !== "string") return badRequest(`columns[${i}] needs string fieldKey and header`)
    columns.push({ fieldKey: o.fieldKey.trim(), header: o.header.trim() })
  }
  const v = validateGLLayout(columns)
  const first = v.layoutError || v.headerErrors.map((e, i) => (e ? `Column ${i + 1}: ${e}` : "")).find(Boolean)
  if (first) return badRequest(first)
  return payrollProxy(request, "Failed to save GL export layout", (c, m) =>
    c.updateGLExportLayout({ journalType, columns: columns.map((col, i) => ({ position: i + 1, ...col })) }, m)
  )
}
