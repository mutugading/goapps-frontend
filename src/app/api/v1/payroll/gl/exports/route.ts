import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, GL_MAX_COMPANY_ID, GL_MAX_YYMM, intInRange, maxLen, oneOf, pageParams } from "../../_lib/gl-query"

const STATUSES = ["", "PREVIEW", "FINAL", "VOID"] as const

// GET /api/v1/payroll/gl/exports?companyId=&division=&yymm=&status=&limit=&cursor= (T128, D-97 (5)).
// companyId 0 = every company in the caller's scope.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 0, GL_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", 0, GL_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const status = oneOf(sp, "status", undefined, STATUSES)
  const page = pageParams(sp)
  const err = firstError(company.error, yymm.error, division.error, status.error, page.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list GL exports", (c, m) =>
    c.listGLExports(
      { companyId: company.value, division: division.value.trim(), yymm: yymm.value, status: status.value, limit: page.limit, cursor: page.cursor },
      m
    )
  )
}
