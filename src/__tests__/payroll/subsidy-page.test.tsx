// T160: /hr/payroll/subsidy: tab Rules (priority order, text expressions, masked nominal), tab Overrides (period required, filters, cursor), 403, read-only.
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
import SubsidyPageClient from "@/app/(dashboard)/hr/payroll/subsidy/subsidy-page-client"
import { formatSubsidyBasis, formatSubsidyValidity } from "@/components/payroll"
import type { SubsidyRule } from "@/types/generated/payroll/v1/subsidy"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const rule = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  name: `Rule ${id}`,
  validFrom: 202601,
  validTo: 0,
  priority: id,
  divisions: [],
  depts: [],
  levels: [],
  employmentStatus: [],
  conditionExpr: "level >= 5 && ctx.thr == 0",
  basisKind: "COMPONENTS_PERIOD",
  basisPeriodYymm: 0,
  basisFallback: "CURRENT",
  basisTag: "",
  limitAmount: "5000000",
  subsidyKind: "PERCENT_PPH",
  subsidyValue: "50",
  subsidyExpr: "min(pph, limit)",
  targetComponentSysid: 7,
  targetComponentName: "Tunjangan PPh",
  status: "ACTIVE",
  changeReason: "",
  createdBy: "u1",
  approvedBy: "u2",
  approvedAt: "2026-01-02T03:04:05Z",
  appliesTo: "SALARY",
  ...extra,
})

const override = (nik: string, extra: Record<string, unknown> = {}) => ({
  yymm: 202611,
  companyId: 1,
  division: "SOLO",
  nik,
  ruleId: 3,
  ruleName: "Rule 3",
  action: "AMOUNT",
  amount: "250000",
  reason: "manual",
  createdBy: "u1",
  approvedBy: "u2",
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const callsOf = (re: RegExp) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => re.test(u))
const ruleCalls = () => callsOf(/\/subsidy-rules/)
const overrideCalls = () => callsOf(/\/subsidy-overrides/)

function mockApi(h: { rules?: (url: string) => unknown; overrides?: (url: string) => unknown } = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (url.includes("/subsidy-rules")) return (h.rules ?? (() => ({ base: OK, data: [] })))(url)
    if (url.includes("/subsidy-overrides")) return (h.overrides ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
    return { base: OK, data: [] }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("SubsidyPageClient: rules", () => {
  it("asks for a company before listing and has no write buttons", async () => {
    mockApi()
    wrap(<SubsidyPageClient />)
    expect(await screen.findByText("Select a company to list its subsidy rules.")).toBeTruthy()
    expect(ruleCalls()).toHaveLength(0)
    for (const name of [/create/i, /save/i, /delete/i, /approve/i, /submit/i]) expect(screen.queryByRole("button", { name })).toBeNull()
  })

  it("lists rules in the order sent, expressions as text, nominal as sent", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      rules: () => ({
        base: OK,
        data: [rule(1), rule(2, { status: "RETIRED", validTo: 202612, conditionExpr: "", limitAmount: "***", subsidyValue: "***" })],
      }),
    })
    wrap(<SubsidyPageClient />)
    expect(await screen.findByText("Rule 1")).toBeTruthy()
    const names = screen.getAllByText(/^Rule \d$/).map((e) => e.textContent)
    expect(names).toEqual(["Rule 1", "Rule 2"])
    const expr = screen.getByText("level >= 5 && ctx.thr == 0")
    expect(expr.tagName).toBe("CODE")
    expect(screen.getAllByText("min(pph, limit)")).toHaveLength(2)
    expect(screen.getByText("5.000.000")).toBeTruthy()
    expect(screen.getAllByText("***").length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText("2026-01 to 2026-12")).toBeTruthy()
    expect(screen.getByText("RETIRED")).toBeTruthy()
    expect(ruleCalls()[0]).toContain("company_id=1")
    expect(overrideCalls()).toHaveLength(0)
  })

  it("turns the filters in the URL into the query string", async () => {
    urlState.initial = { company: "1", status: "ACTIVE", appliesTo: "THR", yymm: "2026-11" }
    mockApi({ rules: () => ({ base: OK, data: [rule(1)] }) })
    wrap(<SubsidyPageClient />)
    await screen.findByText("Rule 1")
    const url = ruleCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("status=ACTIVE")
    expect(url).toContain("applies_to=THR")
    expect(url).toContain("yymm=202611")
  })

  it("shows an access message on 403", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      rules: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<SubsidyPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
    expect(alert.textContent).toContain("payroll.report.data.view")
  })
})

