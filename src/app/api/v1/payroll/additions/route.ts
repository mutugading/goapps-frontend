import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseAdditionsQuery } from "../_lib/addition-query"

// GET /api/v1/payroll/additions (T158, D-104 (5)): additions of one company + period + division with totals per component; amounts masked by the backend. Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseAdditionsQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list additions", (c, m) => c.listAdditions(q.request, m))
}
