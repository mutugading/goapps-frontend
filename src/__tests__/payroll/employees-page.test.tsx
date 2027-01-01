// T114: employee list page (rows, filters -> query string, cursor "Load more", 403) and the hub links.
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
import EmployeesPageClient from "@/app/(dashboard)/hr/payroll/employees/employees-page-client"
import PayrollHubPage from "@/app/(dashboard)/hr/payroll/page"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const emp = (id: number, nik: string, nama: string, sts = 2) => ({
  id,
  nik,
  nama,
  division: "SOLO",
  level: "L3",
  taxId: "K1",
  stsPayroll: sts,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const employeeCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/employees"))

function mockApi(employees: (url: string) => unknown) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.includes("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    return employees(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("EmployeesPageClient", () => {
  it("renders rows with a link to the detail page", async () => {
    mockApi(() => ({ base: OK, data: [emp(1, "T0001", "Budi"), emp(2, "T0002", "Sari", 1)], nextCursor: "" }))
    wrap(<EmployeesPageClient />)
    const link = await screen.findByRole("link", { name: "T0001" })
    expect(link.getAttribute("href")).toBe("/hr/payroll/employees/T0001")
    expect(screen.getByText("Budi")).toBeTruthy()
    expect(screen.getByText("Sari")).toBeTruthy()
    expect(screen.getByText("Inactive")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
    // default: active only (sts_payroll=2, snake_case from buildQueryString)
    expect(employeeCalls()[0]).toContain("sts_payroll=2")
  })

  it("turns the search text into the query string", async () => {
    mockApi(() => ({ base: OK, data: [emp(1, "T0001", "Budi")], nextCursor: "" }))
    const user = userEvent.setup()
    wrap(<EmployeesPageClient />)
    await screen.findByText("Budi")
    await user.type(screen.getByLabelText("Search NIK or name"), "bud")
    await waitFor(() => expect(employeeCalls().some((u) => u.includes("q=bud"))).toBe(true))
  })

  it("loads the next page with the cursor and appends rows", async () => {
    mockApi((url) =>
      url.includes("cursor=c1")
        ? { base: OK, data: [emp(2, "T0002", "Sari")], nextCursor: "" }
        : { base: OK, data: [emp(1, "T0001", "Budi")], nextCursor: "c1" }
    )
    const user = userEvent.setup()
    wrap(<EmployeesPageClient />)
    await screen.findByText("Budi")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("Sari")
    expect(screen.getByText("Budi")).toBeTruthy()
    expect(employeeCalls().some((u) => u.includes("cursor=c1"))).toBe(true)
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("shows an access message on 403", async () => {
    mockApi(() => {
      throw new ApiError("forbidden", 403)
    })
    wrap(<EmployeesPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })
})

describe("PayrollHubPage", () => {
  it("links to every payroll screen without loading data", () => {
    render(<PayrollHubPage />)
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"))
    expect(hrefs).toEqual([
      "/hr/payroll/runs",
      "/hr/payroll/periods",
      "/hr/payroll/employees",
      "/hr/payroll/components",
      "/hr/payroll/templates",
      "/hr/payroll/companies",
      "/hr/payroll/gl",
      "/hr/payroll/distribution",
      "/hr/payroll/rule-sets",
      "/hr/payroll/attendance",
      "/hr/payroll/audit",
      "/hr/payroll/subsidy",
      "/hr/payroll/additions",
      "/hr/payroll/calendar",
      "/hr/payroll/employees/sync",
    ])
    expect(apiGet).not.toHaveBeenCalled()
  })
})
