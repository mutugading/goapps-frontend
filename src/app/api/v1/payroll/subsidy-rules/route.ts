import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseSubsidyRulesQuery } from "../_lib/subsidy-query"

// GET /api/v1/payroll/subsidy-rules (T158, D-104 (4)): PPh subsidy rules of one company (every status); amounts masked by the backend. Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseSubsidyRulesQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list subsidy rules", (c, m) => c.listSubsidyRules(q.request, m))
}
