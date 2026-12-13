import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../_lib/proxy"
import { parseItemListQuery } from "../../../_lib/distribution-query"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/distributions/{id}/items?status=&limit=&cursor= (T141, D-99 (5)). Items carry NIK, name and a
// masked email (masked by the backend); the response is relayed as is and never logged here.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid distribution batch id")
  const q = parseItemListQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list distribution items", (c, m) =>
    c.listDistributionItems({ id, status: q.status, limit: q.limit, cursor: q.cursor }, m)
  )
}
