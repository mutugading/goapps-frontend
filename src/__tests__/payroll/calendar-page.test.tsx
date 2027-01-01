// T208: /hr/payroll/calendar: company + year first, holiday table, write buttons only with payroll.master.company.update,
// add/edit/delete flows with backend errors as sent, per-division work-day cards with their source.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
const apiPost = vi.fn()
const apiPut = vi.fn()
const apiDelete = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    apiClient: {
      get: (...a: unknown[]) => apiGet(...a),
      post: (...a: unknown[]) => apiPost(...a),
      put: (...a: unknown[]) => apiPut(...a),
      delete: (...a: unknown[]) => apiDelete(...a),
    },
  }
})

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import CalendarPageClient from "@/app/(dashboard)/hr/payroll/calendar/calendar-page-client"
import { workdaysSourceLabel } from "@/components/payroll"

// Radix Select in jsdom.
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

const WRITE = "payroll.master.company.update"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const hol = (id: number, date: string, descr: string) => ({ id, companyId: 1, date, descr, status: "HOLIDAY", year: 2027 })
const workdays = (division: string, extra: Record<string, unknown> = {}) => ({
  companyId: 1,
  yymm: 202701,
  division,
  dateFrom: "2026-12-26",
  dateTo: "2027-01-25",
  systemWorkdays: 24,
  workdays: 24,
  hasWorkdays: true,
  source: "CALENDAR",
  attdDays: 0,
  holidayDates: ["2027-01-01"],
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const calls = (needle: string) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes(needle))

function mockApi(opts: { holidays?: () => unknown; workdays?: (url: string) => unknown } = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (url.includes("/divisions")) return { base: OK, data: [{ companyId: 1, code: "SOLO", name: "Solo" }, { companyId: 1, code: "JAKARTA", name: "Jakarta" }] }
    if (url.includes("/calendar/holidays")) return (opts.holidays ?? (() => ({ base: OK, data: [hol(1, "2027-01-01", "Tahun Baru"), hol(2, "2027-03-11", "Nyepi")] })))()
    if (url.includes("/calendar/workdays")) {
      return (opts.workdays ?? ((u: string) => ({ base: OK, data: workdays(new URL(u, "http://x").searchParams.get("division") ?? "") })))(url)
    }
    return { base: OK, data: [] }
  })
  apiPost.mockResolvedValue({ base: OK, data: hol(9, "2027-04-01", "x") })
  apiPut.mockResolvedValue({ base: OK, data: hol(1, "2027-01-02", "x") })
  apiDelete.mockResolvedValue({ base: OK, data: hol(1, "2027-01-01", "x") })
}

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = []
  urlState.initial = { company: "1", year: "2027", period: "202701" }
  mockApi()
})

describe("workdaysSourceLabel", () => {
  it("explains each source", () => {
    expect(workdaysSourceLabel("ATTD_DAYS")).toMatch(/Attendance days row/)
    expect(workdaysSourceLabel("CALENDAR")).toMatch(/calendar/)
    expect(workdaysSourceLabel("NULL")).toMatch(/No work days/)
    expect(workdaysSourceLabel("")).toBe("-")
  })
})

