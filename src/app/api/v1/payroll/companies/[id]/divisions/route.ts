import { NextRequest } from "next/server"
import { badRequest, pathInt, payrollProxy } from "../../../_lib/proxy"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/payroll/companies/{id}/divisions (T113, D-94 (1)).
export async function GET(request: NextRequest, context: RouteContext) {
  const companyId = pathInt((await context.params).id)
  if (companyId === undefined) return badRequest("company id must be a positive integer")
  return payrollProxy(request, "Failed to list company divisions", (c, m) => c.listDivisions({ companyId }, m))
}
