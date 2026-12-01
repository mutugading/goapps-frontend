// Payroll report export (T030d2): BFF route (bytes + Content-Disposition, validation, error mapping),
// permission/status gating of the period row actions, bank dialog (transfer date).
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

const exportReport = vi.fn()
const download = vi.fn()
let perms: string[] = []

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ exportReport }) }
})
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.includes(c) }),
}))
vi.mock("@/hooks/payroll", () => ({
  useExportPayrollReport: () => ({ download, isDownloading: false }),
}))

import { GET as exportRoute } from "@/app/api/v1/payroll/reports/export/route"
import {
  BankExportDialog,
  PeriodsTable,
  ReconExportDialog,
  canExportReport,
  isValidYymmBefore,
  previousYymm,
} from "@/components/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"
import { ReportKind } from "@/types/generated/payroll/v1/report"
import { exportErrorMessage, exportSuccessMessage, reportExportPath } from "@/hooks/payroll/use-payroll-run"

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
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_BANK, transferDate: "2027-01-26", yymmBefore: 0, dept: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="bank_SOLO_202701.xlsx"')
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml")
    expect(res.headers.get("X-Skipped-Count")).toBe("1")
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([80, 75, 3, 4])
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
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_OVERTIME, transferDate: "", yymmBefore: 0, dept: "PRD",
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
      yymm: 202701, division: "SOLO", kind: ReportKind.REPORT_KIND_SALARY_RECON, transferDate: "", yymmBefore: 202612, dept: "",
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

  it("maps gRPC PermissionDenied to 403", async () => {
    exportReport.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "forbidden"))
    const res = await exportRoute(new NextRequest(`${BASE}?kind=reco&yymm=202701&division=SOLO`))
    expect(res.status).toBe(403)
  })

  it("builds the client path (transferDate only for bank)", () => {
    expect(reportExportPath({ kind: "reco", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })).not.toContain("transfer")
    expect(reportExportPath({ kind: "bank", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })).toContain("transfer_date=2027-01-26")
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
  it("requires a valid transfer date, then downloads bank", async () => {
    download.mockResolvedValue(true)
    const onOpenChange = vi.fn()
    render(<BankExportDialog period={period({ status: "APPROVED" })} onOpenChange={onOpenChange} />)
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(download).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("Transfer date"), { target: { value: "2027-01-26" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith({ kind: "bank", yymm: 202701, division: "SOLO", transferDate: "2027-01-26" })
    )
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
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