describe("read", () => {
  it("asks for a company before loading anything", async () => {
    urlState.initial = { company: "" }
    wrap(<CalendarPageClient />)
    expect(await screen.findByText("Select a company to list its holidays.")).toBeTruthy()
    expect(screen.getByText("Select a company first.")).toBeTruthy()
    expect(calls("/calendar/")).toHaveLength(0)
  })

  it("lists the holidays of the company-year with the year in the request", async () => {
    wrap(<CalendarPageClient />)
    expect(await screen.findByText("Tahun Baru")).toBeTruthy()
    expect(screen.getByText("Nyepi")).toBeTruthy()
    expect(calls("/calendar/holidays")[0]).toBe("/api/v1/payroll/calendar/holidays?company_id=1&year=2027")
  })

  it("shows a work-day card per division with value, source and holidays", async () => {
    mockApi({
      workdays: (u) =>
        u.includes("SOLO")
          ? { base: OK, data: workdays("SOLO", { source: "ATTD_DAYS", workdays: 22, attdDays: 22 }) }
          : { base: OK, data: workdays("JAKARTA", { source: "NULL", workdays: 0, hasWorkdays: false, systemWorkdays: 24 }) },
    })
    wrap(<CalendarPageClient />)
    const solo = await screen.findByLabelText("SOLO work days")
    expect(solo.textContent).toBe("22")
    expect(await screen.findByText("ATTD_DAYS")).toBeTruthy()
    expect(screen.getByText("NULL")).toBeTruthy()
    expect(screen.getByLabelText("JAKARTA work days").textContent).toBe("-")
    expect(screen.getAllByText(/Holidays in the period: 2027-01-01/).length).toBe(2)
    expect(calls("/calendar/workdays").some((u) => u.includes("yymm=202701") && u.includes("division=SOLO"))).toBe(true)
  })

  it("shows the backend message of a division the user has no scope on, others still load", async () => {
    mockApi({
      workdays: (u) => {
        if (u.includes("JAKARTA")) throw new ApiError("no scope on JAKARTA", 403)
        return { base: OK, data: workdays("SOLO") }
      },
    })
    wrap(<CalendarPageClient />)
    expect(await screen.findByLabelText("SOLO work days")).toBeTruthy()
    expect(await screen.findByText(/You do not have access to the calendar/)).toBeTruthy()
  })

  it("shows 403 on the holidays", async () => {
    mockApi({ holidays: () => { throw new ApiError("denied", 403) } })
    wrap(<CalendarPageClient />)
    expect(await screen.findByText(/payroll\.master\.company\.view/)).toBeTruthy()
  })

  it("asks for a valid period instead of calling workdays", async () => {
    urlState.initial = { company: "1", year: "2027", period: "2027" }
    wrap(<CalendarPageClient />)
    expect(await screen.findByText("Enter a valid period (YYYYMM).")).toBeTruthy()
    await screen.findByText("Tahun Baru")
    expect(calls("/calendar/workdays")).toHaveLength(0)
  })
})

describe("write", () => {
  it("hides Add, Edit and Delete without payroll.master.company.update", async () => {
    wrap(<CalendarPageClient />)
    await screen.findByText("Tahun Baru")
    expect(screen.queryByRole("button", { name: "Add holiday" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull()
  })

  it("adds a holiday: validates the date, then posts company, date and trimmed description", async () => {
    perms.list = [WRITE]
    const user = userEvent.setup()
    wrap(<CalendarPageClient />)
    await screen.findByText("Tahun Baru")
    await user.click(screen.getByRole("button", { name: "Add holiday" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    expect(await within(dialog).findByText("Date is required (YYYY-MM-DD)")).toBeTruthy()
    expect(apiPost).not.toHaveBeenCalled()
    await user.type(within(dialog).getByLabelText("Date"), "2027-04-01")
    await user.type(within(dialog).getByLabelText("Description"), " Libur ")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    expect(apiPost.mock.calls[0]).toEqual(["/api/v1/payroll/calendar/holidays", { companyId: 1, date: "2027-04-01", descr: "Libur" }])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("keeps the dialog open and shows the backend error as sent (CONFLICT)", async () => {
    perms.list = [WRITE]
    apiPost.mockRejectedValue(new ApiError("holiday 2027-01-01 already exists", 409))
    const user = userEvent.setup()
    wrap(<CalendarPageClient />)
    await screen.findByText("Tahun Baru")
    await user.click(screen.getByRole("button", { name: "Add holiday" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText("Date"), "2027-01-01")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    expect(await within(dialog).findByText("holiday 2027-01-01 already exists")).toBeTruthy()
    expect(screen.getByRole("dialog")).toBeTruthy()
  })

  it("edits a holiday from its row and passes the row status through", async () => {
    perms.list = [WRITE]
    const user = userEvent.setup()
    wrap(<CalendarPageClient />)
    await screen.findByText("Tahun Baru")
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0])
    const dialog = await screen.findByRole("dialog")
    expect((within(dialog).getByLabelText("Date") as HTMLInputElement).value).toBe("2027-01-01")
    const descr = within(dialog).getByLabelText("Description")
    await user.clear(descr)
    await user.type(descr, "Tahun Baru Masehi")
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    expect(apiPut.mock.calls[0]).toEqual(["/api/v1/payroll/calendar/holidays/1", { date: "2027-01-01", descr: "Tahun Baru Masehi", status: "HOLIDAY" }])
  })

  it("deletes after confirmation and reloads the list", async () => {
    perms.list = [WRITE]
    const user = userEvent.setup()
    wrap(<CalendarPageClient />)
    await screen.findByText("Nyepi")
    const before = calls("/calendar/holidays").length
    await user.click(screen.getAllByRole("button", { name: "Delete" })[1])
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText(/2027-03-11/)).toBeTruthy()
    expect(apiDelete).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(apiDelete).toHaveBeenCalledWith("/api/v1/payroll/calendar/holidays/2"))
    await waitFor(() => expect(calls("/calendar/holidays").length).toBeGreaterThan(before))
  })
})
