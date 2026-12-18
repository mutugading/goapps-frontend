// Payroll report export (T030d2): BFF route (bytes + Content-Disposition, validation, error mapping),
// permission/status gating of the period row actions, bank dialog (transfer date).
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

const exportReport = vi.fn()
const download = vi.fn()
const downloadBank = vi.fn()
let perms: string[] = []

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ exportReport }) }
})
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.includes(c) }),
}))
vi.mock("@/hooks/payroll", () => ({
  useExportPayrollReport: () => ({ download, downloadBank, isDownloading: false }),
}))

import { GET as exportRoute } from "@/app/api/v1/payroll/reports/export/route"
import {
  BankExportDialog,
  PeriodsTable,
  ReconExportDialog,
  SlipExportDialog,
  canExportReport,
  isValidSlipNik,
  isValidYymmBefore,
  previousYymm,
} from "@/components/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"
import { ReportKind } from "@/types/generated/payroll/v1/report"
import { exportErrorMessage, exportFallbackExt, exportSuccessMessage, reportExportPath } from "@/hooks/payroll/use-payroll-run"

const BASE = "http://localhost:3000/api/v1/payroll/reports/export"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

const period = (over: Partial<Period>): Period => ({
  yymm: 202701, division: "SOLO", dateFrom: "2026-12-26", dateTo: "2027-01-25", status: "DRAFT",
  activeRunId: 7, approvedBy: "", approvedAt: "", closedBy: "", closedAt: "", reopenReason: "", ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  perms = []
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET /payroll/reports/export", () => {
  it("relays xlsx bytes with Content-Disposition from file_name (bank)", async () => {
    exportReport.mockResolvedValue({
      base: OK, fileContent: new Uint8Array([80, 75, 3, 4]), fileName: "bank_SOLO_202701.xlsx", rowCount: 3, skippedCount: 1,
    })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=bank&yymm=202701&division=SOLO&transferDate=2027-01-26`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_BANK, transferDate: "2027-01-26", yymmBefore: 0, dept: "", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="bank_SOLO_202701.xlsx"')
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml")
    expect(res.headers.get("X-Skipped-Count")).toBe("1")
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([80, 75, 3, 4])
  })

  it("bank with format=json returns the file as base64 plus the rejected list, without account or amount (T215, D-120)", async () => {
    exportReport.mockResolvedValue({
      base: OK, fileContent: new Uint8Array([80, 75, 3, 4]), fileName: "bank_SOLO_202701.xlsx", rowCount: 3, skippedCount: 2, skippedNoHeadCount: 1,
      bankRejected: [
        { nik: "A1", name: "Ani", reason: "rekening kosong", accountNo: "123", amount: "1000" },
        { nik: "B2", name: "Budi", reason: "bank bukan MANDIRI; net <= 0" },
      ],
    })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=bank&yymm=202701&division=SOLO&transferDate=2027-01-26&format=json`))
    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toContain("application/json")
    expect(res.headers.get("Content-Disposition")).toBeNull()
    const body = await res.json()
    expect(body).toEqual({
      fileName: "bank_SOLO_202701.xlsx",
      contentType: expect.stringContaining("spreadsheetml"),
      fileBase64: Buffer.from([80, 75, 3, 4]).toString("base64"),
      rowCount: 3,
      skippedCount: 2,
      skippedNoHead: 1,
      rejected: [
        { nik: "A1", name: "Ani", reason: "rekening kosong" },
        { nik: "B2", name: "Budi", reason: "bank bukan MANDIRI; net <= 0" },
      ],
    })
    expect(JSON.stringify(body)).not.toMatch(/accountNo|amount|123/)
  })

  it("bank with format=json and no rejections returns an empty list", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1]), fileName: "b.xlsx", rowCount: 1, skippedCount: 0, skippedNoHeadCount: 0, bankRejected: [] })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=bank&yymm=202701&division=SOLO&transferDate=2027-01-26&format=json`))
    expect((await res.json()).rejected).toEqual([])
  })

  it("format=json is ignored for other kinds (still the file)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1, 2]), fileName: "reco.xlsx", rowCount: 1, skippedCount: 0, skippedNoHeadCount: 0, bankRejected: [] })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202701&division=SOLO&format=json`))
    expect(res.headers.get("Content-Disposition")).toContain("attachment")
  })

  it("reco ignores transferDate", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1]), fileName: "reco.xlsx", rowCount: 1, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202701&division=SOLO&transferDate=2027-01-26`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_RECO, transferDate: "" })
  })

  it("relays base.statusCode 404 instead of a blanket 400 (T030f)", async () => {
    const base = { isSuccess: false, statusCode: "404", message: "report: tidak ada run ACTIVE", validationErrors: [] }
    exportReport.mockResolvedValue({ base, fileContent: new Uint8Array(), fileName: "", rowCount: 0, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202610&division=SOLO`))
    expect(res.status).toBe(404)
    expect((await res.json()).base.message).toContain("tidak ada run ACTIVE")
  })

  it("falls back to 400 when base.statusCode is not an error status", async () => {
    const base = { isSuccess: false, statusCode: "", message: "x", validationErrors: [] }
    exportReport.mockResolvedValue({ base, fileContent: new Uint8Array(), fileName: "", rowCount: 0, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202610&division=SOLO`))
    expect(res.status).toBe(400)
  })

  it("rejects bad input without calling gRPC", async () => {
    for (const q of [
      "kind=x&yymm=202701&division=SOLO",
      "kind=reco&division=SOLO",
      "kind=bank&yymm=202701&division=SOLO",
      "kind=bank&yymm=202701&division=SOLO&transferDate=26-01-2027",
    ]) {
      expect((await exportRoute(new NextRequest(`${BASE}?${q}`))).status).toBe(400)
    }
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("overtime: forwards the dept filter and ignores yymmBefore/transferDate (T073)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1]), fileName: "overtime_SOLO_202701.xlsx", rowCount: 2, skippedCount: 0 })
    const res = await exportRoute(
      new NextRequest(`${BASE}?kind=overtime&yymm=202701&division=SOLO&dept=%20PRD%20&yymmBefore=202612&transferDate=2027-01-26`)
    )
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_OVERTIME, transferDate: "", yymmBefore: 0, dept: "PRD", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="overtime_SOLO_202701.xlsx"')
    await exportRoute(new NextRequest(`${BASE}?kind=overtime&yymm=202701&division=SOLO`))
    expect(exportReport.mock.calls[1][0]).toMatchObject({ dept: "" })
  })

  it("overtime: rejects a dept longer than 30 characters", async () => {
    const res = await exportRoute(new NextRequest(`${BASE}?kind=overtime&yymm=202701&division=SOLO&dept=${"X".repeat(31)}`))
    expect(res.status).toBe(400)
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("salary-recon: forwards yymmBefore (camel or snake) and drops dept (T073)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1]), fileName: "", rowCount: 1, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=salary-recon&yymm=202701&division=SOLO&yymm_before=202612&dept=PRD`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_SALARY_RECON, transferDate: "", yymmBefore: 202612, dept: "", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="salary_recon_SOLO_202701.xlsx"')
    await exportRoute(new NextRequest(`${BASE}?kind=salary-recon&yymm=202701&division=SOLO&yymmBefore=202512`))
    expect(exportReport.mock.calls[1][0]).toMatchObject({ yymmBefore: 202512 })
  })

  it("salary-recon: rejects a missing or invalid yymmBefore without calling gRPC (T073)", async () => {
    for (const q of [
      "yymm=202701&division=SOLO",
      "yymm=202701&division=SOLO&yymmBefore=",
      "yymm=202701&division=SOLO&yymmBefore=2026",
      "yymm=202701&division=SOLO&yymmBefore=2026123",
      "yymm=202701&division=SOLO&yymmBefore=202613",
      "yymm=202701&division=SOLO&yymmBefore=202600",
      "yymm=202701&division=SOLO&yymmBefore=abcdef",
      "yymm=202701&division=SOLO&yymmBefore=202701",
      "yymm=202701&division=SOLO&yymmBefore=202702",
    ]) {
      expect((await exportRoute(new NextRequest(`${BASE}?kind=salary-recon&${q}`))).status, q).toBe(400)
    }
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("relays 404 and 400 from the backend for the new kinds (T073)", async () => {
    for (const [kind, code, extra] of [["overtime", "404", ""], ["salary-recon", "400", "&yymmBefore=202612"]]) {
      const base = { isSuccess: false, statusCode: code, message: "backend says no", validationErrors: [] }
      exportReport.mockResolvedValue({ base, fileContent: new Uint8Array(), fileName: "", rowCount: 0, skippedCount: 0 })
      const res = await exportRoute(new NextRequest(`${BASE}?kind=${kind}&yymm=202701&division=SOLO${extra}`))
      expect(res.status).toBe(Number(code))
    }
  })

  it("payslip: nik forwards one PDF with application/pdf; no nik is a zip with application/zip (T107)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([37, 80]), fileName: "2701G12345.pdf", rowCount: 1, skippedCount: 0 })
    const one = await exportRoute(new NextRequest(`${BASE}?kind=payslip&yymm=202701&division=SOLO&nik=%20A12345%20&dept=PRD`))
    expect(one.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_PAYSLIP, transferDate: "", yymmBefore: 0, dept: "", nik: "A12345",
    })
    expect(one.headers.get("Content-Type")).toBe("application/pdf")
    expect(one.headers.get("Content-Disposition")).toBe('attachment; filename="2701G12345.pdf"')
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "slip_SOLO_2701.zip", rowCount: 40, skippedCount: 2 })
    const zip = await exportRoute(new NextRequest(`${BASE}?kind=payslip&yymm=202701&division=SOLO`))
    expect(exportReport.mock.calls[1][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_PAYSLIP, nik: "" })
    expect(zip.headers.get("Content-Type")).toBe("application/zip")
    expect(zip.headers.get("X-Skipped-Count")).toBe("2")
  })

  it("payslip: rejects a nik that is too long or not alphanumeric without calling gRPC (T107)", async () => {
    for (const nik of ["1234567890123456", "12%2034", "A-1", "A%3B1"]) {
      const res = await exportRoute(new NextRequest(`${BASE}?kind=payslip&yymm=202701&division=SOLO&nik=${nik}`))
      expect(res.status).toBe(400)
    }
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("nik is ignored outside payslip (T107)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([1]), fileName: "reco.xlsx", rowCount: 1, skippedCount: 0 })
    expect((await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202701&division=SOLO&nik=bad nik!`))).status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toMatchObject({ nik: "" })
  })

  it("gl: relays the xlsx journal with the server file name and sends no nik (T120)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "gl_SOLO_2701.xlsx", rowCount: 12, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=gl&yymm=202701&division=SOLO&transferDate=2027-01-26&dept=PRD`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_GL, transferDate: "", yymmBefore: 0, dept: "", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="gl_SOLO_2701.xlsx"')
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml")
  })

  it("gl: falls back to gl_<division>_<yymm>.xlsx and shows the backend BUSINESS_RULE message as is (T120)", async () => {
    exportReport.mockResolvedValueOnce({ base: OK, fileContent: new Uint8Array([1]), fileName: "", rowCount: 1, skippedCount: 0 })
    const ok = await exportRoute(new NextRequest(`${BASE}?kind=gl&yymm=202701&division=SOLO`))
    expect(ok.headers.get("Content-Disposition")).toBe('attachment; filename="gl_SOLO_202701.xlsx"')
    const base = { isSuccess: false, statusCode: "422", message: "gl: 3 komponen tanpa mapping akun", validationErrors: [] }
    exportReport.mockResolvedValueOnce({ base, fileContent: new Uint8Array(), fileName: "", rowCount: 0, skippedCount: 0 })
    const bad = await exportRoute(new NextRequest(`${BASE}?kind=gl&yymm=202701&division=SOLO`))
    expect(bad.status).toBe(422)
    expect((await bad.json()).base.message).toBe("gl: 3 komponen tanpa mapping akun")
  })

  it("gl: rejects a nik with 400 and never calls gRPC (T120)", async () => {
    const res = await exportRoute(new NextRequest(`${BASE}?kind=gl&yymm=202701&division=SOLO&nik=A12345`))
    expect(res.status).toBe(400)
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("gl-csv: relays the Orion CSV with text/csv and sends no nik (T123)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([83, 111]), fileName: "gl_SOLO_2701.csv", rowCount: 12, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=gl-csv&yymm=202701&division=SOLO&transferDate=2027-01-26&dept=PRD`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_GL_CSV, transferDate: "", yymmBefore: 0, dept: "", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="gl_SOLO_2701.csv"')
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8")
  })

  it("gl-csv: rejects a nik with 400 and never calls gRPC (T123)", async () => {
    const res = await exportRoute(new NextRequest(`${BASE}?kind=gl-csv&yymm=202701&division=SOLO&nik=A12345`))
    expect(res.status).toBe(400)
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("pph-annual: relays the workbook as xlsx without nik (T107)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "pph_annual_SOLO_2027.xlsx", rowCount: 5, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=pph-annual&yymm=202703&division=SOLO`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_PPH_ANNUAL, yymm: 202703, nik: "" })
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml")
  })

  it("pph-monthly and pph-dec-settle: nik = one PDF, no nik = zip, forwards the kind (T112)", async () => {
    const cases: [string, ReportKind][] = [
      ["pph-monthly", ReportKind.REPORT_KIND_PPH_MONTHLY],
      ["pph-dec-settle", ReportKind.REPORT_KIND_PPH_DEC_SETTLE],
    ]
    let n = 0
    for (const [kindStr, kind] of cases) {
      exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([37, 80]), fileName: "2712M12345.pdf", rowCount: 1, skippedCount: 0 })
      const one = await exportRoute(new NextRequest(`${BASE}?kind=${kindStr}&yymm=202712&division=SOLO&nik=%20A12345%20`))
      expect(one.status).toBe(200)
      expect(exportReport.mock.calls[n++][0]).toEqual({
        yymm: 202712, division: "SOLO", kind, transferDate: "", yymmBefore: 0, dept: "", nik: "A12345",
      })
      expect(one.headers.get("Content-Type")).toBe("application/pdf")
      exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "pph_SOLO_202712.zip", rowCount: 40, skippedCount: 3 })
      const zip = await exportRoute(new NextRequest(`${BASE}?kind=${kindStr}&yymm=202712&division=SOLO`))
      expect(exportReport.mock.calls[n++][0]).toMatchObject({ kind, nik: "" })
      expect(zip.headers.get("Content-Type")).toBe("application/zip")
      expect(zip.headers.get("X-Skipped-Count")).toBe("3")
    }
  })

  it("pph-monthly / pph-dec-settle / pph-annual: reject a bad nik without calling gRPC (T112)", async () => {
    for (const kind of ["pph-monthly", "pph-dec-settle", "pph-annual"]) {
      for (const nik of ["1234567890123456", "A-1"]) {
        expect((await exportRoute(new NextRequest(`${BASE}?kind=${kind}&yymm=202712&division=SOLO&nik=${nik}`))).status).toBe(400)
      }
    }
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("pph-annual: nik forwards one PDF (PPHSLIP01), no nik stays the xlsx (T112)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([37, 80]), fileName: "2027S12345.pdf", rowCount: 1, skippedCount: 0 })
    const one = await exportRoute(new NextRequest(`${BASE}?kind=pph-annual&yymm=202703&division=SOLO&nik=X1`))
    expect(exportReport.mock.calls[0][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_PPH_ANNUAL, yymm: 202703, nik: "X1" })
    expect(one.headers.get("Content-Type")).toBe("application/pdf")
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "pph_annual_SOLO_2027.xlsx", rowCount: 5, skippedCount: 0 })
    const all = await exportRoute(new NextRequest(`${BASE}?kind=pph-annual&yymm=202703&division=SOLO`))
    expect(exportReport.mock.calls[1][0]).toMatchObject({ nik: "" })
    expect(all.headers.get("Content-Type")).toContain("spreadsheetml")
  })

  it("pph-monthly: falls back to a zip name when the backend sends no file_name (T112)", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "", rowCount: 1, skippedCount: 0 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=pph-monthly&yymm=202701&division=SOLO`))
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="pph_monthly_SOLO_202701.zip"')
  })

  it("payslip: relays 412 and 429 from the backend (T107)", async () => {
    for (const code of ["412", "429"]) {
      const base = { isSuccess: false, statusCode: code, message: "x", validationErrors: [] }
      exportReport.mockResolvedValue({ base, fileContent: new Uint8Array(), fileName: "", rowCount: 0, skippedCount: 0 })
      expect((await exportRoute(new NextRequest(`${BASE}?kind=payslip&yymm=202701&division=SOLO`))).status).toBe(Number(code))
    }
  })

  it("maps gRPC PermissionDenied to 403", async () => {
    exportReport.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "forbidden"))
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202701&division=SOLO`))
    expect(res.status).toBe(403)
  })

  it("builds the client path (transferDate only for bank)", () => {
    expect(reportExportPath({ kind: "reco", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })).not.toContain("transfer")
    expect(reportExportPath({ kind: "bank", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })).toContain("transfer_date=2027-01-26")
    expect(reportExportPath({ kind: "bank", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })).not.toContain("format")
    expect(reportExportPath({ kind: "bank", yymm: 202701, division: "SOLO", transferDate: "2027-01-26", format: "json" })).toContain("format=json")
    expect(reportExportPath({ kind: "reco", yymm: 202701, division: "SOLO", format: "json" })).not.toContain("format")
  })
})

