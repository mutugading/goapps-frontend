import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { DIST_MAX_COMPANY_ID, DIST_MAX_YYMM, DIST_MIN_PRECHECK_YYMM, parseBatchListQuery } from "../_lib/distribution-query"
import { bBool, bInt, bStr, firstError, idempotencyKey, readBody } from "./_write"

// GET /api/v1/payroll/distributions?companyId=&division=&docType=&yymm=&status=&limit=&cursor= (T141, D-99 (5)).
// Slip-mail batches, newest first. Relayed as is; the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseBatchListQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list distribution batches", (c, m) => c.listDistributionBatches(q.request, m))
}

// POST /api/v1/payroll/distributions (T225, D-123 (2)(4)). body {companyId, division, yymm, allowDuplicateEmail?, scheduledAt?}.
// Queues a SLIP_GAJI batch for an APPROVED/CLOSED period (nothing is sent here: the mailer CronJob sends). The
// `Idempotency-Key` header is required and forwarded as gRPC metadata (D-19). The response carries NIK lists: relayed
// as is, never logged.
export async function POST(request: NextRequest) {
  const key = idempotencyKey(request, true)
  const b = await readBody(request)
  const companyId = bInt(b, "companyId", 1, DIST_MAX_COMPANY_ID)
  const division = bStr(b, "division", 1, 30)
  const yymm = bInt(b, "yymm", DIST_MIN_PRECHECK_YYMM, DIST_MAX_YYMM)
  const allowDuplicateEmail = bBool(b, "allowDuplicateEmail")
  const scheduledAt = bStr(b, "scheduledAt", 0, 40)
  const err = firstError(key.error, companyId.error, division.error, yymm.error, allowDuplicateEmail.error, scheduledAt.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to create distribution batch", (c, m) => {
    m.set("idempotency-key", key.value)
    return c.createDistribution(
      {
        companyId: companyId.value,
        division: division.value,
        yymm: yymm.value,
        allowDuplicateEmail: allowDuplicateEmail.value,
        scheduledAt: scheduledAt.value,
      },
      m
    )
  })
}
