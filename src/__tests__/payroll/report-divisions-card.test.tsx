// T217: "Laporan bank per divisi" card on the payroll companies page: list per division (Not set when no row),
// read-only without payroll.master.company.update, save flow (PUT body, refresh), validation and backend errors as sent.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiGet = vi.fn()
const apiPut = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a), put: (...a: unknown[]) => apiPut(...a) } }
})
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }))
vi.mock("sonner", () => ({ toast }))
const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

import { ApiError } from "@/lib/api"
import CompaniesPageClient from "@/app/(dashboard)/hr/payroll/companies/companies-page-client"
import { mergeReportRows } from "@/components/payroll"

const WRITE = "payroll.master.company.update"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const company = { companyId: 1, code: "MGT", name: "PT Mutu Gading", npwp: "", baseCurrency: "IDR", active: true, etag: "e1" }
const solo = {
  companyId: 1,
  division: "SOLO",
  bankBranch: "Mandiri SOLO",
  escrowAccount: "1380011122233",
  signer1Name: "Budi",
  signer1Title: "Direktur",
  signer2Name: "Sari",
  signer2Title: "Manajer Keuangan",
  updatedBy: "hr",
  updatedAt: "2026-12-18T10:00:00Z",
}

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

function mockApi(rows: unknown[] = [solo]) {
  apiGet.mockImplementation(async (path: string) => {
    if (path === "/api/v1/payroll/companies") return { base: OK, data: [company] }
    if (path.endsWith("/report-divisions")) return { base: OK, data: rows }
    return { base: OK, data: [{ companyId: 1, code: "SOLO", name: "Solo", etag: "d1" }, { companyId: 1, code: "JAKARTA", name: "Jakarta", etag: "d2" }] }
  })
}

async function openCompany() {
  const user = userEvent.setup()
  wrap(<CompaniesPageClient />)
  await user.click(await screen.findByRole("button", { name: "Show divisions of MGT" }))
  await screen.findByText("Laporan bank per divisi")
  return user
}

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = []
})

describe("mergeReportRows", () => {
  it("lists every division sorted, keeps rows of unlisted divisions, marks the gaps", () => {
    const rows = mergeReportRows(["SOLO", "JAKARTA"], [{ ...solo, division: "OLD" } as never, solo as never])
    expect(rows.map((r) => r.division)).toEqual(["JAKARTA", "OLD", "SOLO"])
    expect(rows.map((r) => Boolean(r.data))).toEqual([false, true, true])
  })
})

describe("ReportDivisionsCard", () => {
  it("is hidden until a company is opened, then lists rows and the divisions without one", async () => {
    mockApi()
    wrap(<CompaniesPageClient />)
    await screen.findByText("PT Mutu Gading")
    expect(screen.queryByText("Laporan bank per divisi")).toBeNull()
    const user = userEvent.setup()
    await user.click(screen.getByRole("button", { name: "Show divisions of MGT" }))
    expect(await screen.findByText("Mandiri SOLO")).toBeTruthy()
    expect(screen.getByText("Not set")).toBeTruthy()
    expect(screen.getByText(/1 division\(s\) of MGT have no bank report text/)).toBeTruthy()
    expect(screen.getByText("1380011122233")).toBeTruthy()
    expect(apiGet.mock.calls.map((c) => c[0])).toContain("/api/v1/payroll/companies/1/report-divisions")
  })

  it("is read-only without payroll.master.company.update", async () => {
    mockApi()
    await openCompany()
    await screen.findByText("Mandiri SOLO")
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
  })

  it("saves a division: PUT with the typed values (JAKARTA), closes the dialog and reloads the list", async () => {
    perms.list = [WRITE]
    mockApi([])
    apiPut.mockResolvedValue({ base: OK, data: solo })
    const user = await openCompany()
    await screen.findAllByText("Not set")

    const row = screen.getAllByText("Not set")[0].closest("tr")!
    expect(within(row).getByText("JAKARTA")).toBeTruthy()
    await user.click(within(row).getByRole("button", { name: "Edit" }))

    await user.click(await screen.findByRole("button", { name: "Save" }))
    expect((await screen.findAllByRole("alert")).length).toBe(6)
    expect(apiPut).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText("Bank branch"), "  Mandiri SOLO ")
    await user.type(screen.getByLabelText("Escrow account"), "1380011122233")
    await user.type(screen.getByLabelText("Signer 1 name"), "Budi")
    await user.type(screen.getByLabelText("Signer 1 title"), "Direktur")
    await user.type(screen.getByLabelText("Signer 2 name"), "Sari")
    await user.type(screen.getByLabelText("Signer 2 title"), "Manajer Keuangan")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    expect(apiPut.mock.calls[0][0]).toBe("/api/v1/payroll/companies/1/report-divisions/JAKARTA")
    expect(apiPut.mock.calls[0][1]).toEqual({
      bankBranch: "Mandiri SOLO",
      escrowAccount: "1380011122233",
      signer1Name: "Budi",
      signer1Title: "Direktur",
      signer2Name: "Sari",
      signer2Title: "Manajer Keuangan",
    })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(toast.success).toHaveBeenCalled()
    const listCalls = apiGet.mock.calls.filter((c) => String(c[0]).endsWith("/report-divisions")).length
    expect(listCalls).toBeGreaterThanOrEqual(2)
  })

  it("keeps the dialog open and shows the backend message as sent when the save fails", async () => {
    perms.list = [WRITE]
    mockApi()
    apiPut.mockRejectedValue(new ApiError("division is outside your scope", 403))
    const user = await openCompany()
    await screen.findByText("Mandiri SOLO")
    const row = screen.getByText("Mandiri SOLO").closest("tr")!
    await user.click(within(row).getByRole("button", { name: "Edit" }))
    expect((screen.getByLabelText("Bank branch") as HTMLInputElement).value).toBe("Mandiri SOLO")
    await user.click(screen.getByRole("button", { name: "Save" }))
    expect((await screen.findAllByText("division is outside your scope")).length).toBeGreaterThan(0)
    expect(screen.getByRole("dialog")).toBeTruthy()
  })

  it("shows an access message when the list answers 403", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/v1/payroll/companies") return { base: OK, data: [company] }
      if (path.endsWith("/report-divisions")) throw new ApiError("forbidden", 403)
      return { base: OK, data: [] }
    })
    await openCompany()
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access to the bank report text")
  })
})
