// T116: template per level (initial state, rows as sent, empty level result, 404, 403).
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

import { ApiError } from "@/lib/api"
import TemplatesPageClient from "@/app/(dashboard)/hr/payroll/templates/templates-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("TemplatesPageClient", () => {
  it("starts empty without calling the API", () => {
    wrap(<TemplatesPageClient />)
    expect(screen.getByText("Enter a level to see its template.")).toBeTruthy()
    expect((screen.getByRole("button", { name: /Show template/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(apiGet).not.toHaveBeenCalled()
  })

  it("shows template items as sent, including masked amounts", async () => {
    apiGet.mockResolvedValue({
      base: OK,
      level: "L3",
      items: [
        { componentSysid: 1, componentCode: "T001", componentName: "Gaji Pokok", sts: "F", tax: 1, amount: "***", taxPaidCompany: "" },
        { componentSysid: 2, componentCode: "T002", componentName: "Tunjangan", sts: "", tax: 0, amount: "1500000.00", taxPaidCompany: "Y" },
      ],
    })
    const user = userEvent.setup()
    wrap(<TemplatesPageClient />)
    await user.type(screen.getByLabelText("Level"), "L3")
    await user.click(screen.getByRole("button", { name: /Show template/ }))
    expect(await screen.findByText("T001")).toBeTruthy()
    expect(apiGet.mock.calls[0][0]).toBe("/api/v1/payroll/component-templates/L3")
    expect(screen.getByText("***")).toBeTruthy()
    expect(screen.getByText("1500000.00")).toBeTruthy()
    expect(screen.getByText("Tunjangan")).toBeTruthy()
    expect(screen.getByText("Y")).toBeTruthy()
  })

  it("shows a message when the level has no template", async () => {
    apiGet.mockResolvedValue({ base: OK, level: "ZZ", items: [] })
    const user = userEvent.setup()
    wrap(<TemplatesPageClient />)
    await user.type(screen.getByLabelText("Level"), "ZZ")
    await user.click(screen.getByRole("button", { name: /Show template/ }))
    expect(await screen.findByText("No template found for level ZZ.")).toBeTruthy()
  })

  it("treats 404 as no template and 403 as an access message", async () => {
    apiGet.mockRejectedValueOnce(new ApiError("nf", 404))
    const user = userEvent.setup()
    wrap(<TemplatesPageClient />)
    await user.type(screen.getByLabelText("Level"), "ZZ")
    await user.click(screen.getByRole("button", { name: /Show template/ }))
    expect(await screen.findByText("No template found for level ZZ.")).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()

    apiGet.mockRejectedValueOnce(new ApiError("forbidden", 403))
    await user.clear(screen.getByLabelText("Level"))
    await user.type(screen.getByLabelText("Level"), "L9")
    await user.click(screen.getByRole("button", { name: /Show template/ }))
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })
})
