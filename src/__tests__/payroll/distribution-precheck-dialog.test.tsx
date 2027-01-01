// T143: dialog "Pra-cek distribusi" (D-99 (3)(6)): result cards, NIK lists + copy, existing batch, backend message as is, mutation only on click.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const apiPost = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { post: (...a: unknown[]) => apiPost(...a) } }
})

import { ApiError } from "@/lib/api"
import { DistributionPrecheckDialog } from "@/components/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const companies = [{ companyId: 1, code: "MGT", name: "MGT Co" }] as never

const result = (extra: Record<string, unknown> = {}) => ({
  base: OK,
  total: 120,
  queued: 100,
  noEmail: 8,
  noBirthDate: 5,
  duplicateEmail: 7,
  noEmailNiks: ["N001", "N002"],
  noBirthDateNiks: ["B001"],
  duplicateEmailNiks: ["D001", "D002", "D003"],
  existingBatchId: 0,
  ...extra,
})

function renderDialog(props: Partial<React.ComponentProps<typeof DistributionPrecheckDialog>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const onOpenChange = vi.fn()
  const onOpenBatch = vi.fn()
  render(
    <QueryClientProvider client={qc}>
      <DistributionPrecheckDialog
        open
        onOpenChange={onOpenChange}
        onOpenBatch={onOpenBatch}
        companies={companies}
        defaults={{ company: "1", division: "SOLO", yymm: "2026-11" }}
        {...props}
      />
    </QueryClientProvider>,
  )
  return { onOpenChange, onOpenBatch }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe("DistributionPrecheckDialog", () => {
  it("does not call the backend until the button is clicked", async () => {
    apiPost.mockResolvedValue(result())
    renderDialog()
    expect(await screen.findByText("Slip distribution pre-check")).toBeTruthy()
    expect(apiPost).not.toHaveBeenCalled()
    expect(screen.queryByText("Ready to send")).toBeNull()
  })

  it("posts the period and the duplicate-email option on click and shows the count cards and NIK lists", async () => {
    apiPost.mockResolvedValue(result())
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByLabelText("Allow duplicate email"))
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    expect(await screen.findByText("Ready to send")).toBeTruthy()
    expect(apiPost).toHaveBeenCalledTimes(1)
    expect(apiPost.mock.calls[0][0]).toBe("/api/v1/payroll/distributions/precheck")
    expect(apiPost.mock.calls[0][1]).toEqual({ companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true })
    expect(screen.getByText("Total").nextElementSibling?.textContent).toBe("120")
    expect(screen.getByText("Ready to send").nextElementSibling?.textContent).toBe("100")
    expect(screen.getAllByText("No email")[0].nextElementSibling?.textContent).toBe("8")
    expect(screen.getAllByText("No birth date")[0].nextElementSibling?.textContent).toBe("5")
    expect(screen.getAllByText("Duplicate email")[0].nextElementSibling?.textContent).toBe("7")
    expect(screen.getByText("N001, N002")).toBeTruthy()
    expect(screen.getByText("B001")).toBeTruthy()
    expect(screen.getByText("D001, D002, D003")).toBeTruthy()
    expect(screen.getByText("Duplicate email (3)")).toBeTruthy()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("copies the NIKs of a category, one per line", async () => {
    apiPost.mockResolvedValue(result())
    const writeText = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderDialog()
    // userEvent.setup() installs its own clipboard stub: define ours afterwards.
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    await user.click(await screen.findByRole("button", { name: "Copy NIK: Duplicate email" }))
    expect(writeText).toHaveBeenCalledWith("D001\nD002\nD003")
    expect(await screen.findByText("Copied")).toBeTruthy()
  })

  it("warns about an existing batch and opens its detail", async () => {
    apiPost.mockResolvedValue(result({ existingBatchId: 42 }))
    const user = userEvent.setup()
    const { onOpenBatch, onOpenChange } = renderDialog()
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    expect((await screen.findByRole("alert")).textContent).toContain("#42")
    await user.click(screen.getByRole("button", { name: "Open batch #42" }))
    expect(onOpenBatch).toHaveBeenCalledWith(42)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("shows no existing-batch warning when there is none", async () => {
    apiPost.mockResolvedValue(result())
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    await screen.findByText("Ready to send")
    expect(screen.queryByRole("button", { name: /Open batch/ })).toBeNull()
  })

  it("shows the backend BUSINESS_RULE message as is (period not APPROVED)", async () => {
    apiPost.mockRejectedValue(new ApiError("period 2026-11 SOLO belum APPROVED", 422))
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    expect((await screen.findByRole("alert")).textContent).toBe("period 2026-11 SOLO belum APPROVED")
    expect(screen.queryByText("Ready to send")).toBeNull()
  })

  it("keeps the button disabled until company, division and a valid period are given", async () => {
    renderDialog({ defaults: { company: "1", division: "", yymm: "" } })
    const btn = screen.getByRole("button", { name: "Run pre-check" }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    const user = userEvent.setup()
    await user.type(screen.getByLabelText("Period (yyyymm)"), "202699")
    expect(btn.disabled).toBe(true)
    expect(apiPost).not.toHaveBeenCalled()
  })

  it("renders nothing while closed", () => {
    renderDialog({ open: false })
    expect(screen.queryByText("Slip distribution pre-check")).toBeNull()
  })
})
