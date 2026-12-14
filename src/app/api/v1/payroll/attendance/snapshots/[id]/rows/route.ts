import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { parseSnapshotRowsQuery } from "../../../../_lib/attendance-query"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/attendance/snapshots/{id}/rows?kind=&nik=&limit=&cursor= (T151, D-103 (4)). Rows carry NIK and
// name; the response is relayed as is and never logged here.
export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid attendance snapshot id")
  const q = parseSnapshotRowsQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list attendance snapshot rows", (c, m) =>
    c.listAttSnapshotRows({ id, ...q.request }, m)
  )
}
