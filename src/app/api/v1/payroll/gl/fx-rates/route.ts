import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { bPattern, bStr, firstError, FX_RATE_RE, GL_RATE_TYPES_W, matches, oneOf, pageParams, readBody } from "../../_lib/gl-query"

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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const CCY_RE = /^[A-Z]{3}$/

// PUT /api/v1/payroll/gl/fx-rates (T135, D-98 (5), D-101). Insert or replace one rate. `rate` must be a decimal STRING
// (at most 12 integer and 12 fraction digits, no exponent); a JSON number is rejected so no float ever reaches the backend.
// Whether it is > 0 and the BOOK-FINAL guard are the backend's.
export async function PUT(request: NextRequest) {
  const b = await readBody(request)
  const rateDate = bPattern(b, "rateDate", DATE_RE, "must be YYYY-MM-DD")
  const fromCcy = bPattern(b, "fromCcy", CCY_RE, "must be a 3-letter uppercase currency code")
  const toCcy = bPattern(b, "toCcy", CCY_RE, "must be a 3-letter uppercase currency code")
  const rateType = bStr(b, "rateType", 1, 4, GL_RATE_TYPES_W)
  const rate = bPattern(b, "rate", FX_RATE_RE, "must be a decimal string with at most 12 integer and 12 fraction digits")
  const source = bStr(b, "source", 1, 30)
  const err = firstError(rateDate.error, fromCcy.error, toCcy.error, rateType.error, rate.error, source.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to save FX rate", (c, m) =>
    c.upsertFxRate(
      {
        rateDate: rateDate.value,
        fromCcy: fromCcy.value,
        toCcy: toCcy.value,
        rateType: rateType.value,
        rate: rate.value,
        source: source.value,
      },
      m
    )
  )
}
