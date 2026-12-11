// GET /api/v1/payroll/reports/export?kind=reco|bank|overtime|salary-recon&yymm=&division=&transferDate=YYYY-MM-DD
//   &dept= (overtime, optional) &yymmBefore=YYYYMM (salary-recon, required, < yymm) (T030d2, T073)
//   kind=payslip &nik= (optional, max 15 alphanumerics: one PDF; empty: zip of the division) | kind=pph-annual (T107, D-92)
// Relays the bytes of ExportReport (T030d) as a download; Content-Disposition and Content-Type come from file_name.
// Permission checks (report.data.view + salary.amount.view) are enforced by the backend.

import { NextRequest, NextResponse } from "next/server"
import { getPayrollClient, createMetadataFromRequest, isGrpcError, handleGrpcError } from "@/lib/grpc"
import { ReportKind } from "@/types/generated/payroll/v1/report"
import { badRequest, baseHttpStatus, qInt, qStr } from "../../_lib/proxy"

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
const NIK_RE = /^[0-9A-Za-z]{1,15}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const YYMM_RE = /^\d{4}(0[1-9]|1[0-2])$/
const KINDS: Record<string, ReportKind> = {
  reco: ReportKind.REPORT_KIND_RECO,
  bank: ReportKind.REPORT_KIND_BANK,
  overtime: ReportKind.REPORT_KIND_OVERTIME,
  "salary-recon": ReportKind.REPORT_KIND_SALARY_RECON,
  payslip: ReportKind.REPORT_KIND_PAYSLIP,
  "pph-annual": ReportKind.REPORT_KIND_PPH_ANNUAL,
}

/** Content-Type from the extension of the server's file_name; anything else is the xlsx workbook. */
function contentTypeFor(fileName: string): string {
  const lower = fileName.toLowerCase()
  if (lower.endsWith(".pdf")) return "application/pdf"
  if (lower.endsWith(".zip")) return "application/zip"
  return XLSX
}

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams
  const kindStr = qStr(sp, "kind").toLowerCase()
  const kind = Object.hasOwn(KINDS, kindStr) ? KINDS[kindStr] : undefined
  if (kind === undefined) return badRequest("kind must be reco, bank, overtime, salary-recon, payslip or pph-annual")
  const yymm = qInt(sp, "yymm")
  const division = qStr(sp, "division")
  if (!yymm || !division) return badRequest("yymm and division are required")
  const transferDate = qStr(sp, "transferDate", "transfer_date")
  if (kind === ReportKind.REPORT_KIND_BANK && !DATE_RE.test(transferDate)) {
    return badRequest("transferDate (YYYY-MM-DD) is required for bank")
  }
  const dept = kind === ReportKind.REPORT_KIND_OVERTIME ? qStr(sp, "dept").trim() : ""
  if (dept.length > 30) return badRequest("dept must be at most 30 characters")
  let yymmBefore = 0
  if (kind === ReportKind.REPORT_KIND_SALARY_RECON) {
    const raw = qStr(sp, "yymmBefore", "yymm_before")
    if (!YYMM_RE.test(raw)) return badRequest("yymmBefore (YYYYMM, 6 digits) is required for salary-recon")
    yymmBefore = Number(raw)
    if (yymmBefore >= yymm) return badRequest("yymmBefore must be earlier than yymm")
  }
  // Empty = the whole division as a zip; set = one PDF. Checked here so a bad value never reaches gRPC (T107).
  const nik = kind === ReportKind.REPORT_KIND_PAYSLIP ? qStr(sp, "nik").trim() : ""
  if (nik !== "" && !NIK_RE.test(nik)) return badRequest("nik must be at most 15 letters or digits")

  try {
    const res = await getPayrollClient().exportReport(
      {
        yymm,
        division,
        kind,
        transferDate: kind === ReportKind.REPORT_KIND_BANK ? transferDate : "",
        yymmBefore,
        dept,
        nik,
      },
      createMetadataFromRequest(request)
    )
    // Relay the backend status (e.g. 404 "tidak ada run ACTIVE" for a LEGACY-only period), not a blanket 400 (T030f).
    if (!res.base?.isSuccess) return NextResponse.json({ base: res.base }, { status: baseHttpStatus(res) })
    const fileName = (res.fileName || `${kindStr.replace("-", "_")}_${division}_${yymm}.${kind === ReportKind.REPORT_KIND_PAYSLIP ? (nik ? "pdf" : "zip") : "xlsx"}`).replace(/["\r\n\\]/g, "_")
    return new NextResponse(Buffer.from(res.fileContent), {
      headers: {
        "Content-Type": contentTypeFor(fileName),
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Row-Count": String(res.rowCount),
        "X-Skipped-Count": String(res.skippedCount),
        // NIKs with detail lines but no head row, left out of the file (D-70); a count only.
        "X-Skipped-No-Head-Count": String(res.skippedNoHeadCount),
      },
    })
  } catch (error) {
    if (isGrpcError(error)) return handleGrpcError(error)
    console.error("Failed to export payroll report", error)
    return NextResponse.json(
      { base: { isSuccess: false, statusCode: "500", message: "Failed to export payroll report", validationErrors: [] } },
      { status: 500 }
    )
  }
}
