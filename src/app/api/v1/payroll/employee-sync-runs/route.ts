import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseSyncRunsQuery } from "../_lib/empsync-query"

// GET /api/v1/payroll/employee-sync-runs (T189, D-112 (1)): history of `sync hris-emp` runs of one company, newest first (permission payroll.employee.sync.view). Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseSyncRunsQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list employee sync runs", (c, m) => c.listEmployeeSyncRuns(q.request, m))
}
