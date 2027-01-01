import { NextRequest } from "next/server"
import { badRequest, pathInt, payrollProxy } from "../../../../_lib/proxy"
import { bStr, firstError, readBody } from "../../../../_lib/gl-query"

type RouteContext = { params: Promise<{ id: string; division: string }> }

const MAX_COMPANY_ID = 32767

// PUT /api/v1/payroll/companies/{id}/report-divisions/{division} (T217, D-121 (4)): create or replace the bank report text of one
// (company, division) (payroll.master.company.update). Mirrors report_division.proto: every text is required, 1..100 characters
// (escrow account 1..40). The backend still decides the division scope and refuses control characters.
export async function PUT(request: NextRequest, context: RouteContext) {
  const params = await context.params
  const companyId = pathInt(params.id)
  if (companyId === undefined || companyId > MAX_COMPANY_ID) return badRequest("company id must be an integer between 1 and 32767")
  const division = params.division.trim()
  if (division.length < 1 || division.length > 30) return badRequest("division must be 1 to 30 characters")
  const b = await readBody(request)
  const bankBranch = bStr(b, "bankBranch", 1, 100)
  const escrowAccount = bStr(b, "escrowAccount", 1, 40)
  const signer1Name = bStr(b, "signer1Name", 1, 100)
  const signer1Title = bStr(b, "signer1Title", 1, 100)
  const signer2Name = bStr(b, "signer2Name", 1, 100)
  const signer2Title = bStr(b, "signer2Title", 1, 100)
  const err = firstError(bankBranch.error, escrowAccount.error, signer1Name.error, signer1Title.error, signer2Name.error, signer2Title.error)
  if (err) return badRequest(err)
  return payrollProxy(request, "Failed to save report division", (c, m) =>
    c.upsertReportDivision(
      {
        companyId,
        division,
        bankBranch: bankBranch.value,
        escrowAccount: escrowAccount.value,
        signer1Name: signer1Name.value,
        signer1Title: signer1Title.value,
        signer2Name: signer2Name.value,
        signer2Title: signer2Title.value,
      },
      m
    )
  )
}
