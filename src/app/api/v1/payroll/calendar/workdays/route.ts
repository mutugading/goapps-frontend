import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, GL_MAX_COMPANY_ID, intInRange, maxLen } from "../../_lib/gl-query"

// GET /api/v1/payroll/calendar/workdays?companyId=&yymm=&division= (T208, D-116 (2)): preview of the work days a run of
// (company, yymm, division) would use, with its source (payroll.master.company.view + scope on the division). Relayed as is.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", 190001, 999912)
  const division = maxLen(sp, "division", undefined, 30)
  const required = division.value.trim() === "" ? "division is required" : null
  const err = firstError(company.error, yymm.error, division.error, required)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to get work days", (c, m) =>
    c.getWorkdays({ companyId: company.value, yymm: yymm.value, division: division.value.trim() }, m)
  )
}
