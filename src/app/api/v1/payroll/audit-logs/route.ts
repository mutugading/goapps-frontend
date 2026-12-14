import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../_lib/proxy"
import { parseAuditLogsQuery } from "../_lib/audit-query"

// GET /api/v1/payroll/audit-logs (T158, D-104 (3)): audit log entries of one company, newest id first (permission payroll.audit.log.view; amounts masked by the backend). Read only; relayed as is, the response is never logged here.
export async function GET(request: NextRequest) {
  const q = parseAuditLogsQuery(request.nextUrl.searchParams)
  if (q.error) return badRequest(q.error)
  return payrollProxy(request, "Failed to list audit logs", (c, m) => c.listAuditLogs(q.request, m))
}
