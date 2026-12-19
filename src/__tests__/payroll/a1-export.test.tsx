// 1721-A1 export (T230, D-124 (4), D-126 (6)): BFF kinds a1 / a1-pdf, path + fallback helpers, and the dialog.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

const exportReport = vi.fn()
const download = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ exportReport }) }
})
vi.mock("@/hooks/payroll", () => ({
  useExportPayrollReport: () => ({ download, downloadBank: vi.fn(), isDownloading: false }),
  usePayrollCompanies: () => ({ data: [{ companyId: 1, code: "MGT", name: "Mutu Gading Tekstil" }] }),
  usePayrollDivisions: (id: number) => ({ data: id > 0 ? [{ companyId: id, code: "SOLO", name: "Solo" }] : undefined }),
}))

import { GET as exportRoute } from "@/app/api/v1/payroll/reports/export/route"
import { A1ExportDialog, a1ExportVars, isValidA1Year } from "@/components/payroll"
import { ReportKind } from "@/types/generated/payroll/v1/report"
import { exportAcceptsNik, exportFallbackExt, exportSuccessMessage, reportExportPath } from "@/hooks/payroll/use-payroll-run"

const BASE = "http://localhost:3000/api/v1/payroll/reports/export"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET /payroll/reports/export kind=a1 | a1-pdf", () => {
  it("a1 without nik asks the backend for the recap and relays the xlsx", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "a1_1_2026.xlsx", rowCount: 5, skippedCount: 1 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=a1&yymm=202612&division=SOLO`))
    expect(res.status).toBe(200)
    expect(exportReport.mock.calls[0][0]).toEqual({
      yymm: 202612, division: "SOLO", kind: ReportKind.REPORT_KIND_A1, transferDate: "", yymmBefore: 0, dept: "", nik: "",
    })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="a1_1_2026.xlsx"')
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml")
    expect(res.headers.get("X-Skipped-Count")).toBe("1")
  })

  it("a1 + nik forwards the nik and relays a pdf", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([37, 80]), fileName: "2026A12345.pdf", rowCount: 1 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=a1&yymm=202612&division=SOLO&nik=12345`))
    expect(exportReport.mock.calls[0][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_A1, nik: "12345" })
    expect(res.headers.get("Content-Type")).toBe("application/pdf")
  })

  it("a1-pdf without nik is the division zip, with a fallback file name", async () => {
    exportReport.mockResolvedValue({ base: OK, fileContent: new Uint8Array([80, 75]), fileName: "", rowCount: 3 })
    const res = await exportRoute(new NextRequest(`${BASE}?kind=a1-pdf&yymm=202612&division=SOLO`))
    expect(exportReport.mock.calls[0][0]).toMatchObject({ kind: ReportKind.REPORT_KIND_A1_PDF, nik: "" })
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="a1_pdf_SOLO_202612.zip"')
    expect(res.headers.get("Content-Type")).toBe("application/zip")
  })

  it("rejects a bad nik before gRPC", async () => {
    const res = await exportRoute(new NextRequest(`${BASE}?kind=a1&yymm=202612&division=SOLO&nik=1-2`))
    expect(res.status).toBe(400)
    expect(exportReport).not.toHaveBeenCalled()
  })

  it("relays the backend message when December is not CLOSED, without a stack trace", async () => {
    exportReport.mockRejectedValue(grpcError(grpc.status.FAILED_PRECONDITION, "report: 1721-A1 hanya untuk tahun dengan periode Desember CLOSED"))
    const res = await exportRoute(new NextRequest(`${BASE}?kind=a1&yymm=202612&division=SOLO`))
    expect(res.status).toBe(400)
    expect((await res.json()).base.message).toContain("Desember CLOSED")
  })
})

describe("A1 helpers", () => {
  it("builds the query path and file extension per output", () => {
    expect(reportExportPath({ kind: "a1", yymm: 202612, division: "SOLO" })).toBe("/api/v1/payroll/reports/export?kind=a1&yymm=202612&division=SOLO")
    expect(reportExportPath({ kind: "a1-pdf", yymm: 202612, division: "SOLO", nik: "9" })).toContain("nik=9")
    expect(exportAcceptsNik("a1")).toBe(true)
    expect(exportAcceptsNik("a1-pdf")).toBe(true)
    expect(exportFallbackExt("a1")).toBe("xlsx")
    expect(exportFallbackExt("a1", "9")).toBe("pdf")
    expect(exportFallbackExt("a1-pdf")).toBe("zip")
    expect(exportFallbackExt("a1-pdf", "9")).toBe("pdf")
    expect(exportSuccessMessage("a1-pdf", 2, 0)).toContain("2 subjek pajak dilewati")
  })

  it("maps the dialog choices to BFF kinds (D-126 (6)) and validates the year", () => {
    expect(a1ExportVars("recap", 2026, "SOLO", "")).toEqual({ kind: "a1", yymm: 202612, division: "SOLO" })
    expect(a1ExportVars("division-zip", 2026, "SOLO", "")).toEqual({ kind: "a1-pdf", yymm: 202612, division: "SOLO" })
    expect(a1ExportVars("nik", 2026, "SOLO", "12345")).toEqual({ kind: "a1", yymm: 202612, division: "SOLO", nik: "12345" })
    expect(isValidA1Year("2026")).toBe(true)
    expect(isValidA1Year("26")).toBe(false)
    expect(isValidA1Year("")).toBe(false)
  })
})

describe("A1ExportDialog", () => {
  it("shows the DRAFT label, needs company + division, then downloads the recap and closes", async () => {
    download.mockResolvedValue(true)
    const onOpenChange = vi.fn()
    render(<A1ExportDialog open onOpenChange={onOpenChange} />)
    expect(screen.getByRole("note").textContent).toContain("DRAFT")
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(download).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "1" } })
    fireEvent.change(screen.getByLabelText("Divisi"), { target: { value: "SOLO" } })
    fireEvent.change(screen.getByLabelText("Tahun pajak"), { target: { value: "2026" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(download).toHaveBeenCalledWith({ kind: "a1", yymm: 202612, division: "SOLO" }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("division zip and one NIK; a NIK is required for the single PDF; a failed download keeps the dialog open", async () => {
    download.mockResolvedValue(false)
    const onOpenChange = vi.fn()
    render(<A1ExportDialog open onOpenChange={onOpenChange} />)
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "1" } })
    fireEvent.change(screen.getByLabelText("Divisi"), { target: { value: "SOLO" } })
    fireEvent.change(screen.getByLabelText("Tahun pajak"), { target: { value: "2026" } })
    fireEvent.change(screen.getByLabelText("Keluaran"), { target: { value: "division-zip" } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(download).toHaveBeenCalledWith({ kind: "a1-pdf", yymm: 202612, division: "SOLO" }))
    expect(onOpenChange).not.toHaveBeenCalledWith(false)

    fireEvent.change(screen.getByLabelText("Keluaran"), { target: { value: "nik" } })
    download.mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    expect(download).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText("NIK"), { target: { value: " 12-345 " } })
    fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(download).toHaveBeenCalledWith({ kind: "a1", yymm: 202612, division: "SOLO", nik: "12345" }))
  })

  it("renders nothing while closed", () => {
    const { container } = render(<A1ExportDialog open={false} onOpenChange={vi.fn()} />)
    expect(container.innerHTML).toBe("")
  })
})