describe("client helpers (T073)", () => {
  it("builds the path for overtime and salary-recon only with their own params", () => {
    const ot = reportExportPath({ kind: "overtime", yymm: 202701, division: "SOLO", dept: "PRD", yymmBefore: 202612 })
    expect(ot).toContain("kind=overtime")
    expect(ot).toContain("dept=PRD")
    expect(ot).not.toContain("yymm_before")
    const rc = reportExportPath({ kind: "salary-recon", yymm: 202701, division: "SOLO", dept: "PRD", yymmBefore: 202612 })
    expect(rc).toContain("kind=salary-recon")
    expect(rc).toContain("yymm_before=202612")
    expect(rc).not.toContain("dept")
  })

  it("maps 404/400 to friendly messages and notes skipped only for reco/bank", () => {
    expect(exportErrorMessage(404)).toMatch(/Tidak ada data/)
    expect(exportErrorMessage(400)).toMatch(/tidak valid/)
    expect(exportErrorMessage(500)).toBe("Failed to export report")
    expect(exportSuccessMessage("overtime", 3, 0)).toBe("Report downloaded")
    expect(exportSuccessMessage("reco", 3, 0)).toContain("without GL setup")
  })

  it("builds the payslip path with nik only for payslip (T107)", () => {
    const one = reportExportPath({ kind: "payslip", yymm: 202701, division: "SOLO", nik: "A1" })
    expect(one).toContain("kind=payslip")
    expect(one).toContain("nik=A1")
    expect(reportExportPath({ kind: "payslip", yymm: 202701, division: "SOLO" })).not.toContain("nik")
    expect(reportExportPath({ kind: "reco", yymm: 202701, division: "SOLO", nik: "A1" })).not.toContain("nik")
  })

  it("builds the PPh paths with nik for monthly, dec-settle and annual (T112)", () => {
    for (const kind of ["pph-monthly", "pph-dec-settle", "pph-annual"] as const) {
      expect(reportExportPath({ kind, yymm: 202712, division: "SOLO", nik: "A1" })).toContain(`kind=${kind}`)
      expect(reportExportPath({ kind, yymm: 202712, division: "SOLO", nik: "A1" })).toContain("nik=A1")
      expect(reportExportPath({ kind, yymm: 202712, division: "SOLO" })).not.toContain("nik")
    }
    expect(exportFallbackExt("pph-monthly")).toBe("zip")
    expect(exportFallbackExt("pph-dec-settle", "A1")).toBe("pdf")
    expect(exportFallbackExt("pph-annual")).toBe("xlsx")
    expect(exportFallbackExt("pph-annual", "A1")).toBe("pdf")
    expect(exportSuccessMessage("pph-monthly", 2, 0)).toContain("2 karyawan dilewati")
  })

  it("maps 412/429/413 to friendly messages (T107)", () => {
    expect(exportErrorMessage(412)).toMatch(/APPROVED atau CLOSED/)
    expect(exportErrorMessage(429)).toMatch(/90 MB/)
    expect(exportErrorMessage(413)).toMatch(/90 MB/)
  })

  it("derives and validates the comparison period", () => {
    expect(previousYymm(202701)).toBe(202612)
    expect(previousYymm(202703)).toBe(202702)
    expect(isValidYymmBefore("202612", 202701)).toBe(true)
    expect(isValidYymmBefore("202701", 202701)).toBe(false)
    expect(isValidYymmBefore("202613", 202701)).toBe(false)
    expect(isValidYymmBefore("2026", 202701)).toBe(false)
  })
})

