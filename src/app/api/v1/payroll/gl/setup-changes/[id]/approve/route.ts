import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { bStr, GL_REASON_MAX, readBody } from "../../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/gl/setup-changes/{id}/approve (T256, D-133 (3)). body: { note? }. Applies a PENDING change; the
// actor is the signed-in user (4-eyes: approving one's own change is refused by the backend).
export async function POST(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid GL setup change id")
  const note = bStr(await readBody(request), "note", 0, GL_REASON_MAX)
  if (note.error) return badRequest(note.error)
  return payrollProxy(request, "Failed to approve GL setup change", (c, m) => c.approveGLSetupChange({ id, note: note.value }, m))
}