describe("SubsidyPageClient: overrides", () => {
  it("needs a company and a period before querying", async () => {
    urlState.initial = { tab: "overrides", company: "1" }
    mockApi()
    wrap(<SubsidyPageClient />)
    expect(await screen.findByText("Choose a company and a period (yyyymm) to list the subsidy overrides.")).toBeTruthy()
    expect(overrideCalls()).toHaveLength(0)
    expect(ruleCalls()).toHaveLength(0)
  })

  it("lists overrides with the filters in the query string and the masked amount as sent", async () => {
    urlState.initial = { tab: "overrides", company: "1", yymm: "202611", division: "SOLO", nik: " 1001 " }
    mockApi({ overrides: () => ({ base: OK, data: [override("1001"), override("1002", { action: "EXCLUDE", amount: "" }), override("1003", { amount: "***" })], nextCursor: "" }) })
    wrap(<SubsidyPageClient />)
    expect(await screen.findByText("1001")).toBeTruthy()
    const url = overrideCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("yymm=202611")
    expect(url).toContain("division=SOLO")
    expect(url).toContain("nik=1001")
    expect(url).toContain("limit=50")
    expect(screen.getByText("250.000")).toBeTruthy()
    expect(screen.getByText("***")).toBeTruthy()
    expect(screen.getByText("EXCLUDE")).toBeTruthy()
  })

  it("typing in the NIK filter refetches", async () => {
    urlState.initial = { tab: "overrides", company: "1", yymm: "202611" }
    mockApi({ overrides: () => ({ base: OK, data: [override("1001")], nextCursor: "" }) })
    const user = userEvent.setup()
    wrap(<SubsidyPageClient />)
    await screen.findByText("1001")
    expect(overrideCalls()[0]).not.toContain("nik=")
    await user.type(screen.getByLabelText("NIK"), "77")
    await waitFor(() => expect(overrideCalls().some((u) => u.includes("nik=77"))).toBe(true))
  })

  it("loads the next page with the cursor and appends rows", async () => {
    urlState.initial = { tab: "overrides", company: "1", yymm: "202611" }
    mockApi({
      overrides: (url) =>
        url.includes("cursor=c1") ? { base: OK, data: [override("2002")], nextCursor: "" } : { base: OK, data: [override("1001")], nextCursor: "c1" },
    })
    const user = userEvent.setup()
    wrap(<SubsidyPageClient />)
    await screen.findByText("1001")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("2002")
    expect(screen.getByText("1001")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("shows an access message on 403", async () => {
    urlState.initial = { tab: "overrides", company: "1", yymm: "202611" }
    mockApi({
      overrides: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<SubsidyPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })

  it("switches tab through the tab buttons", async () => {
    urlState.initial = { company: "1" }
    mockApi({ rules: () => ({ base: OK, data: [rule(1)] }) })
    const user = userEvent.setup()
    wrap(<SubsidyPageClient />)
    await screen.findByText("Rule 1")
    await user.click(screen.getByRole("tab", { name: "Overrides" }))
    expect(await screen.findByText("Choose a company and a period (yyyymm) to list the subsidy overrides.")).toBeTruthy()
  })
})

describe("subsidy format helpers", () => {
  it("formats validity and basis", () => {
    expect(formatSubsidyValidity(202601, 0)).toBe("2026-01 to -")
    expect(formatSubsidyValidity(0, 0)).toBe("- to -")
    expect(formatSubsidyBasis(rule(1) as unknown as SubsidyRule)).toBe("COMPONENTS_PERIOD (fallback CURRENT)")
    expect(formatSubsidyBasis(rule(1, { basisPeriodYymm: 202601, basisTag: "thr" }) as unknown as SubsidyRule)).toBe("COMPONENTS_PERIOD (202601, fallback CURRENT) [thr]")
  })
})
