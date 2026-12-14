import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../_lib/proxy"
import { parseRuleSetGetQuery } from "../../_lib/attendance-query"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/rule-sets/{id}?companyId=&division= (T151, D-103 (3)): one rule set with its constants and
// components (division empty = all). Read only; the response is never logged here.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid rule set id")
  const q = parseRuleSetGetQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to get rule set", (c, m) => c.getRuleSet({ id, ...q.request }, m))
}
