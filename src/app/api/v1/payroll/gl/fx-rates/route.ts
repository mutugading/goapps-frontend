import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, matches, oneOf, pageParams } from "../../_lib/gl-query"

const RATE_TYPES = ["", "TAX", "BOOK", "PAY"] as const

// GET /api/v1/payroll/gl/fx-rates?fromCcy=&toCcy=&rateType=&dateFrom=&dateTo=&limit=&cursor= (T128, D-97 (5)).
// FX rates are global (no company). Rates stay decimal strings.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const fromCcy = matches(sp, "fromCcy", "from_ccy", "ccy")
  const toCcy = matches(sp, "toCcy", "to_ccy", "ccy")
  const rateType = oneOf(sp, "rateType", "rate_type", RATE_TYPES)
  const dateFrom = matches(sp, "dateFrom", "date_from", "date")
  const dateTo = matches(sp, "dateTo", "date_to", "date")
  const page = pageParams(sp)
  const err = firstError(fromCcy.error, toCcy.error, rateType.error, dateFrom.error, dateTo.error, page.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list FX rates", (c, m) =>
    c.listFxRates(
      {
        fromCcy: fromCcy.value,
        toCcy: toCcy.value,
        rateType: rateType.value,
        dateFrom: dateFrom.value,
        dateTo: dateTo.value,
        limit: page.limit,
        cursor: page.cursor,
      },
      m
    )
  )
}
