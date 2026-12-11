// T116: component list (rows, filters -> query string, cursor, 403) and component detail (all fields, base link, 404).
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

// URL state replaced by plain React state so filters can be driven without a router.
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>(defaultValues),
}))

import { ApiError } from "@/lib/api"
import ComponentsPageClient from "@/app/(dashboard)/hr/payroll/components/components-page-client"
import ComponentDetailClient from "@/app/(dashboard)/hr/payroll/components/[sysid]/component-detail-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const comp = (sysid: number, code: string, name: string, extra: Record<string, unknown> = {}) => ({
  sysid,
  companyId: 1,
  code,
  type: "T",
  name,
  scopeDivisions: [],
  tags: [],
  taxClass: "TAXABLE",
  status: "ACTIVE",
  validFrom: 202601,
  validTo: 0,
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const listCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/components"))

function mockApi(components: (url: string) => unknown) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    return components(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("ComponentsPageClient", () => {
  it("renders rows with a link to the detail page", async () => {
    mockApi(() => ({
      base: OK,
      data: [comp(7, "T001", "Gaji Pokok"), comp(8, "P032", "Potongan", { type: "P", scopeDivisions: ["SOLO"], status: "RETIRED" })],
      nextCursor: "",
    }))
    wrap(<ComponentsPageClient />)
    const link = await screen.findByRole("link", { name: "T001" })
    expect(link.getAttribute("href")).toBe("/hr/payroll/components/7")
    expect(screen.getByText("Gaji Pokok")).toBeTruthy()
    expect(screen.getByText("RETIRED")).toBeTruthy()
    expect(screen.getByText("SOLO")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("turns the search text into the query string", async () => {
    mockApi(() => ({ base: OK, data: [comp(7, "T001", "Gaji Pokok")], nextCursor: "" }))
    const user = userEvent.setup()
    wrap(<ComponentsPageClient />)
    await screen.findByText("Gaji Pokok")
    await user.type(screen.getByLabelText("Search code or name"), "gaj")
    await waitFor(() => expect(listCalls().some((u) => u.includes("q=gaj"))).toBe(true))
  })

  it("loads the next page with the cursor and appends rows", async () => {
    mockApi((url) =>
      url.includes("cursor=c1")
        ? { base: OK, data: [comp(8, "T002", "Tunjangan")], nextCursor: "" }
        : { base: OK, data: [comp(7, "T001", "Gaji Pokok")], nextCursor: "c1" }
    )
    const user = userEvent.setup()
    wrap(<ComponentsPageClient />)
    await screen.findByText("Gaji Pokok")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("Tunjangan")
    expect(screen.getByText("Gaji Pokok")).toBeTruthy()
    expect(listCalls().some((u) => u.includes("cursor=c1"))).toBe(true)
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("shows an access message on 403", async () => {
    mockApi(() => {
      throw new ApiError("forbidden", 403)
    })
    wrap(<ComponentsPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })
})

describe("ComponentDetailClient", () => {
  it("shows every field and links the base component", async () => {
    apiGet.mockResolvedValue({
      base: OK,
      data: comp(7, "T010", "Lembur", {
        scopeDivisions: ["SOLO", "JAKARTA"],
        currency: "IDR",
        defaultSts: "D",
        subsidyEligible: true,
        fixIncome: "Y",
        includeInEstimate: true,
        tags: ["bpjs_base", "ot"],
        serial: 12,
        baseComponentSysid: 3,
        validTo: 202712,
        etag: "e1",
      }),
    })
    wrap(<ComponentDetailClient sysid={7} />)
    await screen.findByText("SOLO, JAKARTA")
    expect(apiGet.mock.calls[0][0]).toBe("/api/v1/payroll/components/7")
    expect(screen.getByText("bpjs_base, ot")).toBeTruthy()
    expect(screen.getByText("12")).toBeTruthy()
    expect(screen.getByText("2026-01")).toBeTruthy()
    expect(screen.getByText("2027-12")).toBeTruthy()
    expect(screen.getByText("TAXABLE")).toBeTruthy()
    const base = screen.getByRole("link", { name: "#3" })
    expect(base.getAttribute("href")).toBe("/hr/payroll/components/3")
  })

  it("shows the access message on 403", async () => {
    apiGet.mockRejectedValue(new ApiError("forbidden", 403))
    wrap(<ComponentDetailClient sysid={7} />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })

  it("shows not-found when the component is absent", async () => {
    apiGet.mockResolvedValue({ base: OK })
    wrap(<ComponentDetailClient sysid={7} />)
    expect(await screen.findByText("Component not found")).toBeTruthy()
  })
})
