import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { isRunRequestId } from "../_lib/request-id"

/**
 * POST /api/v1/payroll/runs/cancel  body: { requestId } (D-122 (3)).
 * A cancelled run is answered by CreateRun (base.isSuccess=false, statusCode 499), not by this call.
 * The backend decides who may cancel (owner or payroll.run.salary.commit); FAILED_PRECONDITION (PERSIST) → 400 via the gRPC mapping.
 */
export async function POST(request: NextRequest) {
  let body: { requestId?: unknown }
  try {
    body = await request.json()
  } catch {
    return badRequest("Invalid JSON body")
  }
  const requestId = typeof body?.requestId === "string" ? body.requestId.trim() : ""
  if (!isRunRequestId(requestId)) return badRequest("requestId must be a UUID")
  return payrollProxy(request, "Failed to cancel payroll run", (c, m) => c.cancelRun({ requestId }, m))
}
