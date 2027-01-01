import { NextRequest } from "next/server"
import { badRequest, payrollProxy, qStr } from "../../_lib/proxy"
import { firstError, GL_MAX_COMPANY_ID, GL_MAX_YYMM, intInRange } from "../../_lib/gl-query"

// GET /api/v1/payroll/gl/preview?companyId=&yymm=&division= (T128, D-97): journal preview as JSON.
// The response carries nominals and NIK problems: it is relayed as is and never logged here.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", 190001, GL_MAX_YYMM)
  const division = qStr(sp, "division").trim()
  const err = firstError(company.error, yymm.error, division === "" || division.length > 30 ? "division is required (max 30 characters)" : null)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to preview GL journal", (c, m) =>
    c.previewGLJournal({ companyId: company.value, yymm: yymm.value, division }, m)
  )
}
