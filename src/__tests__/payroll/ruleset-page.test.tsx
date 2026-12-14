// T152: /hr/payroll/rule-sets: rule set list, detail (constants + components), division filter -> query string, 403.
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

// URL state replaced by plain React state; `urlState.initial` stands for the query string the page is opened with.
const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import RuleSetsPageClient from "@/app/(dashboard)/hr/payroll/rule-sets/rule-sets-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const ruleSet = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `RS ${id}`,
  effectiveFrom: 202701,
  legacyCompat: true,
  status: "ACTIVE",
  approvedBy: "admin",
  approvedAt: "2026-12-01T03:04:05Z",
  ...extra,
})

const constant = (key: string, value: string, division = "", effective = true) => ({ key, value, division, effective })
const component = (id: number, extra: Record<string, unknown> = {}) => ({
  type: "Tunjangan",
  id,
  name: `Komponen ${id}`,
  division: "",
  formula: "FIXED",
  paramsJson: '{"rate":"0.05","cap":100}',
  remarkTpl: "",
  effective: true,
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const calls = (re: RegExp) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => re.test(u))
const listCalls = () => calls(/\/rule-sets\?/)
const detailCalls = () => calls(/\/rule-sets\/\d+/)

interface Mocks {
  list?: (url: string) => unknown
  detail?: (url: string) => unknown
}

function mockApi(m: Mocks = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (/\/rule-sets\/\d+/.test(url)) {
      return (m.detail ?? (() => ({ base: OK, data: ruleSet(3), constants: [], components: [] })))(url)
    }
    return (m.list ?? (() => ({ base: OK, data: [] })))(url)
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

describe("RuleSetsPageClient", () => {
  it("asks for a company before listing and has no write buttons", async () => {
    mockApi()
    wrap(<RuleSetsPageClient />)
    expect(await screen.findByText("Select a company to list its rule sets.")).toBeTruthy()
    expect(listCalls()).toHaveLength(0)
    for (const name of [/create/i, /clone/i, /activate/i, /approve/i, /save/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull()
    }
  })

  it("lists the rule sets of the company in the URL", async () => {
    urlState.initial = { company: "1" }
    mockApi({ list: () => ({ base: OK, data: [ruleSet(4, { status: "DRAFT", approvedBy: "", approvedAt: "" }), ruleSet(3)] }) })
    wrap(<RuleSetsPageClient />)
    expect(await screen.findByText("#4")).toBeTruthy()
    expect(screen.getByText("RS 3")).toBeTruthy()
    expect(screen.getByText("DRAFT")).toBeTruthy()
    expect(screen.getAllByText("2027-01")).toHaveLength(2)
    expect(listCalls()[0]).toContain("company_id=1")
    expect(detailCalls()).toHaveLength(0)
  })

  it("opens the detail with constants and components, params formatted as JSON", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => ({ base: OK, data: [ruleSet(3)] }),
      detail: () => ({
        base: OK,
        data: ruleSet(3),
        constants: [constant("UMK", "1234567.500000"), constant("BPJS_CAP", "12000000.000000", "SOLO")],
        components: [component(7)],
      }),
    })
    const user = userEvent.setup()
    wrap(<RuleSetsPageClient />)
    await user.click(await screen.findByRole("button", { name: "Detail rule set 3" }))
    expect(await screen.findByText("UMK")).toBeTruthy()
    expect(screen.getByText("1234567.500000")).toBeTruthy()
    expect(screen.getByText("BPJS_CAP")).toBeTruthy()
    expect(detailCalls()[0]).toContain("/rule-sets/3")
    expect(detailCalls()[0]).toContain("company_id=1")
    expect(detailCalls()[0]).not.toContain("division")

    await user.click(screen.getByRole("tab", { name: /Components/ }))
    expect(await screen.findByText("7 - Komponen 7")).toBeTruthy()
    expect(screen.getByText("FIXED")).toBeTruthy()
    const pre = screen.getByText(/"rate": "0.05"/)
    expect(pre.tagName).toBe("PRE")
    expect(pre.textContent).toBe(JSON.stringify({ rate: "0.05", cap: 100 }, null, 2))
  })

  it("puts the division filter in the query string and marks used / overridden rows", async () => {
    urlState.initial = { company: "1", rs: "3" }
    mockApi({
      list: () => ({ base: OK, data: [ruleSet(3)] }),
      detail: (url) =>
        url.includes("division=SOLO")
          ? { base: OK, data: ruleSet(3), constants: [constant("UMK", "1.000000", "", false), constant("UMK", "2.000000", "SOLO", true)], components: [] }
          : { base: OK, data: ruleSet(3), constants: [constant("UMK", "1.000000"), constant("UMK", "2.000000", "SOLO")], components: [] },
    })
    const user = userEvent.setup()
    wrap(<RuleSetsPageClient />)
    await screen.findByText("1.000000")
    expect(screen.queryByText("Overridden")).toBeNull()
    await user.click(screen.getByLabelText("Division"))
    await user.click(await screen.findByRole("option", { name: "SOLO" }))
    await waitFor(() => expect(detailCalls().some((u) => u.includes("division=SOLO"))).toBe(true))
    expect(await screen.findByText("Overridden")).toBeTruthy()
    expect(screen.getByText("Used")).toBeTruthy()
  })

  it("shows an access message on 403 in the list", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      list: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<RuleSetsPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })

  it("shows an access message on 403 in the detail", async () => {
    urlState.initial = { company: "1", rs: "3" }
    mockApi({
      list: () => ({ base: OK, data: [ruleSet(3)] }),
      detail: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<RuleSetsPageClient />)
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("do not have access"))).toBe(true))
  })
})
