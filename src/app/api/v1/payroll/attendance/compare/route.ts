import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { parseCompareQuery } from "../../_lib/attendance-query"

// GET /api/v1/payroll/attendance/compare?companyId=&yymm=&division= (T151, D-103 (5)): staging vs active master vs
// the latest SYNC snapshot, read only. company, period and division are all required (400 without gRPC otherwise).
// The result lists NIK and name per group; it is relayed as is and never logged here.
export async function GET(request: NextRequest) {
  const q = parseCompareQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to compare attendance", (c, m) => c.compareAttendance(q.request, m))
}
