// T129: /hr/payroll/gl: four tabs (setup, group map, FX rates, export history), filters -> query string, cursor, 403.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { userId: "u-me" } }) }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

// URL state replaced by plain React state; `initialUrl` stands for the query string the page is opened with.
const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

// T136: the page reads the write permission; this file covers the read-only view (no permission).
vi.mock("@/lib/hooks/use-permission", () => ({ usePermission: () => ({ hasPermission: () => false }) }))

import { ApiError } from "@/lib/api"
import GLPageClient from "@/app/(dashboard)/hr/payroll/gl/gl-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const setup = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  division: "SOLO",
  journalType: "GAJI",
  glGroup: "G1",
  costGroup: "",
  componentSysid: 0,
  lineKind: "COMPONENT",
  accountMain: "5101",
  accountSub: "",
  subFromEmployee: false,
  drcr: "D",
  description: "Gaji pokok",
  validFrom: 202601,
  validTo: 0,
  ...extra,
})
const groupMap = { companyId: 1, division: "SOLO", level: "L3", glGroup: "GRP-A", deptCode: "" }
const fx = (extra: Record<string, unknown> = {}) => ({
  rateDate: "2026-12-01",
  fromCcy: "USD",
  toCcy: "IDR",
  rateType: "BOOK",
  rate: "15873.123456",
  source: "BI",
  ...extra,
})
const exp = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  runId: 9,
  companyId: 1,
  yymm: 202611,
  division: "SOLO",
  journalType: "GAJI",
  status: "FINAL",
  rowCount: 42,
  totalDebit: "1234567.50",
  totalCredit: "1234567.50",
  fileSha256: "ab",
  generatedBy: "hr.admin",
  generatedAt: "2026-12-02T03:04:05Z",
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const glCalls = (part: string) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes(`/gl/${part}`))

function mockApi(gl: (url: string) => unknown) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    return gl(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("GLPageClient", () => {
  it("shows the four tabs and asks for a company before listing setup rows", async () => {
    mockApi(() => ({ base: OK, data: [], nextCursor: "" }))
    wrap(<GLPageClient />)
    for (const name of ["Setup", "Group map", "FX rates", "Export history"]) {
      expect(screen.getByRole("tab", { name })).toBeTruthy()
    }
    expect(screen.getByRole("tab", { name: "Setup" }).getAttribute("aria-selected")).toBe("true")
    expect(await screen.findByText("Select a company to list its rows.")).toBeTruthy()
    expect(glCalls("setups")).toHaveLength(0)
  })

  it("lists setup rows of the company in the URL with its filters in the query string", async () => {
    urlState.initial = { company: "1", journalType: "GAJI", glGroup: "G1", yymm: "2026-12" }
    mockApi(() => ({ base: OK, data: [setup(1), setup(2, { accountSub: "NIK", subFromEmployee: true, validTo: 202612, drcr: "C" })], nextCursor: "" }))
    wrap(<GLPageClient />)
    expect(await screen.findAllByText("Gaji pokok")).toHaveLength(2)
    const url = glCalls("setups")[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("journal_type=GAJI")
    expect(url).toContain("gl_group=G1")
    expect(url).toContain("yymm=202612")
    expect(screen.getByText("2026-01 - open")).toBeTruthy()
    expect(screen.getByText("2026-01 - 2026-12")).toBeTruthy()
    expect(screen.getByText("5101 / NIK (NIK)")).toBeTruthy()
  })

  it("turns the GL group filter into the query string", async () => {
    urlState.initial = { company: "1" }
    mockApi(() => ({ base: OK, data: [setup(1)], nextCursor: "" }))
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.type(screen.getByLabelText("GL group"), "G9")
    await waitFor(() => expect(glCalls("setups").some((u) => u.includes("gl_group=G9"))).toBe(true))
  })

  it("loads the next setup page with the cursor and appends rows", async () => {
    urlState.initial = { company: "1" }
    mockApi((url) =>
      url.includes("cursor=c1")
        ? { base: OK, data: [setup(2, { description: "Tunjangan" })], nextCursor: "" }
        : { base: OK, data: [setup(1)], nextCursor: "c1" }
    )
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("Tunjangan")
    expect(screen.getByText("Gaji pokok")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("switches to the group map tab", async () => {
    urlState.initial = { company: "1" }
    mockApi((url) => (url.includes("/gl/group-maps") ? { base: OK, data: [groupMap], nextCursor: "" } : { base: OK, data: [], nextCursor: "" }))
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await user.click(screen.getByRole("tab", { name: "Group map" }))
    expect(await screen.findByText("GRP-A")).toBeTruthy()
    expect(screen.getByText("L3")).toBeTruthy()
    expect(glCalls("group-maps")[0]).toContain("company_id=1")
  })

  it("shows FX rates exactly as sent and filters by rate type and currency", async () => {
    urlState.initial = { tab: "fx", rateType: "BOOK", fromCcy: "usd" }
    mockApi(() => ({ base: OK, data: [fx()], nextCursor: "" }))
    wrap(<GLPageClient />)
    expect(await screen.findByText("15873.123456")).toBeTruthy()
    expect(screen.getByText("USD/IDR")).toBeTruthy()
    const url = glCalls("fx-rates")[0]
    expect(url).toContain("rate_type=BOOK")
    expect(url).toContain("from_ccy=USD")
    expect(url).not.toContain("company_id")
  })

  it("lists the export history with period, status and totals, and passes its filters", async () => {
    urlState.initial = { tab: "exports", status: "FINAL", yymm: "202611" }
    mockApi(() => ({ base: OK, data: [exp(1), exp(2, { status: "VOID", totalDebit: "***", totalCredit: "***" })], nextCursor: "" }))
    wrap(<GLPageClient />)
    expect((await screen.findAllByText("2026-11")).length).toBe(2)
    expect(screen.getAllByText("1.234.567,50").length).toBe(2)
    expect(screen.getByText("VOID")).toBeTruthy()
    expect(screen.getAllByText("***").length).toBe(2)
    const url = glCalls("exports")[0]
    expect(url).toContain("status=FINAL")
    expect(url).toContain("yymm=202611")
    expect(url).not.toContain("company_id")
  })

  it("shows an access message on 403 in every data tab", async () => {
    for (const tab of ["setup", "group-map", "fx", "exports"]) {
      urlState.initial = { tab, company: "1" }
      mockApi(() => {
        throw new ApiError("forbidden", 403)
      })
      const { unmount } = wrap(<GLPageClient />)
      const alert = await screen.findByRole("alert")
      expect(alert.textContent).toContain("do not have access")
      unmount()
    }
  })
})
