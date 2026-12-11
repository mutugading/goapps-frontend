// T115: "Components" tab on the employee detail: masked amount as-is, frozen filter, valid 0 = "-", 403 message.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})
vi.mock("@/providers/permission-provider", () => ({ usePermissionContext: () => ({ hasPermission: () => false }) }))

import { ApiError } from "@/lib/api"
import { EmployeeComponentsTable, formatValidity } from "@/components/payroll"
import EmployeeDetailClient from "@/app/(dashboard)/hr/payroll/employees/[nik]/employee-detail-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const comp = (sysid: number, code: string, over: Record<string, unknown> = {}) => ({
  componentSysid: sysid,
  componentCode: code,
  componentName: `Name ${code}`,
  sts: "F",
  tax: 1,
  amount: "1500000",
  taxPaidCompany: "N",
  frzFlag: 2,
  source: "TEMPLATE",
  validFrom: 0,
  validTo: 0,
  ...over,
})

const ITEMS = [
  comp(1, "GAPOK", { amount: "***", validFrom: 202601 }),
  comp(2, "TUNJ", { source: "MANUAL", validFrom: 202601, validTo: 202612 }),
  comp(3, "OLDALW", { frzFlag: 1 }),
]

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("formatValidity", () => {
  it("shows 0 as '-' and yymm as yyyy-mm", () => {
    expect(formatValidity(0, 0)).toBe("- to -")
    expect(formatValidity(202601, 0)).toBe("2026-01 to -")
    expect(formatValidity(202601, 202612)).toBe("2026-01 to 2026-12")
  })
})

describe("EmployeeComponentsTable", () => {
  it("shows a masked amount as-is, valid 0 as '-', and hides frozen by default", async () => {
    apiGet.mockResolvedValue({ base: OK, employeeId: 7, items: ITEMS })
    wrap(<EmployeeComponentsTable nik="T0001" division="SOLO" />)
    expect(await screen.findByText("GAPOK")).toBeTruthy()
    expect(apiGet.mock.calls[0][0]).toBe("/api/v1/payroll/employees/T0001/components?division=SOLO")
    expect(screen.getByText("***")).toBeTruthy()
    expect(screen.getByText("1500000")).toBeTruthy()
    expect(screen.getByText("2026-01 to -")).toBeTruthy()
    expect(screen.getByText("2026-01 to 2026-12")).toBeTruthy()
    expect(screen.getByText("MANUAL")).toBeTruthy()
    expect(screen.queryByText("OLDALW")).toBeNull()
    expect(screen.getByText("Show frozen (1)")).toBeTruthy()
  })

  it("shows frozen rows with a Frozen badge when the toggle is on", async () => {
    apiGet.mockResolvedValue({ base: OK, employeeId: 7, items: ITEMS })
    wrap(<EmployeeComponentsTable nik="T0001" />)
    await screen.findByText("GAPOK")
    await userEvent.click(screen.getByRole("switch"))
    expect(screen.getByText("OLDALW")).toBeTruthy()
    expect(screen.getByText("Frozen")).toBeTruthy()
    expect(screen.getAllByText("Active")).toHaveLength(2)
  })

  it("shows an empty message and an access message on 403", async () => {
    apiGet.mockResolvedValue({ base: OK, employeeId: 7, items: [] })
    const first = wrap(<EmployeeComponentsTable nik="T0001" />)
    expect(await screen.findByText("No components attached.")).toBeTruthy()
    first.unmount()

    apiGet.mockRejectedValue(new ApiError("forbidden", 403))
    wrap(<EmployeeComponentsTable nik="T0002" />)
    expect((await screen.findByRole("alert")).textContent).toContain("do not have access")
  })
})

describe("employee detail Components tab", () => {
  it("loads components only after opening the tab; tax status tab stays", async () => {
    apiGet.mockImplementation(async (url: string) => {
      if (url.includes("/components")) return { base: OK, employeeId: 7, items: ITEMS }
      if (url.endsWith("/tax-history")) return { base: OK, data: [] }
      return { base: OK, data: { id: 7, nik: "T0001", nama: "Budi", division: "SOLO", taxId: "K1" } }
    })
    wrap(<EmployeeDetailClient nik="T0001" />)
    expect(await screen.findByRole("tab", { name: "Tax history" })).toBeTruthy()
    expect(apiGet.mock.calls.some((c) => String(c[0]).includes("/components"))).toBe(false)
    await userEvent.click(screen.getByRole("tab", { name: "Components" }))
    expect(await screen.findByText("GAPOK")).toBeTruthy()
  })
})
