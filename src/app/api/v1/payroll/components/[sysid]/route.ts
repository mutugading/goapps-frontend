import { NextRequest } from "next/server"
import { badRequest, pathInt, payrollProxy } from "../../_lib/proxy"

type RouteContext = { params: Promise<{ sysid: string }> }

// GET /api/v1/payroll/components/{sysid} (T113, D-94 (1)).
export async function GET(request: NextRequest, context: RouteContext) {
  const sysid = pathInt((await context.params).sysid)
  if (sysid === undefined) return badRequest("sysid must be a positive integer")
  return payrollProxy(request, "Failed to get payroll component", (c, m) => c.getComponent({ sysid }, m))
}
