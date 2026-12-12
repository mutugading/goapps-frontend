import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { firstError, GL_MAX_COMPANY_ID, GL_MAX_YYMM, intInRange, maxLen, oneOf, pageParams } from "../../_lib/gl-query"

const JOURNAL_TYPES = ["", "GAJI", "THR", "BONUS"] as const
const LINE_KINDS = ["", "COMPONENT", "EMPLOYEE_BALANCE", "LOAN_PRINCIPAL", "LOAN_INTEREST", "PAYABLE"] as const

// GET /api/v1/payroll/gl/setups?companyId=&division=&journalType=&glGroup=&lineKind=&yymm=&limit=&cursor= (T128, D-97 (5)).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", 0, GL_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const journalType = oneOf(sp, "journalType", "journal_type", JOURNAL_TYPES)
  const glGroup = maxLen(sp, "glGroup", "gl_group", 50)
  const lineKind = oneOf(sp, "lineKind", "line_kind", LINE_KINDS)
  const page = pageParams(sp)
  const err = firstError(company.error, yymm.error, division.error, journalType.error, glGroup.error, lineKind.error, page.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list GL setups", (c, m) =>
    c.listGLSetups(
      {
        companyId: company.value,
        division: division.value.trim(),
        journalType: journalType.value,
        glGroup: glGroup.value.trim(),
        lineKind: lineKind.value,
        yymm: yymm.value,
        limit: page.limit,
        cursor: page.cursor,
      },
      m
    )
  )
}
