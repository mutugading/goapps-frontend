import { NextRequest } from "next/server"
import { badRequest, payrollProxy } from "../../_lib/proxy"
import { bInt, bStr, firstError, GL_MAX_COMPANY_ID, intInRange, maxLen, pageParams, readBody } from "../../_lib/gl-query"

// GET /api/v1/payroll/gl/group-maps?companyId=&division=&limit=&cursor= (T128, D-97 (5)).
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const division = maxLen(sp, "division", undefined, 30)
  const page = pageParams(sp)
  const err = firstError(company.error, division.error, page.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to list GL group maps", (c, m) =>
    c.listGLGroupMaps({ companyId: company.value, division: division.value.trim(), limit: page.limit, cursor: page.cursor }, m)
  )
}

// PUT /api/v1/payroll/gl/group-maps (T135, D-98 (4), D-100). Upsert on (companyId, division, level, deptCode);
// empty/absent deptCode = the all-departments row.
export async function PUT(request: NextRequest) {
  const b = await readBody(request)
  const companyId = bInt(b, "companyId", 1, GL_MAX_COMPANY_ID)
  const division = bStr(b, "division", 1, 30)
  const level = bStr(b, "level", 1, 50)
  const glGroup = bStr(b, "glGroup", 1, 50)
  const deptCode = bStr(b, "deptCode", 0, 10)
  const err = firstError(companyId.error, division.error, level.error, glGroup.error, deptCode.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to save GL group map", (c, m) =>
    c.putGLGroupMap(
      { companyId: companyId.value, division: division.value, level: level.value, glGroup: glGroup.value, deptCode: deptCode.value },
      m
    )
  )
}

// DELETE /api/v1/payroll/gl/group-maps?companyId=&division=&level=&deptCode= (T135, D-98 (4), D-100). Deletes exactly the
// row addressed by the key; an empty/absent deptCode addresses the all-departments row and never touches a per-dept row.
export async function DELETE(request: NextRequest) {
  const sp = request.nextUrl.searchParams
  const company = intInRange(sp, "companyId", "company_id", 1, GL_MAX_COMPANY_ID)
  const division = maxLen(sp, "division", undefined, 30)
  const level = maxLen(sp, "level", undefined, 50)
  const deptCode = maxLen(sp, "deptCode", "dept_code", 10)
  const required =
    division.value.trim() === "" ? "division is required" : level.value.trim() === "" ? "level is required" : null
  const err = firstError(company.error, division.error, level.error, deptCode.error, required)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to delete GL group map", (c, m) =>
    c.deleteGLGroupMap(
      { companyId: company.value, division: division.value.trim(), level: level.value.trim(), deptCode: deptCode.value.trim() },
      m
    )
  )
}
