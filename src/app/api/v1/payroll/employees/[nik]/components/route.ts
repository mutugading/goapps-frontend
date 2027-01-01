import { NextRequest } from "next/server"
import { badRequest, payrollProxy, qInt, qStr } from "../../../_lib/proxy"

type RouteContext = { params: Promise<{ nik: string }> }

// GET /api/v1/payroll/employees/{nik}/components?companyId=&division= (T113, D-94 (1)(4)).
// Components attached to the employee (pyr_employee_component); an ambiguous NIK needs `division`.
export async function GET(request: NextRequest, context: RouteContext) {
  const nik = decodeURIComponent((await context.params).nik).trim()
  if (!nik) return badRequest("NIK is required")
  const sp = request.nextUrl.searchParams
  const companyId = qInt(sp, "companyId", 0, "company_id")
  if (!Number.isInteger(companyId) || companyId < 0) return badRequest("companyId must be a non-negative integer")
  return payrollProxy(request, "Failed to get employee components", (c, m) =>
    c.getEmployeeComponents({ nik, companyId, division: qStr(sp, "division") }, m)
  )
}
