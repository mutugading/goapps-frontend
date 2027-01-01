import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import {
  bBool, bInt, bStr, firstError, GL_CHANGE_LINE_KINDS, GL_DRCR, GL_JOURNAL_TYPES, GL_MAX_COMPANY_ID, GL_MAX_WRITE_YYMM, GL_MAX_YYMM,
  GL_MIN_YYMM, GL_REASON_MAX, intInRange, maxLen, oneOf, pageParams, readBody,
} from "../../_lib/gl-query"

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

// POST /api/v1/payroll/gl/setups (T135, D-98 (1); T256). body mirrors CreateGLSetupRequest (camelCase). Since D-133 (3) this
// only proposes a PENDING change that another user approves (4-eyes): reason is required, validTo must be 0 and lineKind
// COMPONENT or PAYABLE. Authorization, overlap (CONFLICT), period and FINAL-export guards are the backend's; the body is not logged.
export async function POST(request: NextRequest) {
  const b = await readBody(request)
  const companyId = bInt(b, "companyId", 1, GL_MAX_COMPANY_ID)
  const division = bStr(b, "division", 1, 30)
  const journalType = bStr(b, "journalType", 1, 5, GL_JOURNAL_TYPES)
  const glGroup = bStr(b, "glGroup", 1, 50)
  const costGroup = bStr(b, "costGroup", 0, 15)
  const componentSysid = bInt(b, "componentSysid", 0, Number.MAX_SAFE_INTEGER)
  const lineKind = bStr(b, "lineKind", 1, 20, GL_CHANGE_LINE_KINDS)
  const accountMain = bStr(b, "accountMain", 1, 20)
  const accountSub = bStr(b, "accountSub", 0, 20)
  const subFromEmployee = bBool(b, "subFromEmployee")
  const drcr = bStr(b, "drcr", 1, 1, GL_DRCR)
  const description = bStr(b, "description", 0, 200)
  const validFrom = bInt(b, "validFrom", GL_MIN_YYMM, GL_MAX_WRITE_YYMM)
  const validTo = bInt(b, "validTo", 0, 0)
  const reason = bStr(b, "reason", 1, GL_REASON_MAX)
  const err = firstError(
    companyId.error, division.error, journalType.error, glGroup.error, costGroup.error, componentSysid.error, lineKind.error,
    accountMain.error, accountSub.error, subFromEmployee.error, drcr.error, description.error, validFrom.error, validTo.error, reason.error
  )
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to create GL setup", (c, m) =>
    c.createGLSetup(
      {
        companyId: companyId.value,
        division: division.value,
        journalType: journalType.value,
        glGroup: glGroup.value,
        costGroup: costGroup.value,
        componentSysid: componentSysid.value,
        lineKind: lineKind.value,
        accountMain: accountMain.value,
        accountSub: accountSub.value,
        subFromEmployee: subFromEmployee.value,
        drcr: drcr.value,
        description: description.value,
        validFrom: validFrom.value,
        validTo: validTo.value,
        reason: reason.value,
      },
      m
    )
  )
}