describe("period export actions", () => {
  it("gates export by status and active run", () => {
    expect(canExportReport("reco", period({ status: "DRAFT" }))).toBe(true)
    expect(canExportReport("bank", period({ status: "DRAFT" }))).toBe(false)
    expect(canExportReport("bank", period({ status: "APPROVED" }))).toBe(true)
    expect(canExportReport("bank", period({ status: "CLOSED" }))).toBe(true)
    expect(canExportReport("reco", period({ activeRunId: 0 }))).toBe(false)
    for (const k of ["overtime", "salary-recon"] as const) {
      expect(canExportReport(k, period({ status: "DRAFT" }))).toBe(true)
      expect(canExportReport(k, period({ activeRunId: 0 }))).toBe(false)
    }
  })

  it("gates slip by status and pph-annual always (T107)", () => {
    expect(canExportReport("payslip", period({ status: "DRAFT" }))).toBe(false)
    expect(canExportReport("payslip", period({ status: "APPROVED" }))).toBe(true)
    expect(canExportReport("payslip", period({ status: "CLOSED" }))).toBe(true)
    expect(canExportReport("payslip", period({ status: "CLOSED", activeRunId: 0 }))).toBe(false)
    expect(canExportReport("pph-annual", period({ status: "DRAFT" }))).toBe(true)
  })

  it("gates pph-monthly by status, pph-dec-settle zip to December and the NIK variant to any approved period (T112)", () => {
    const dec = (status: string) => period({ yymm: 202712, status })
    expect(canExportReport("pph-monthly", period({ status: "DRAFT" }))).toBe(false)
    expect(canExportReport("pph-monthly", period({ status: "APPROVED" }))).toBe(true)
    expect(canExportReport("pph-monthly", period({ status: "CLOSED", activeRunId: 0 }))).toBe(false)
    expect(canExportReport("pph-dec-settle", dec("APPROVED"))).toBe(true)
    expect(canExportReport("pph-dec-settle", dec("CLOSED"))).toBe(true)
    expect(canExportReport("pph-dec-settle", dec("DRAFT"))).toBe(false)
    expect(canExportReport("pph-dec-settle", period({ yymm: 202703, status: "APPROVED" }))).toBe(false)
    // resign month: only by NIK
    expect(canExportReport("pph-dec-settle-nik", period({ yymm: 202703, status: "APPROVED" }))).toBe(true)
    expect(canExportReport("pph-dec-settle-nik", period({ yymm: 202703, status: "DRAFT" }))).toBe(false)
  })

  it("PPh actions need both permissions, forward the click, and the December zip is disabled outside December (T112)", () => {
    const p = period({ yymm: 202703, status: "APPROVED" })
    perms = ["payroll.report.data.view"]
    const { unmount } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /PPh bulanan/ })).toBeNull()
    unmount()
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const onAction = vi.fn()
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    expect((screen.getByRole("button", { name: /Unduh PPh Desember \(zip\)/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: /Unduh PPh bulanan \(zip\)/ }))
    fireEvent.click(screen.getByRole("button", { name: /Unduh PPh bulanan satu NIK/ }))
    fireEvent.click(screen.getByRole("button", { name: /Unduh PPh Desember\/resign satu NIK/ }))
    fireEvent.click(screen.getByRole("button", { name: /Unduh PPHSLIP01 satu NIK/ }))
    expect(onAction).toHaveBeenNthCalledWith(1, "export-pph-monthly-zip", p)
    expect(onAction).toHaveBeenNthCalledWith(2, "export-pph-monthly-nik", p)
    expect(onAction).toHaveBeenNthCalledWith(3, "export-pph-dec-nik", p)
    expect(onAction).toHaveBeenNthCalledWith(4, "export-pph-annual-nik", p)
  })

  it("slip and pph-annual actions need both permissions and forward the click (T107)", () => {
    const p = period({ status: "APPROVED" })
    perms = ["payroll.report.data.view"]
    const { unmount } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /Unduh slip/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /PPh tahunan/ })).toBeNull()
    unmount()
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const onAction = vi.fn()
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    fireEvent.click(screen.getByRole("button", { name: /Unduh slip \(zip\)/ }))
    fireEvent.click(screen.getByRole("button", { name: /Unduh slip satu NIK/ }))
    fireEvent.click(screen.getByRole("button", { name: /Unduh PPh tahunan/ }))
    expect(onAction).toHaveBeenNthCalledWith(1, "export-slip-zip", p)
    expect(onAction).toHaveBeenNthCalledWith(2, "export-slip-nik", p)
    expect(onAction).toHaveBeenNthCalledWith(3, "export-pph-annual", p)
  })

  it("disables the slip actions for a DRAFT period (T107)", () => {
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    render(<PeriodsTable data={[period({ status: "DRAFT" })]} onAction={vi.fn()} />)
    expect((screen.getByRole("button", { name: /Unduh slip \(zip\)/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: /Unduh PPh tahunan/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it("gates gl by status and active run like payslip (T120)", () => {
    expect(canExportReport("gl", period({ status: "DRAFT" }))).toBe(false)
    expect(canExportReport("gl", period({ status: "APPROVED" }))).toBe(true)
    expect(canExportReport("gl", period({ status: "CLOSED" }))).toBe(true)
    expect(canExportReport("gl", period({ status: "CLOSED", activeRunId: 0 }))).toBe(false)
    expect(reportExportPath({ kind: "gl", yymm: 202701, division: "SOLO", nik: "A1" })).not.toContain("nik")
    expect(exportFallbackExt("gl", "A1")).toBe("xlsx")
  })

  it("gates gl-csv like gl and falls back to csv without a server file name (T123)", () => {
    expect(canExportReport("gl-csv", period({ status: "DRAFT" }))).toBe(false)
    expect(canExportReport("gl-csv", period({ status: "APPROVED" }))).toBe(true)
    expect(canExportReport("gl-csv", period({ status: "CLOSED" }))).toBe(true)
    expect(canExportReport("gl-csv", period({ status: "CLOSED", activeRunId: 0 }))).toBe(false)
    expect(reportExportPath({ kind: "gl-csv", yymm: 202701, division: "SOLO", nik: "A1" })).not.toContain("nik")
    expect(exportFallbackExt("gl-csv", "A1")).toBe("csv")
  })

  it("gl-csv action shows only with all three permissions, forwards the click and follows exportBusy (T123)", () => {
    const p = period({ status: "APPROVED" })
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const { unmount } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /Export GL CSV/ })).toBeNull()
    unmount()
    perms = ["payroll.gl.export.execute"]
    const { unmount: u2 } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /Export GL CSV/ })).toBeNull()
    u2()
    perms = ["payroll.report.data.view", "payroll.salary.amount.view", "payroll.gl.export.execute"]
    const onAction = vi.fn()
    const { unmount: u3 } = render(<PeriodsTable data={[p]} onAction={onAction} />)
    fireEvent.click(screen.getByRole("button", { name: /Export GL CSV/ }))
    expect(onAction).toHaveBeenCalledWith("export-gl-csv", p)
    u3()
    const { unmount: u4 } = render(<PeriodsTable data={[period({ status: "DRAFT" })]} onAction={onAction} />)
    expect((screen.getByRole("button", { name: /Export GL CSV/ }) as HTMLButtonElement).disabled).toBe(true)
    u4()
    onAction.mockClear()
    render(<PeriodsTable data={[p]} onAction={onAction} exportBusy />)
    const busy = screen.getByRole("button", { name: /Export GL CSV/ }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    fireEvent.click(busy)
    expect(onAction).not.toHaveBeenCalled()
  })

  it("gl action is hidden without payroll.gl.export.execute and forwards the click with it (T120)", () => {
    const p = period({ status: "APPROVED" })
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const { unmount } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /Export GL journal/ })).toBeNull()
    unmount()
    perms = ["payroll.gl.export.execute"]
    const { unmount: u2 } = render(<PeriodsTable data={[p]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /Export GL journal/ })).toBeNull()
    u2()
    perms = ["payroll.report.data.view", "payroll.salary.amount.view", "payroll.gl.export.execute"]
    const onAction = vi.fn()
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    fireEvent.click(screen.getByRole("button", { name: /Export GL journal/ }))
    expect(onAction).toHaveBeenCalledWith("export-gl", p)
  })

  it("gl action is disabled for a DRAFT period and while a download runs (T120)", () => {
    perms = ["payroll.report.data.view", "payroll.salary.amount.view", "payroll.gl.export.execute"]
    const { unmount } = render(<PeriodsTable data={[period({ status: "DRAFT" })]} onAction={vi.fn()} />)
    expect((screen.getByRole("button", { name: /Export GL journal/ }) as HTMLButtonElement).disabled).toBe(true)
    unmount()
    const onAction = vi.fn()
    const { unmount: u2 } = render(<PeriodsTable data={[period({ status: "APPROVED" })]} onAction={onAction} />)
    expect((screen.getByRole("button", { name: /Export GL journal/ }) as HTMLButtonElement).disabled).toBe(false)
    u2()
    render(<PeriodsTable data={[period({ status: "APPROVED" })]} onAction={onAction} exportBusy />)
    const busy = screen.getByRole("button", { name: /Export GL journal/ }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    fireEvent.click(busy)
    expect(onAction).not.toHaveBeenCalled()
  })

  it("hides the download actions without both permissions", () => {
    perms = ["payroll.report.data.view"]
    render(<PeriodsTable data={[period({ status: "APPROVED" })]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /unduh reco/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /unduh bank/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /SALARY003/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /SALARY005/ })).toBeNull()
  })

  it("hides the new downloads when only the salary permission is held (T073)", () => {
    perms = ["payroll.salary.amount.view"]
    render(<PeriodsTable data={[period({ status: "APPROVED" })]} onAction={vi.fn()} />)
    expect(screen.queryByRole("button", { name: /SALARY003/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /SALARY005/ })).toBeNull()
  })

  it("shows Lembur and Recon master with both permissions and forwards the click (T073)", () => {
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const onAction = vi.fn()
    const p = period({ status: "DRAFT" })
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    fireEvent.click(screen.getByRole("button", { name: /Lembur \(SALARY003\)/ }))
    fireEvent.click(screen.getByRole("button", { name: /Recon master \(SALARY005\)/ }))
    expect(onAction).toHaveBeenNthCalledWith(1, "export-overtime", p)
    expect(onAction).toHaveBeenNthCalledWith(2, "export-salary-recon", p)
  })

  it("shows the download actions and forwards the click with both permissions", () => {
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    const onAction = vi.fn()
    const p = period({ status: "APPROVED" })
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    fireEvent.click(screen.getByRole("button", { name: /unduh bank/i }))
    expect((screen.getByRole("button", { name: /unduh reco/i }) as HTMLButtonElement).disabled).toBe(false)
    expect(onAction).toHaveBeenCalledWith("export-bank", p)
  })
})

