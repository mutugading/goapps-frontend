import { NextRequest } from "next/server"
import { payrollProxy } from "../_lib/proxy"

// GET /api/v1/payroll/companies (T113, D-94 (1)).
export async function GET(request: NextRequest) {
  return payrollProxy(request, "Failed to list payroll companies", (c, m) => c.listCompanies({}, m))
}
