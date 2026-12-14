// T153: /hr/payroll/attendance: snapshot list + detail rows (cursor "Load more"), compare only after the click, categories,
// truncation warning, stale-result hiding, 403.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

// URL state replaced by plain React state; `urlState.initial` stands for the query string the page is opened with.
const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import AttendancePageClient from "@/app/(dashboard)/hr/payroll/attendance/attendance-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const snapshot = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  yymm: 202611,
  division: "SOLO",
  source: "SYNC",
  rowCounts: { REKAP: 120, ADD: 3 },
  locked: false,
  checksum: "abc123",
  createdBy: "sync-bot",
  createdAt: "2026-12-01T03:04:05Z",
  runIds: [9],
  ...extra,
})

const snapRow = (nik: string, extra: Record<string, unknown> = {}) => ({
  kind: "REKAP",
  nik,
  nama: `Nama ${nik}`,
  data: { HM: "22", SAKIT: "1" },
  ...extra,
})

const CAT = (n: string) => `ATT_COMPARE_CATEGORY_${n}`
const item = (nik: string, extra: Record<string, unknown> = {}) => ({ nik, nama: `Nama ${nik}`, diffs: [], otherDivision: "", ...extra })

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const calls = (re: RegExp) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => re.test(u))
const listCalls = () => calls(/\/attendance\/snapshots\?/)
const rowCalls = () => calls(/\/snapshots\/\d+\/rows/)
const compareCalls = () => calls(/\/attendance\/compare/)

interface Mocks {
  list?: (url: string) => unknown
  header?: (url: string) => unknown
  rows?: (url: string) => unknown
  compare?: (url: string) => unknown
}

function mockApi(m: Mocks = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (/\/attendance\/compare/.test(url)) return (m.compare ?? (() => ({ base: OK, groups: [], snapshotId: 0 })))(url)
    if (/\/snapshots\/\d+\/rows/.test(url)) return (m.rows ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
    if (/\/snapshots\/\d+/.test(url)) return (m.header ?? (() => ({ base: OK, data: snapshot(5) })))(url)
    return (m.list ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
  })
}

// jsdom lacks the pointer/scroll APIs Radix Select calls when it opens.
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("AttendancePageClient - snapshots", () => {
  it("asks for a company before listing, has no write buttons and shows the CLI hint", async () => {
    mockApi()
    wrap(<AttendancePageClient />)
    expect(await screen.findByText("Select a company to list its attendance snapshots.")).toBeTruthy()
    expect(listCalls()).toHaveLength(0)
    for (const name of [/create/i, /^sync/i, /pull/i, /save/i, /upload/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull()
    }
    expect(screen.getByText(/sync att -company/)).toBeTruthy()
  })

  it("lists the snapshots of the company with filters in the query string", async () => {
    urlState.initial = { company: "1", division: "SOLO", yymm: "2026-11" }
    mockApi({ list: () => ({ base: OK, data: [snapshot(6), snapshot(5, { source: "LEGACY", locked: true, runIds: [] })], nextCursor: "" }) })
    wrap(<AttendancePageClient />)
    expect(await screen.findByText("#6")).toBeTruthy()
    expect(screen.getByText("#5")).toBeTruthy()
    expect(screen.getByText("LEGACY")).toBeTruthy()
    expect(screen.getAllByText("REKAP 120 / ADD 3")).toHaveLength(2)
    const url = listCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("division=SOLO")
    expect(url).toContain("yymm=202611")
    expect(rowCalls()).toHaveLength(0)
  })

  it("pages the list with the cursor and appends the next page", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: (url) =>
        url.includes("cursor=c1")
          ? { base: OK, data: [snapshot(3)], nextCursor: "" }
          : { base: OK, data: [snapshot(4)], nextCursor: "c1" },
    })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    expect(await screen.findByText("#4")).toBeTruthy()
    expect(screen.queryByText("#3")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(await screen.findByText("#3")).toBeTruthy()
    expect(screen.getByText("#4")).toBeTruthy()
    expect(listCalls().some((u) => u.includes("cursor=c1"))).toBe(true)
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("opens the detail: header, rows, NIK filter in the query string and Load more", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => ({ base: OK, data: [snapshot(5)], nextCursor: "" }),
      rows: (url) =>
        url.includes("cursor=r1")
          ? { base: OK, data: [snapRow("N0003")], nextCursor: "" }
          : { base: OK, data: [snapRow("N0001"), snapRow("N0002", { kind: "ADD", premiFail: 1 })], nextCursor: "r1" },
    })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    await user.click(await screen.findByRole("button", { name: "Detail snapshot 5" }))
    expect(await screen.findByText("N0001")).toBeTruthy()
    expect(screen.getByText(/Checksum abc123/)).toBeTruthy()
    expect(screen.getByText("Nama N0002")).toBeTruthy()
    expect(rowCalls()[0]).toContain("/snapshots/5/rows")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(await screen.findByText("N0003")).toBeTruthy()
    expect(screen.getByText("N0001")).toBeTruthy()

    await user.type(screen.getByLabelText("NIK"), "N0009")
    await waitFor(() => expect(rowCalls().some((u) => u.includes("nik=N0009"))).toBe(true))
  })

  it("shows an access message on 403 in the list", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<AttendancePageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })

  it("shows an access message on 403 in the snapshot detail", async () => {
    urlState.initial = { company: "1", snap: "5" }
    mockApi({
      list: () => ({ base: OK, data: [snapshot(5)], nextCursor: "" }),
      header: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<AttendancePageClient />)
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("do not have access"))).toBe(true))
  })
})

