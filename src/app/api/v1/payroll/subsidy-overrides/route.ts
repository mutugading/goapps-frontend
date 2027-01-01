import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseSubsidyOverridesQuery } from "../_lib/subsidy-query"

// GET /api/v1/payroll/subsidy-overrides (T158, D-104 (4)): PPh subsidy overrides of one company + period; amounts masked by the backend. Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseSubsidyOverridesQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list subsidy overrides", (c, m) => c.listSubsidyOverrides(q.request, m))
}
