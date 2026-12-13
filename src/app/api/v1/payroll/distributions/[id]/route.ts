import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../_lib/proxy"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/distributions/{id} (T141, D-99 (5)): one batch + item counts per status. A batch outside the
// caller's scope is NOT_FOUND (404) from the backend.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid distribution batch id")
  return payrollProxy(request, "Failed to get distribution batch", (c, m) => c.getDistributionBatch({ id }, m))
}
