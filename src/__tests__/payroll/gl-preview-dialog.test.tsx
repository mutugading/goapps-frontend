// T130: dialog "Preview GL journal" (D-97 (3)(4)(6)): valid journal, problems with NIK, backend message as is, gating of the action.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})
let perms: string[] = []
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.includes(c) }),
}))

import { ApiError } from "@/lib/api"
import { GLPreviewDialog, PeriodsTable, decimalDiff } from "@/components/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const period = (over: Partial<Period> = {}): Period => ({
  yymm: 202611, division: "SOLO", dateFrom: "2026-10-26", dateTo: "2026-11-25", status: "APPROVED",
  activeRunId: 9, approvedBy: "", approvedAt: "", closedBy: "", closedAt: "", reopenReason: "", ...over,
})

const valid = {
  base: OK,
  rows: [
    { dept: "PRD", status: "L3", group: "G1", costGroup: "", main: "5101", sub: "", drcr: "D", desc: "Gaji pokok", fc: "1500000.00", lc: "1500000.00" },
    { dept: "PRD", status: "L3", group: "G1", costGroup: "", main: "2101", sub: "NIK1", drcr: "C", desc: "Hutang gaji", fc: "1500000.00", lc: "1500000.00" },
  ],
  accountTotals: [
    { main: "5101", sub: "", drcr: "D", fc: "1500000.00", rows: 1 },
    { main: "2101", sub: "NIK1", drcr: "C", fc: "1500000.00", rows: 1 },
  ],
  debit: "1500000.00", credit: "1500000.00", lcDebit: "1500000.00", lcCredit: "1500000.00",
  netPay: "1400000.00", nikCount: 1, rate: "1.000000", problems: [],
}

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

function mockApi(preview: (url: string) => unknown, companies = [{ companyId: 1, code: "MGT", name: "MGT Co" }]) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: companies }
    return preview(url)
  })
}
const previewCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/gl/preview"))

beforeEach(() => {
  vi.clearAllMocks()
  perms = []
})

describe("GLPreviewDialog", () => {
  it("shows totals, difference, per-account totals and rows of a valid journal", async () => {
    mockApi(() => valid)
    wrap(<GLPreviewDialog period={period()} onOpenChange={() => {}} />)
    expect(await screen.findByText("Totals per account")).toBeTruthy()
    expect(previewCalls()[0]).toContain("company_id=1")
    expect(previewCalls()[0]).toContain("yymm=202611")
    expect(previewCalls()[0]).toContain("division=SOLO")
    expect(screen.getByText("Total debit (FC)")).toBeTruthy()
    expect(screen.getAllByText("1.500.000,00").length).toBeGreaterThanOrEqual(4)
    expect(screen.getByText("Difference").nextElementSibling?.textContent).toBe("0,00")
    expect(screen.getByText("1.400.000,00")).toBeTruthy()
    expect(screen.getByText("1.000000")).toBeTruthy()
    expect(screen.getByText("Journal rows (2)")).toBeTruthy()
    expect(screen.getByText("Gaji pokok")).toBeTruthy()
  })

  it("lists problems with code, NIK and detail instead of a generic error", async () => {
    mockApi(() => ({
      ...valid, rows: [], accountTotals: [],
      problems: [
        { code: "NO_ACCOUNT", nik: "A12345", detail: "komponen 77 tanpa mapping akun" },
        { code: "NO_GROUP", nik: "B67890", detail: "level L9 tanpa group" },
      ],
    }))
    wrap(<GLPreviewDialog period={period()} onOpenChange={() => {}} />)
    expect(await screen.findByText(/2 problem\(s\)/)).toBeTruthy()
    expect(screen.getByText("NO_ACCOUNT")).toBeTruthy()
    expect(screen.getByText("A12345")).toBeTruthy()
    expect(screen.getByText("komponen 77 tanpa mapping akun")).toBeTruthy()
    expect(screen.getByText("B67890")).toBeTruthy()
    expect(screen.queryByText("Totals per account")).toBeNull()
  })

  it("shows the backend BUSINESS_RULE message as is", async () => {
    mockApi(() => {
      throw new ApiError("gl: kurs BOOK 2026-11-25 belum ada", 422)
    })
    wrap(<GLPreviewDialog period={period()} onOpenChange={() => {}} />)
    expect((await screen.findByRole("alert")).textContent).toBe("gl: kurs BOOK 2026-11-25 belum ada")
  })

  it("asks for a company when there are several and calls nothing before one is picked", async () => {
    mockApi(() => valid, [
      { companyId: 1, code: "MGT", name: "MGT Co" },
      { companyId: 2, code: "XYZ", name: "XYZ Co" },
    ])
    wrap(<GLPreviewDialog period={period()} onOpenChange={() => {}} />)
    expect(await screen.findByText("Select a company to preview its journal.")).toBeTruthy()
    expect(previewCalls()).toHaveLength(0)
  })

  it("renders nothing and calls nothing without a period", () => {
    mockApi(() => valid)
    wrap(<GLPreviewDialog period={null} onOpenChange={() => {}} />)
    expect(screen.queryByText("Preview GL journal")).toBeNull()
    expect(apiGet).not.toHaveBeenCalled()
  })
})

describe("decimalDiff", () => {
  it("subtracts decimal strings exactly", () => {
    expect(decimalDiff("100.10", "100.10")).toBe("0.00")
    expect(decimalDiff("0.30", "0.10")).toBe("0.20")
    expect(decimalDiff("1.5", "2.25")).toBe("-0.75")
    expect(decimalDiff("10", "3")).toBe("7")
    expect(decimalDiff("x", "3")).toBe("-")
  })
})

describe("Preview GL journal row action", () => {
  const FULL = ["payroll.report.data.view", "payroll.salary.amount.view", "payroll.gl.export.execute"]

  it("is offered with the same permissions as Export GL journal and fires preview-gl", () => {
    perms = FULL
    const onAction = vi.fn()
    const p = period()
    render(<PeriodsTable data={[p]} onAction={onAction} />)
    expect(screen.getByRole("button", { name: /Export GL journal/ })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Preview GL journal/ }))
    expect(onAction).toHaveBeenCalledWith("preview-gl", p)
  })

  it("is hidden without the GL export permission", () => {
    perms = ["payroll.report.data.view", "payroll.salary.amount.view"]
    render(<PeriodsTable data={[period()]} onAction={vi.fn()} />)
    expect(screen.getByRole("button", { name: /Unduh reco/ })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Preview GL journal/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /Export GL journal/ })).toBeNull()
  })

  it("is disabled for a DRAFT period like the export", () => {
    perms = FULL
    render(<PeriodsTable data={[period({ status: "DRAFT" })]} onAction={vi.fn()} />)
    expect((screen.getByRole("button", { name: /Preview GL journal/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})
