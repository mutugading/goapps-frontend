import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import {
  bBool, bInt, bStr, DIST_MAX_COMPANY_ID, DIST_MAX_YYMM, DIST_MIN_PRECHECK_YYMM, firstError, readBody,
} from "../../_lib/distribution-query"

// POST /api/v1/payroll/distributions/precheck (T141, D-99 (3)). body {companyId, division, yymm, allowDuplicateEmail?}.
// Read-only classification (what `create` would do). The response carries NIK lists: relayed as is, never logged.
export async function POST(request: NextRequest) {
  const b = await readBody(request)
  const companyId = bInt(b, "companyId", 1, DIST_MAX_COMPANY_ID)
  const division = bStr(b, "division", 1, 30)
  const yymm = bInt(b, "yymm", DIST_MIN_PRECHECK_YYMM, DIST_MAX_YYMM)
  const allowDuplicateEmail = bBool(b, "allowDuplicateEmail")
  const err = firstError(companyId.error, division.error, yymm.error, allowDuplicateEmail.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to pre-check distribution", (c, m) =>
    c.precheckDistribution(
      { companyId: companyId.value, division: division.value, yymm: yymm.value, allowDuplicateEmail: allowDuplicateEmail.value },
      m
    )
  )
}
