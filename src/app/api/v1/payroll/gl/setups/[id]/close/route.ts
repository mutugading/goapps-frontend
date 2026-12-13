import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { bInt, GL_MAX_WRITE_YYMM, GL_MIN_YYMM, readBody } from "../../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/gl/setups/{id}/close (T135, D-98 (3)). body: { validTo: YYYYMM }. There is no physical delete;
// validTo >= validFrom and the FINAL-export guard are checked by the backend.
export async function POST(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid GL setup id")
  const validTo = bInt(await readBody(request), "validTo", GL_MIN_YYMM, GL_MAX_WRITE_YYMM)
  if (validTo.error) return badRequest(validTo.error)
  return payrollProxy(request, "Failed to close GL setup", (c, m) => c.closeGLSetup({ id, validTo: validTo.value }, m))
}
