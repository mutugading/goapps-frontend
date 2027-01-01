// T137: FX rate dialog on /hr/payroll/gl (D-98 (5)(7), D-101): hidden without payroll.gl.setup.update, decimal
// validation, the rate is sent as the full typed string, edit from a row, CONFLICT shown as sent.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
const apiPut = vi.fn()
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { userId: "u-me" } }) }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    apiClient: {
      get: (...a: unknown[]) => apiGet(...a),
      post: vi.fn(),
      put: (...a: unknown[]) => apiPut(...a),
      delete: vi.fn(),
    },
  }
})

const toastError = vi.fn()
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }))

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, tab: "fx" }),
}))

import { ApiError } from "@/lib/api"
import GLPageClient from "@/app/(dashboard)/hr/payroll/gl/gl-page-client"

const WRITE = "payroll.gl.setup.update"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const fxRow = { rateDate: "2026-11-30", fromCcy: "USD", toCcy: "IDR", rateType: "BOOK", rate: "16123.123456789012", source: "BI" }

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const fxCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/gl/fx-rates"))

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = [WRITE]
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (url.includes("/gl/fx-rates")) return { base: OK, data: [fxRow], nextCursor: "" }
    return { base: OK, data: [], nextCursor: "" }
  })
  apiPut.mockResolvedValue({ base: OK, data: fxRow })
})

async function fillAdd(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, rate: string) {
  await user.type(within(dialog).getByLabelText("Date"), "2026-12-01")
  await user.type(within(dialog).getByLabelText("From currency"), "usd")
  await user.type(within(dialog).getByLabelText("Rate"), rate)
  await user.type(within(dialog).getByLabelText("Source"), "BI")
}

describe("FX rate write dialog", () => {
  it("hides Add and Edit without payroll.gl.setup.update", async () => {
    perms.list = []
    wrap(<GLPageClient />)
    await screen.findByText("16123.123456789012")
    expect(screen.queryByRole("button", { name: "Add rate" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
  })

  it("rejects non-decimal, zero and over-precise rates before calling the backend", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("16123.123456789012")
    await user.click(screen.getByRole("button", { name: "Add rate" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    expect(await within(dialog).findByText("Date is required (YYYY-MM-DD)")).toBeTruthy()
    expect(within(dialog).getByText("From currency must be 3 letters")).toBeTruthy()
    expect(within(dialog).getByText("Source is required")).toBeTruthy()
    const rate = within(dialog).getByLabelText("Rate")
    for (const bad of ["abc", "1e5", "-1", "1,5", "1.1234567890123"]) {
      await user.clear(rate)
      await user.type(rate, bad)
      await user.click(within(dialog).getByRole("button", { name: "Add" }))
      expect(within(dialog).getByText("Rate must be a decimal number with at most 12 decimals")).toBeTruthy()
    }
    await user.clear(rate)
    await user.type(rate, "0.000")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    expect(within(dialog).getByText("Rate must be greater than 0")).toBeTruthy()
    expect(apiPut).not.toHaveBeenCalled()
  })

  it("sends the full typed rate string and reloads the table", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("16123.123456789012")
    const before = fxCalls().length
    await user.click(screen.getByRole("button", { name: "Add rate" }))
    const dialog = await screen.findByRole("dialog")
    await fillAdd(user, dialog, "16200.100000000001")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    const [url, body] = apiPut.mock.calls[0] as [string, Record<string, unknown>]
    expect(url).toBe("/api/v1/payroll/gl/fx-rates")
    expect(body).toEqual({
      rateDate: "2026-12-01",
      fromCcy: "USD",
      toCcy: "IDR",
      rateType: "BOOK",
      rate: "16200.100000000001",
      source: "BI",
    })
    expect(typeof body.rate).toBe("string")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(fxCalls().length).toBeGreaterThan(before))
  })

  it("edits a row: key locked, rate prefilled in full, new rate sent as typed", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("16123.123456789012")
    await user.click(screen.getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog")
    expect((within(dialog).getByLabelText("Date") as HTMLInputElement).disabled).toBe(true)
    expect((within(dialog).getByLabelText("From currency") as HTMLInputElement).value).toBe("USD")
    expect((within(dialog).getByLabelText("Type") as HTMLSelectElement).disabled).toBe(true)
    const rate = within(dialog).getByLabelText("Rate") as HTMLInputElement
    expect(rate.value).toBe("16123.123456789012")
    await user.clear(rate)
    await user.type(rate, "16150.50")
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    expect(apiPut.mock.calls[0][1]).toEqual({
      rateDate: "2026-11-30",
      fromCcy: "USD",
      toCcy: "IDR",
      rateType: "BOOK",
      rate: "16150.50",
      source: "BI",
    })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("shows the CONFLICT (BOOK already FINAL) as sent and keeps the dialog open", async () => {
    const msg = "BOOK rate cannot change: a FINAL export exists for 2026-11"
    apiPut.mockRejectedValueOnce(new ApiError(msg, 409))
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("16123.123456789012")
    await user.click(screen.getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    expect(await within(dialog).findByText(msg)).toBeTruthy()
    expect(toastError).toHaveBeenCalledWith(msg)
    expect(screen.getByRole("dialog")).toBeTruthy()
  })
})
