import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { bInt, bStr, firstError, GL_MAX_WRITE_YYMM, GL_MIN_YYMM, GL_REASON_MAX, readBody } from "../../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/gl/setups/{id}/close (T135, D-98 (3); T256). body: { validTo: YYYYMM, reason }. Proposes to end the
// row (another user approves); there is no physical delete. validTo >= validFrom and the FINAL-export guard are the backend's.
export async function POST(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid GL setup id")
  const b = await readBody(request)
  const validTo = bInt(b, "validTo", GL_MIN_YYMM, GL_MAX_WRITE_YYMM)
  const reason = bStr(b, "reason", 1, GL_REASON_MAX)
  const err = firstError(validTo.error, reason.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to close GL setup", (c, m) =>
    c.closeGLSetup({ id, validTo: validTo.value, reason: reason.value }, m)
  )
}
