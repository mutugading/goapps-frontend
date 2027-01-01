// T161: /hr/payroll/additions: company + division + period required, filters -> query string, totals per component, masked amounts, cursor, 403, read-only.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import AdditionsPageClient from "@/app/(dashboard)/hr/payroll/additions/additions-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const add = (nik: string, extra: Record<string, unknown> = {}) => ({
  yymm: 202701,
  nik,
  nama: `Name ${nik}`,
  division: "SOLO",
  type: "T",
  componentId: 7,
  componentName: "Tunjangan Shift",
  amount: "1500000",
  remarks: "",
  source: "MANUAL",
  generated: false,
  createdBy: "hr1",
  createdAt: "2026-12-10T03:04:05Z",
  ...extra,
})

const total = (extra: Record<string, unknown> = {}) => ({ type: "T", componentId: 7, componentName: "Tunjangan Shift", count: 2, total: "3000000", ...extra })

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const addCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => /\/additions\?/.test(u))

function mockApi(additions?: (url: string) => unknown) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    return (additions ?? (() => ({ base: OK, data: [], nextCursor: "", totals: [] })))(url)
  })
}

const READY = { company: "1", division: "SOLO", yymm: "202701" }

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("AdditionsPageClient", () => {
  it("does not query until company, division and period are all set, and has no write buttons", async () => {
    mockApi()
    const cases: Record<string, string>[] = [{}, { company: "1" }, { company: "1", division: "SOLO" }, { company: "1", yymm: "202701" }, { division: "SOLO", yymm: "202701" }]
    for (const initial of cases) {
      urlState.initial = initial
      const { unmount } = wrap(<AdditionsPageClient />)
      expect(await screen.findByText(/Select a company, a division and a period/)).toBeTruthy()
      unmount()
    }
    expect(addCalls()).toHaveLength(0)
    wrap(<AdditionsPageClient />)
    for (const name of [/create/i, /save/i, /delete/i, /upload/i]) expect(screen.queryByRole("button", { name })).toBeNull()
    expect(screen.getByText(/still goes through Oracle until G1/)).toBeTruthy()
  })

  it("flags an invalid period and does not query", async () => {
    urlState.initial = { ...READY, yymm: "2027" }
    mockApi()
    wrap(<AdditionsPageClient />)
    expect(await screen.findByText("Period must be yyyymm (for example 202701).")).toBeTruthy()
    expect(addCalls()).toHaveLength(0)
  })

  it("turns the filters in the URL into the query string", async () => {
    urlState.initial = { ...READY, yymm: "2027-01", nik: "N001", type: "P", component: "7", source: "UPLOAD" }
    mockApi(() => ({ base: OK, data: [add("N001")], nextCursor: "", totals: [total({ count: 1 })] }))
    wrap(<AdditionsPageClient />)
    expect(await screen.findByText("Name N001")).toBeTruthy()
    const url = addCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("division=SOLO")
    expect(url).toContain("yymm=202701")
    expect(url).toContain("nik=N001")
    expect(url).toContain("type=P")
    expect(url).toContain("component_id=7")
    expect(url).toContain("source=UPLOAD")
    expect(url).toContain("limit=50")
  })

  it("shows rows and the total per component", async () => {
    urlState.initial = READY
    mockApi(() => ({
      base: OK,
      data: [add("N001"), add("N002")],
      nextCursor: "",
      totals: [total(), total({ type: "P", componentId: 9, componentName: "Potongan Koperasi", count: 1, total: "250000" })],
    }))
    wrap(<AdditionsPageClient />)
    expect(await screen.findByText("Name N001")).toBeTruthy()
    expect(screen.getByText("Name N002")).toBeTruthy()
    expect(screen.getByText("Totals per component")).toBeTruthy()
    expect(screen.getByText("3.000.000")).toBeTruthy()
    expect(screen.getByText("Potongan Koperasi")).toBeTruthy()
    expect(screen.getByText("250.000")).toBeTruthy()
  })

  it("shows masked amounts and totals as the backend sent them", async () => {
    urlState.initial = READY
    mockApi(() => ({ base: OK, data: [add("N001", { amount: "***" })], nextCursor: "", totals: [total({ count: 1, total: "***" })] }))
    wrap(<AdditionsPageClient />)
    await screen.findByText("Name N001")
    expect(screen.getAllByText("***")).toHaveLength(2)
  })

  it("loads the next page with the cursor and appends rows", async () => {
    urlState.initial = READY
    mockApi((url) =>
      url.includes("cursor=c1")
        ? { base: OK, data: [add("N005")], nextCursor: "", totals: [total()] }
        : { base: OK, data: [add("N001")], nextCursor: "c1", totals: [total()] }
    )
    const user = userEvent.setup()
    wrap(<AdditionsPageClient />)
    await screen.findByText("Name N001")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("Name N005")
    expect(screen.getByText("Name N001")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("typing in the NIK filter refetches with the new value", async () => {
    urlState.initial = READY
    mockApi(() => ({ base: OK, data: [add("N001")], nextCursor: "", totals: [] }))
    const user = userEvent.setup()
    wrap(<AdditionsPageClient />)
    await screen.findByText("Name N001")
    expect(addCalls()[0]).not.toContain("nik=")
    await user.type(screen.getByLabelText("NIK"), "N9")
    await waitFor(() => expect(addCalls().some((u) => u.includes("nik=N9"))).toBe(true))
  })

  it("shows an access message on 403", async () => {
    urlState.initial = READY
    mockApi(() => {
      throw new ApiError("forbidden", 403)
    })
    wrap(<AdditionsPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
    expect(alert.textContent).toContain("payroll.report.data.view")
  })
})
