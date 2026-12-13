import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseBatchListQuery } from "../_lib/distribution-query"

// GET /api/v1/payroll/distributions?companyId=&division=&docType=&yymm=&status=&limit=&cursor= (T141, D-99 (5)).
// Slip-mail batches, newest first. Relayed as is; the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseBatchListQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list distribution batches", (c, m) => c.listDistributionBatches(q.request, m))
}
