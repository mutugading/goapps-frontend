// T117: company list → divisions of the opened company; 403 messages; no write controls.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

import { ApiError } from "@/lib/api"
import CompaniesPageClient from "@/app/(dashboard)/hr/payroll/companies/companies-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const companies = [
  { companyId: 1, code: "MGT", name: "PT Mutu Gading", npwp: "01.***.***.*-***.000", baseCurrency: "IDR", active: true, etag: "e1" },
  { companyId: 2, code: "OLD", name: "PT Lama", npwp: "", baseCurrency: "USD", active: false, etag: "e2" },
]

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = []
})

describe("CompaniesPageClient", () => {
  it("lists companies as sent and has no write controls", async () => {
    apiGet.mockResolvedValue({ base: OK, data: companies })
    wrap(<CompaniesPageClient />)
    expect(await screen.findByText("PT Mutu Gading")).toBeTruthy()
    expect(apiGet.mock.calls[0][0]).toBe("/api/v1/payroll/companies")
    expect(screen.getByText("01.***.***.*-***.000")).toBeTruthy()
    expect(screen.getByText("USD")).toBeTruthy()
    expect(screen.getByText("Active")).toBeTruthy()
    expect(screen.getByText("Inactive")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /add|create|edit|new/i })).toBeNull()
    expect(screen.queryByText(/^Divisions of/)).toBeNull()
  })

  it("opens a company to list its divisions, and closes it again", async () => {
    apiGet.mockImplementation(async (path: string) =>
      path === "/api/v1/payroll/companies"
        ? { base: OK, data: companies }
        : path.endsWith("/report-divisions")
          ? { base: OK, data: [] }
          : { base: OK, data: [{ companyId: 1, code: "SOLO", name: "Divisi Solo", etag: "d1" }] }
    )
    const user = userEvent.setup()
    wrap(<CompaniesPageClient />)
    await user.click(await screen.findByRole("button", { name: "Show divisions of MGT" }))
    expect(await screen.findByText("Divisi Solo")).toBeTruthy()
    expect(screen.getByText("Divisions of MGT")).toBeTruthy()
    expect(apiGet.mock.calls.map((c) => c[0])).toContain("/api/v1/payroll/companies/1/divisions")

    await user.click(screen.getByRole("button", { name: "Hide divisions of MGT" }))
    expect(screen.queryByText("Divisi Solo")).toBeNull()
  })

  it("shows an empty message for a company without divisions", async () => {
    apiGet.mockImplementation(async (path: string) =>
      path === "/api/v1/payroll/companies" ? { base: OK, data: companies } : { base: OK, data: [] }
    )
    const user = userEvent.setup()
    wrap(<CompaniesPageClient />)
    await user.click(await screen.findByRole("button", { name: "Show divisions of OLD" }))
    expect(await screen.findByText("No divisions found")).toBeTruthy()
  })

  it("shows an access message on 403 for companies and for divisions", async () => {
    apiGet.mockRejectedValueOnce(new ApiError("forbidden", 403))
    const first = wrap(<CompaniesPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access to companies")
    first.unmount()

    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/payroll/companies") return { base: OK, data: companies }
      if (path.endsWith("/report-divisions")) return { base: OK, data: [] }
      throw new ApiError("forbidden", 403)
    })
    const user = userEvent.setup()
    wrap(<CompaniesPageClient />)
    await user.click(await screen.findByRole("button", { name: "Show divisions of MGT" }))
    const a2 = await screen.findByRole("alert")
    expect(a2.textContent).toContain("do not have access to divisions")
  })
})
