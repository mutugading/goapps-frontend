import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../_lib/proxy"
import { bPattern, bStr, firstError, readBody } from "../../../_lib/gl-query"
import { HOLIDAY_DATE_RE, HOLIDAY_STATUSES } from "../../../_lib/calendar-query"

type RouteContext = { params: Promise<{ id: string }> }

// PUT /api/v1/payroll/calendar/holidays/{id} (T208, D-116 (1)): replace date, descr and status of one holiday
// (payroll.master.company.update). The company is not editable.
export async function PUT(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid holiday id")
  const b = await readBody(request)
  const date = bPattern(b, "date", HOLIDAY_DATE_RE, "must be YYYY-MM-DD")
  const descr = bStr(b, "descr", 0, 100)
  const status = bStr(b, "status", 0, 7, HOLIDAY_STATUSES)
  const err = firstError(date.error, descr.error, status.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to update holiday", (c, m) =>
    c.updateHoliday({ id, date: date.value, descr: descr.value, status: status.value }, m)
  )
}

// DELETE /api/v1/payroll/calendar/holidays/{id} (T208, D-116 (1)): physical delete (payroll.master.company.update).
export async function DELETE(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid holiday id")
  return payrollProxy(request, "Failed to delete holiday", (c, m) => c.deleteHoliday({ id }, m))
}
