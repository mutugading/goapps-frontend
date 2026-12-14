import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { parseSnapshotListQuery } from "../../_lib/attendance-query"

// GET /api/v1/payroll/attendance/snapshots?companyId=&division=&yymm=&limit=&cursor= (T151, D-103 (4)): attendance
// snapshots, newest id first. Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseSnapshotListQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list attendance snapshots", (c, m) => c.listAttSnapshots(q.request, m))
}
