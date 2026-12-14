import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseRuleSetListQuery } from "../_lib/attendance-query"

// GET /api/v1/payroll/rule-sets?companyId= (T151, D-103 (2)): rule sets of one company, newest id first. Read only;
// relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseRuleSetListQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list rule sets", (c, m) => c.listRuleSets(q.request, m))
}
