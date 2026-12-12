import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, GL_MAX_COMPANY_ID, intInRange, maxLen, pageParams } from "../../_lib/gl-query"

// GET /api/v1/payroll/gl/group-maps?companyId=&division=&limit=&cursor= (T128, D-97 (5)).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const division = maxLen(sp, "division", undefined, 30)
  const page = pageParams(sp)
  const err = firstError(company.error, division.error, page.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list GL group maps", (c, m) =>
    c.listGLGroupMaps({ companyId: company.value, division: division.value.trim(), limit: page.limit, cursor: page.cursor }, m)
  )
}
