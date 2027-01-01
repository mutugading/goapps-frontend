import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../_lib/proxy"
import { bStr, DIST_REASON_MAX, DIST_REASON_MIN, firstError, idempotencyKey, readBody } from "../../_write"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/distributions/{id}/cancel (T225, D-123 (4)(5)). body {reason} (5..500, audited). Ends the batch
// (CANCELLED); items already SENT keep their history. A batch outside the caller's scope is NOT_FOUND (404).
export async function POST(request: NextRequest, context: RouteContext) {
  const batchId = pathInt((await context.params).id)
  if (!batchId) return badRequest("Invalid distribution batch id")
  const key = idempotencyKey(request, false)
  const reason = bStr(await readBody(request), "reason", DIST_REASON_MIN, DIST_REASON_MAX)
  const err = firstError(key.error, reason.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to cancel distribution batch", (c, m) => {
    if (key.value) m.set("idempotency-key", key.value)
    return c.cancelDistribution({ batchId, reason: reason.value }, m)
  })
}
