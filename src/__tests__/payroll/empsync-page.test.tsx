// T189: /hr/payroll/employees/sync: company first, run list, detail with category filter, cursor, 403, read-only (synthetic data).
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
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import SyncPageClient from "@/app/(dashboard)/hr/payroll/employees/sync/sync-page-client"
import { formatSyncCounts, syncRunMode } from "@/components/payroll"

// Radix Select in jsdom.
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const run = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  division: "",
  hrisCompany: "MGT",
  runAt: "2026-12-10T03:04:05Z",
  apply: false,
  applied: false,
  hrisRows: 1300,
  payrollRows: 1290,
  overLimit: false,
  counts: { UPDATE: 3, VALUE_DIFF: 12 },
  actor: `op${id}`,
  ...extra,
})
const item = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  division: "SOLO",
  category: "VALUE_DIFF",
  nik: `NIK${id}`,
  field: "npwp",
  oldValue: "***",
  newValue: "***",
  note: "",
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const listCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => /employee-sync-runs\?/.test(u))
const detailCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => /employee-sync-runs\/\d+/.test(u))

function mockApi(opts: { list?: (url: string) => unknown; detail?: (url: string) => unknown } = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (/employee-sync-runs\/\d+/.test(url)) return (opts.detail ?? (() => ({ base: OK, run: run(7), items: [], nextCursor: "" })))(url)
    return (opts.list ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("helpers", () => {
  it("formatSyncCounts sorts categories and drops zeros", () => {
    expect(formatSyncCounts({ VALUE_DIFF: 12, UPDATE: 3, CREATE: 0 })).toBe("UPDATE 3 / VALUE_DIFF 12")
    expect(formatSyncCounts({})).toBe("-")
  })
  it("syncRunMode", () => {
    expect(syncRunMode({ apply: false, applied: false, overLimit: false }).label).toBe("Dry-run")
    expect(syncRunMode({ apply: true, applied: true, overLimit: false }).label).toBe("Applied")
    expect(syncRunMode({ apply: true, applied: false, overLimit: true }).label).toBe("Over limit")
    expect(syncRunMode({ apply: true, applied: false, overLimit: false }).label).toBe("Not applied")
  })
})

describe("SyncPageClient", () => {
  it("asks for a company before listing and has no write buttons", async () => {
    mockApi()
    wrap(<SyncPageClient />)
    expect(await screen.findByText("Select a company to list its sync runs.")).toBeTruthy()
    expect(listCalls()).toHaveLength(0)
    for (const name of [/create/i, /save/i, /delete/i, /apply/i]) expect(screen.queryByRole("button", { name })).toBeNull()
  })

  it("lists runs with mode and per-category counts, querying by company", async () => {
    urlState.initial = { company: "1" }
    mockApi({ list: () => ({ base: OK, data: [run(9), run(8, { apply: true, applied: true })], nextCursor: "" }) })
    wrap(<SyncPageClient />)
    expect(await screen.findByText("op9")).toBeTruthy()
    expect(screen.getByText("Dry-run")).toBeTruthy()
    expect(screen.getByText("Applied")).toBeTruthy()
    expect(screen.getAllByText("UPDATE 3 / VALUE_DIFF 12").length).toBe(2)
    expect(listCalls()[0]).toContain("company_id=1")
    expect(listCalls()[0]).toContain("limit=50")
  })

  it("opens a run: items in the table and the category filter refetches", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => ({ base: OK, data: [run(7)], nextCursor: "" }),
      detail: (url) =>
        url.includes("category=UPDATE")
          ? { base: OK, run: run(7), items: [item(2, { category: "UPDATE", nik: "NIKUPD", field: "nama" })], nextCursor: "" }
          : { base: OK, run: run(7), items: [item(1)], nextCursor: "" },
    })
    const user = userEvent.setup()
    wrap(<SyncPageClient />)
    await user.click(await screen.findByRole("button", { name: "Detail run 7" }))
    expect(await screen.findByText("Run #7")).toBeTruthy()
    expect(await screen.findByText("NIK1")).toBeTruthy()
    expect(detailCalls()[0]).toContain("/employee-sync-runs/7?")
    expect(detailCalls()[0]).toContain("company_id=1")
    expect(detailCalls()[0]).not.toContain("category=")
    await user.click(screen.getByRole("combobox", { name: "Category" }))
    await user.click(await screen.findByRole("option", { name: "UPDATE" }))
    expect(await screen.findByText("NIKUPD")).toBeTruthy()
    expect(detailCalls().some((u) => u.includes("category=UPDATE"))).toBe(true)
    await user.click(screen.getByRole("button", { name: "Close detail" }))
    await waitFor(() => expect(screen.queryByText("Run #7")).toBeNull())
  })

  it("loads the next page of runs with the cursor and appends rows", async () => {
    urlState.initial = { company: "1" }
    mockApi({ list: (url) => (url.includes("cursor=c1") ? { base: OK, data: [run(5)], nextCursor: "" } : { base: OK, data: [run(9)], nextCursor: "c1" }) })
    const user = userEvent.setup()
    wrap(<SyncPageClient />)
    await screen.findByText("op9")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("op5")
    expect(screen.getByText("op9")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("shows the permission message on 403", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<SyncPageClient />)
    expect((await screen.findByRole("alert")).textContent).toContain("payroll.employee.sync.view")
  })
})
