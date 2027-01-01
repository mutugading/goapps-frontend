import { NextRequest } from "next/server"
import { badRequest, payrollProxy, qInt, qStr } from "../_lib/proxy"

const MAX_LIMIT = 200

// GET /api/v1/payroll/employees?companyId=&division=&stsPayroll=&q=&limit=&cursor= (T113, D-94 (1)).
// Read-only list; masking stays in the backend (D-94 (2)).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const companyId = qInt(sp, "companyId", 0, "company_id")
  const stsPayroll = qInt(sp, "stsPayroll", 0, "sts_payroll")
  const limit = qInt(sp, "limit", 0)
  if (!Number.isInteger(companyId) || companyId < 0) return badRequest("companyId must be a non-negative integer")
  if (!Number.isInteger(stsPayroll) || stsPayroll < 0) return badRequest("stsPayroll must be a non-negative integer")
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_LIMIT) return badRequest(`limit must be between 0 and ${MAX_LIMIT}`)
  return payrollProxy(request, "Failed to list payroll employees", (c, m) =>
    c.listEmployees(
      { companyId, division: qStr(sp, "division"), stsPayroll, q: qStr(sp, "q").trim(), limit, cursor: qStr(sp, "cursor") },
      m
    )
  )
}
