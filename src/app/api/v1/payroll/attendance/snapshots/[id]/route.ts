import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../_lib/proxy"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/attendance/snapshots/{id} (T151, D-103 (4)): one snapshot header. A snapshot outside the
// caller's scope is NOT_FOUND (404) from the backend.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid attendance snapshot id")
  return payrollProxy(request, "Failed to get attendance snapshot", (c, m) => c.getAttSnapshot({ id }, m))
}
