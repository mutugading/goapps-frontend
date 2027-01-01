import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, GL_CHANGE_STATUSES, GL_MAX_COMPANY_ID, intInRange, maxLen, oneOf } from "../../_lib/gl-query"

// GET /api/v1/payroll/gl/setup-changes?companyId=&division=&status= (T256, D-133 (3)): GL setup changes of one
// company/division by status (empty = PENDING), oldest first. Scope and permissions are the backend's.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const division = maxLen(sp, "division", undefined, 30)
  const status = oneOf(sp, "status", undefined, GL_CHANGE_STATUSES)
  const missing = division.error === null && division.value.trim() === "" ? "division is required" : null
  const err = firstError(company.error, division.error, missing, status.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list GL setup changes", (c, m) =>
    c.listGLSetupChanges({ companyId: company.value, division: division.value.trim(), status: status.value }, m)
  )
}