describe("BankExportDialog", () => {
  it("requires a valid transfer date, then downloads bank and closes when nobody was rejected", async () => {
    downloadBank.mockResolvedValue([])
    const onOpenChange = vi.fn()
    render(<BankExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(downloadBank).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2027-01-26" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() =>
      expect(downloadBank).toHaveBeenCalledWith({ yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("shows a table of rejected employees (NIK, name, reason) and stays open (T215, D-120)", async () => {
    downloadBank.mockResolvedValue([
      { nik: "A1", name: "Ani", reason: "rekening kosong" },
      { nik: "B2", name: "Budi", reason: "bank bukan MANDIRI" },
    ])
    const onOpenChange = vi.fn()
    render(<BankExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2027-01-26" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    const table = await screen.findByTestId("bank-rejected")
    expect(table.textContent).toContain("A1")
    expect(table.textContent).toContain("Budi")
    expect(table.textContent).toContain("bank bukan MANDIRI")
    expect(screen.getByText(/2 employee\(s\) were left out/)).toBeTruthy()
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("stays on the form when the download fails", async () => {
    downloadBank.mockResolvedValue(null)
    const onOpenChange = vi.fn()
    render(<BankExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2027-01-26" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(downloadBank).toHaveBeenCalled())
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.queryByTestId("bank-rejected")).toBeNull()
  })
})

describe("ReconExportDialog (T073)", () => {
  it("defaults to the previous month, rejects an invalid period, then downloads salary-recon", async () => {
    download.mockResolvedValue(true)
    const onOpenChange = vi.fn()
    render(<ReconExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    const input = screen.getByLabelText(/Comparison period/) as HTMLInputElement
    expect(input.value).toBe("202612")
    fireEvent.change(input, { target: { value: "202701" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(download).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: "202611" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith({ kind: "salary-recon", yymm: 202701, division: "SOLO", yymmBefore: 202611 })
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })
})

describe("SlipExportDialog (T107)", () => {
  it("states the password rule, requires a valid NIK, then downloads one payslip", async () => {
    download.mockResolvedValue(true)
    const onOpenChange = vi.fn()
    render(<SlipExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    expect(screen.getByText(/PDF ber-password tanggal lahir DDMMYYYY/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(download).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("NIK"), { target: { value: " 12-345 " } })
    expect((screen.getByLabelText("NIK") as HTMLInputElement).value).toBe("12345")
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith({ kind: "payslip", yymm: 202701, division: "SOLO", nik: "12345" })
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("downloads the PPh kind it is opened for and states the engine-only / legacy rules (T112)", async () => {
    download.mockResolvedValue(true)
    const { unmount } = render(<SlipExportDialog kind="pph-monthly" period={period({ status: "APPROVED" })} onOpenChange={vi.fn()} />)
    expect(screen.getByText(/hanya run ENGINE/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("NIK"), { target: { value: "A1" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(download).toHaveBeenCalledWith({ kind: "pph-monthly", yymm: 202701, division: "SOLO", nik: "A1" }))
    unmount()
    render(<SlipExportDialog kind="pph-annual" period={period({ status: "APPROVED" })} onOpenChange={vi.fn()} />)
    expect(screen.getByText(/Bulan LEGACY ikut dihitung/)).toBeTruthy()
    expect(screen.getByText(/tahun 2027/)).toBeTruthy()
  })

  it("validates the NIK like the proto", () => {
    expect(isValidSlipNik("A12345")).toBe(true)
    expect(isValidSlipNik("")).toBe(false)
    expect(isValidSlipNik("1234567890123456")).toBe(false)
    expect(isValidSlipNik("12 34")).toBe(false)
  })
})
