import { NextRequest } from "next/server"
import { badRequest, pathInt, payrollProxy } from "../../../_lib/proxy"

type RouteContext = { params: Promise<{ id: string }> }

const MAX_COMPANY_ID = 32767

// GET /api/v1/payroll/companies/{id}/report-divisions (T217, D-121 (4)): bank report text rows of one company,
// limited by the backend to the caller's division scope (payroll.master.company.view).
export async function GET(request: NextRequest, context: RouteContext) {
  const companyId = pathInt((await context.params).id)
  if (companyId === undefined || companyId > MAX_COMPANY_ID) return badRequest("company id must be an integer between 1 and 32767")
  return payrollProxy(request, "Failed to list report divisions", (c, m) => c.listReportDivisions({ companyId }, m))
}
