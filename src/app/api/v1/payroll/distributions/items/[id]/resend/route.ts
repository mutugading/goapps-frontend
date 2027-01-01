import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../../_lib/proxy"
import { bBool, bStr, DIST_REASON_MAX, DIST_REASON_MIN, firstError, idempotencyKey, readBody } from "../../../_write"

type RouteContext = { params: Promise<{ id: string }> }

// POST /api/v1/payroll/distributions/items/{id}/resend (T225, D-123 (4)(5)). body {reason, allowDuplicateEmail?}.
// Queues a NEW item for the NIK of item {id} with the employee's current address (`newItemId`); the original item
// keeps its history. allowDuplicateEmail is required to resend an item EXCLUDED for a shared address.
export async function POST(request: NextRequest, context: RouteContext) {
  const itemId = pathInt((await context.params).id)
  if (!itemId) return badRequest("Invalid distribution item id")
  const key = idempotencyKey(request, false)
  const b = await readBody(request)
  const reason = bStr(b, "reason", DIST_REASON_MIN, DIST_REASON_MAX)
  const allowDuplicateEmail = bBool(b, "allowDuplicateEmail")
  const err = firstError(key.error, reason.error, allowDuplicateEmail.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to resend distribution item", (c, m) => {
    if (key.value) m.set("idempotency-key", key.value)
    return c.resendDistributionItem({ itemId, reason: reason.value, allowDuplicateEmail: allowDuplicateEmail.value }, m)
  })
}
