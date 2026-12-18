import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { bInt, bPattern, bStr, firstError, GL_MAX_COMPANY_ID, intInRange, readBody } from "../../_lib/gl-query"
import { HOLIDAY_DATE_RE, HOLIDAY_STATUSES } from "../../_lib/calendar-query"

// GET /api/v1/payroll/calendar/holidays?companyId=&year= (T208, D-116 (1)): the holidays of one company in one calendar year,
// ascending by date, no paging (payroll.master.company.view). Relayed as the backend sent it.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const year = intInRange(sp, "year", "year", 1900, 9999)
  const err = firstError(company.error, year.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list holidays", (c, m) => c.listHolidays({ companyId: company.value, year: year.value }, m))
}

// POST /api/v1/payroll/calendar/holidays (T208, D-116 (1)): add one holiday (payroll.master.company.update). A date already in the
// company is CONFLICT, a date inside an APPROVED/CLOSED period is PERIOD_CLOSED: both come back as the backend sent them.
export async function POST(request: NextRequest) {
  const b = await readBody(request)
  const companyId = bInt(b, "companyId", 1, GL_MAX_COMPANY_ID)
  const date = bPattern(b, "date", HOLIDAY_DATE_RE, "must be YYYY-MM-DD")
  const descr = bStr(b, "descr", 0, 100)
  const status = bStr(b, "status", 0, 7, HOLIDAY_STATUSES)
  const err = firstError(companyId.error, date.error, descr.error, status.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to create holiday", (c, m) =>
    c.createHoliday({ companyId: companyId.value, date: date.value, descr: descr.value, status: status.value }, m)
  )
}