describe("AttendancePageClient - compare", () => {
  const groups = [
    { category: CAT("NEW_IN_HRIS"), count: 2, truncated: false, items: [item("N1"), item("N2")] },
    { category: CAT("MISSING_IN_HRIS"), count: 0, truncated: false, items: [] },
    { category: CAT("DIVISION_MISMATCH"), count: 1, truncated: false, items: [item("N3", { otherDivision: "JAKARTA" })] },
    {
      category: CAT("CHANGED"),
      count: 2500,
      truncated: true,
      items: [item("N1", { diffs: [{ column: "HM", oldValue: "", newValue: "22" }] }), item("N4", { diffs: [{ column: "SAKIT", oldValue: "1", newValue: "2" }] })],
    },
    { category: CAT("DERIVED_DIFF"), count: 0, truncated: false, items: [] },
  ]

  it("does not call the compare before the click and keeps the button disabled until inputs are valid", async () => {
    urlState.initial = { tab: "compare", company: "1" }
    mockApi()
    wrap(<AttendancePageClient />)
    const btn = await screen.findByRole("button", { name: "Compare" })
    expect((btn as HTMLButtonElement).disabled).toBe(true)
    expect(compareCalls()).toHaveLength(0)
    expect(listCalls()).toHaveLength(0)
  })

  it("runs the compare on click and shows counts, categories (overlap note) and old -> new columns", async () => {
    urlState.initial = { tab: "compare", company: "1", division: "SOLO", yymm: "202611" }
    mockApi({ compare: () => ({ base: OK, groups, snapshotId: 7 }) })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    const btn = await screen.findByRole("button", { name: "Compare" })
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false))
    expect(compareCalls()).toHaveLength(0)
    await user.click(btn)

    expect(await screen.findByText(/latest SYNC snapshot #7/)).toBeTruthy()
    expect(compareCalls()).toHaveLength(1)
    expect(compareCalls()[0]).toContain("company_id=1")
    expect(compareCalls()[0]).toContain("yymm=202611")
    expect(compareCalls()[0]).toContain("division=SOLO")
    expect(within(screen.getByRole("button", { name: "Category Changed" })).getByText("2500")).toBeTruthy()
    expect(within(screen.getByRole("button", { name: "Category New in HRIS" })).getByText("2")).toBeTruthy()
    expect(screen.getByText(/Categories overlap/)).toBeTruthy()
    expect(screen.getByText(/different SYNC snapshot/)).toBeTruthy()
    // default category = New in HRIS
    expect(screen.getByText("N2")).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "Category Division mismatch" }))
    expect(await screen.findByText("JAKARTA")).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "Category Changed" }))
    expect(await screen.findByText("SAKIT")).toBeTruthy()
    expect(screen.getByText("(empty)")).toBeTruthy()
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toContain("first 2")
    expect(alert.textContent).toContain("2500")
    expect(compareCalls()).toHaveLength(1)
  })

  it("explains the empty Changed category when there is no SYNC snapshot", async () => {
    urlState.initial = { tab: "compare", company: "1", division: "SOLO", yymm: "202611" }
    mockApi({ compare: () => ({ base: OK, groups: [], snapshotId: 0 }) })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    const btn = await screen.findByRole("button", { name: "Compare" })
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false))
    await user.click(btn)
    expect(await screen.findByText(/no SYNC snapshot for this period/)).toBeTruthy()
    expect(screen.getByText("No differences")).toBeTruthy()
  })

  it("hides a stale result once the period changes", async () => {
    urlState.initial = { tab: "compare", company: "1", division: "SOLO", yymm: "202611" }
    mockApi({ compare: () => ({ base: OK, groups, snapshotId: 7 }) })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    const btn = await screen.findByRole("button", { name: "Compare" })
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false))
    await user.click(btn)
    await screen.findByText(/latest SYNC snapshot #7/)
    await user.type(screen.getByLabelText("Period (yyyymm)"), "0")
    await waitFor(() => expect(screen.queryByText(/latest SYNC snapshot #7/)).toBeNull())
  })

  it("shows an access message when the compare is forbidden", async () => {
    urlState.initial = { tab: "compare", company: "1", division: "SOLO", yymm: "202611" }
    mockApi({
      compare: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    const user = userEvent.setup()
    wrap(<AttendancePageClient />)
    const btn = await screen.findByRole("button", { name: "Compare" })
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false))
    await user.click(btn)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })
})
