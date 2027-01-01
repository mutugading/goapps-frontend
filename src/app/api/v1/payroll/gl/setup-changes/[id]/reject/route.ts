import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { bStr, GL_REASON_MAX, readBody } from "../../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/gl/setup-changes/{id}/reject (T256, D-133 (3)). body: { note } (required). Closes a PENDING change
// without applying it; the requester may withdraw their own change.
export async function POST(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid GL setup change id")
  const note = bStr(await readBody(request), "note", 1, GL_REASON_MAX)
  if (note.error) return badRequest(note.error)
  return payrollProxy(request, "Failed to reject GL setup change", (c, m) => c.rejectGLSetupChange({ id, note: note.value }, m))
}
