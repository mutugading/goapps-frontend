// GET /api/v1/payroll/reports/export?kind=reco|bank|overtime|salary-recon&yymm=&division=&transferDate=YYYY-MM-DD
//   &dept= (overtime, optional) &yymmBefore=YYYYMM (salary-recon, required, < yymm) (T030d2, T073)
//   kind=payslip|pph-monthly|pph-dec-settle &nik= (optional, max 15 alphanumerics: one PDF; empty: zip of the division) (T107, T112, D-93)
//   kind=gl (GL journal xlsx, always a PREVIEW export; nik is not accepted: 400) (T120, D-95)
//   kind=gl-csv (the same journal as the Orion import CSV, 13 columns; same rules as gl) (T123, D-96)
//   kind=pph-annual &nik= (optional: one PPHSLIP01 PDF; empty: the division workbook xlsx) (T107, T112, D-93 (4))
//   kind=a1 &nik= (optional: one 1721-A1 PDF; empty: the company recap xlsx) and kind=a1-pdf &nik= (optional: one PDF; empty: zip of the
//     division); yymm = the December period of the year. Output is labelled DRAFT until Tax signs off (T230, D-124 (4), D-126 (6))
//   kind=bank &format=json: JSON { fileName, contentType, fileBase64, rowCount, skippedCount, skippedNoHead, rejected: [{nik,name,reason}] }
//     instead of the download; `rejected` never carries an account number or amount (T215, D-120, D-117). Without format the download stays.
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
  "pph-monthly": ReportKind.REPORT_KIND_PPH_MONTHLY,
  "pph-dec-settle": ReportKind.REPORT_KIND_PPH_DEC_SETTLE,
  gl: ReportKind.REPORT_KIND_GL,
  "gl-csv": ReportKind.REPORT_KIND_GL_CSV,
  a1: ReportKind.REPORT_KIND_A1,
  "a1-pdf": ReportKind.REPORT_KIND_A1_PDF,
}
// Kinds that take an optional nik (D-92 (2), D-93 (4)); the others ignore it.
const NIK_KINDS = new Set<ReportKind>([
  ReportKind.REPORT_KIND_PAYSLIP,
  ReportKind.REPORT_KIND_PPH_MONTHLY,
  ReportKind.REPORT_KIND_PPH_DEC_SETTLE,
  ReportKind.REPORT_KIND_PPH_ANNUAL,
  ReportKind.REPORT_KIND_A1,
  ReportKind.REPORT_KIND_A1_PDF,
])

/** Content-Type from the extension of the server's file_name; anything else is the xlsx workbook. */
function contentTypeFor(fileName: string): string {
  const lower = fileName.toLowerCase()
  if (lower.endsWith(".pdf")) return "application/pdf"
  if (lower.endsWith(".zip")) return "application/zip"
  if (lower.endsWith(".csv")) return "text/csv; charset=utf-8"
  return XLSX
}

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams
  const kindStr = qStr(sp, "kind").toLowerCase()
  const kind = Object.hasOwn(KINDS, kindStr) ? KINDS[kindStr] : undefined
  if (kind === undefined) return badRequest("kind must be reco, bank, overtime, salary-recon, payslip, pph-annual, pph-monthly, pph-dec-settle, gl, gl-csv, a1 or a1-pdf")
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
  // Empty = the whole division (zip, or the xlsx for pph-annual); set = one PDF. Checked here so a bad value never reaches gRPC (T107, T112).
  const nik = NIK_KINDS.has(kind) ? qStr(sp, "nik").trim() : ""
  // The GL journal is per division, never per employee: a nik is refused instead of silently ignored (T120, D-95 (3)).
  if ((kind === ReportKind.REPORT_KIND_GL || kind === ReportKind.REPORT_KIND_GL_CSV) && qStr(sp, "nik").trim() !== "") {
    return badRequest(`nik is not accepted for ${kindStr}`)
  }
  if (nik !== "" && !NIK_RE.test(nik)) return badRequest("nik must be at most 15 letters or digits")

  // Only BANK has a JSON form (D-120 (1)); for other kinds the param is ignored so their download is unchanged.
  const bankJson = kind === ReportKind.REPORT_KIND_BANK && qStr(sp, "format").toLowerCase() === "json"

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
    const fallbackExt = kind === ReportKind.REPORT_KIND_PAYSLIP || kind === ReportKind.REPORT_KIND_PPH_MONTHLY || kind === ReportKind.REPORT_KIND_PPH_DEC_SETTLE
      ? (nik ? "pdf" : "zip")
      : kind === ReportKind.REPORT_KIND_A1_PDF ? (nik ? "pdf" : "zip")
      : (kind === ReportKind.REPORT_KIND_PPH_ANNUAL || kind === ReportKind.REPORT_KIND_A1) && nik ? "pdf" : "xlsx"
    const fileName = (res.fileName || `${kindStr.replaceAll("-", "_")}_${division}_${yymm}.${fallbackExt}`).replace(/["\r\n\\]/g, "_")
    if (bankJson) {
      return NextResponse.json({
        fileName,
        contentType: contentTypeFor(fileName),
        fileBase64: Buffer.from(res.fileContent).toString("base64"),
        rowCount: res.rowCount,
        skippedCount: res.skippedCount,
        skippedNoHead: res.skippedNoHeadCount,
        // Same order as the backend (by NIK); deliberately copies only these three fields (D-117 (1)).
        rejected: (res.bankRejected ?? []).map((r) => ({ nik: r.nik, name: r.name, reason: r.reason })),
      })
    }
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
