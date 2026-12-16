import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../_lib/proxy"
import { parseSyncRunQuery } from "../../_lib/empsync-query"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/employee-sync-runs/{id}?company_id=&category=&limit=&cursor= (T189, D-112 (1)): one run header + its report items. Read only; relayed as is, never logged here.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid run id")
  const q = parseSyncRunQuery(id, request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to get employee sync run", (c, m) => c.getEmployeeSyncRun(q.request, m))
}
