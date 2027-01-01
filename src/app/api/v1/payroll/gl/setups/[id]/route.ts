import { NextRequest } from "next/server"
import { badRequest, payrollProxy, pathInt } from "../../../_lib/proxy"
import { bBool, bInt, bStr, firstError, GL_DRCR, GL_MAX_WRITE_YYMM, GL_REASON_MAX, readBody } from "../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string }> }

// PUT /api/v1/payroll/gl/setups/{id} (T135, D-98 (3); T256). Proposes new mutable fields (accountMain, accountSub,
// subFromEmployee, drcr, description) from effectiveYymm (0 = the row's valid_from); another user approves. reason is required.
export async function PUT(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid GL setup id")
  const b = await readBody(request)
  const accountMain = bStr(b, "accountMain", 1, 20)
  const accountSub = bStr(b, "accountSub", 0, 20)
  const subFromEmployee = bBool(b, "subFromEmployee")
  const drcr = bStr(b, "drcr", 1, 1, GL_DRCR)
  const description = bStr(b, "description", 0, 200)
  const effectiveYymm = bInt(b, "effectiveYymm", 0, GL_MAX_WRITE_YYMM)
  const reason = bStr(b, "reason", 1, GL_REASON_MAX)
  const err = firstError(
    accountMain.error, accountSub.error, subFromEmployee.error, drcr.error, description.error, effectiveYymm.error, reason.error
  )
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to update GL setup", (c, m) =>
    c.updateGLSetup(
      {
        id,
        accountMain: accountMain.value,
        accountSub: accountSub.value,
        subFromEmployee: subFromEmployee.value,
        drcr: drcr.value,
        description: description.value,
        effectiveYymm: effectiveYymm.value,
        reason: reason.value,
      },
      m
    )
  )
}
