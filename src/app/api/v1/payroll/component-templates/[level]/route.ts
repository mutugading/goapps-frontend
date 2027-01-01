import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"

type RouteContext = { params: Promise<{ level: string }> }

// GET /api/v1/payroll/component-templates/{level} (T113, D-94 (1)(5)). No list RPC: the level is typed by the user.
export async function GET(request: NextRequest, context: RouteContext) {
  const level = decodeURIComponent((await context.params).level).trim()
  if (!level) return badRequest("level is required")
  return payrollProxy(request, "Failed to get component template", (c, m) => c.getComponentTemplate({ level }, m))
}
