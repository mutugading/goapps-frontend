// Payroll calendar hooks (T208, D-116): request paths/bodies, query invalidation, decoding, toasts.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const { get, post, put, del, toastSuccess, toastError } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    apiClient: {
      ...actual.apiClient,
      get: (...a: unknown[]) => get(...a),
      post: (...a: unknown[]) => post(...a),
      put: (...a: unknown[]) => put(...a),
      delete: (...a: unknown[]) => del(...a),
    },
  }
})
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }))

import {
  holidayPath,
  holidaysPath,
  payrollCalendarKeys,
  useCreateHoliday,
  useDeleteHoliday,
  usePayrollHolidays,
  usePayrollWorkdays,
  useUpdateHoliday,
  workdaysPath,
} from "@/hooks/payroll/use-payroll-calendar"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const holiday = { id: 3, companyId: 1, date: "2027-01-01", descr: "Tahun Baru", status: "HOLIDAY", year: 2027 }

function setupClient() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(qc, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
  return { wrapper, invalidate }
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
  del.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
})

describe("calendar paths", () => {
  it("builds list, item and workdays paths", () => {
    expect(holidaysPath({ companyId: 1, year: 2027 })).toBe("/api/v1/payroll/calendar/holidays?company_id=1&year=2027")
    expect(holidayPath(4)).toBe("/api/v1/payroll/calendar/holidays/4")
    expect(workdaysPath({ companyId: 1, yymm: 202701, division: "SOLO" })).toBe("/api/v1/payroll/calendar/workdays?company_id=1&yymm=202701&division=SOLO")
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.useCreateHoliday).toBe(useCreateHoliday)
  })
})

describe("read hooks", () => {
  it("usePayrollHolidays decodes the list", async () => {
    get.mockResolvedValue({ base: OK, data: [holiday] })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => usePayrollHolidays({ companyId: 1, year: 2027 }), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/calendar/holidays?company_id=1&year=2027")
    expect(result.current.data?.[0].descr).toBe("Tahun Baru")
  })

  it("usePayrollHolidays is disabled without a company or year", () => {
    const { wrapper } = setupClient()
    renderHook(() => usePayrollHolidays({ companyId: 0, year: 2027 }), { wrapper })
    renderHook(() => usePayrollHolidays({ companyId: 1, year: 0 }), { wrapper })
    expect(get).not.toHaveBeenCalled()
  })

  it("usePayrollWorkdays decodes the preview and is disabled without a division", async () => {
    get.mockResolvedValue({
      base: OK,
      data: { companyId: 1, yymm: 202701, division: "SOLO", dateFrom: "2026-12-26", dateTo: "2027-01-25", systemWorkdays: 24, workdays: 24, hasWorkdays: true, source: "CALENDAR", attdDays: 0, holidayDates: ["2027-01-01"] },
    })
    const { wrapper } = setupClient()
    renderHook(() => usePayrollWorkdays({ companyId: 1, yymm: 202701, division: " " }), { wrapper })
    expect(get).not.toHaveBeenCalled()
    const { result } = renderHook(() => usePayrollWorkdays({ companyId: 1, yymm: 202701, division: "SOLO" }), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.source).toBe("CALENDAR")
    expect(result.current.data?.holidayDates).toEqual(["2027-01-01"])
  })
})

describe("write hooks", () => {
  it("create posts the vars, invalidates the calendar key and toasts", async () => {
    post.mockResolvedValue({ base: OK, data: holiday })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCreateHoliday(), { wrapper })
    await act(() => result.current.mutateAsync({ companyId: 1, date: "2027-01-01", descr: "Tahun Baru" }))
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/calendar/holidays", { companyId: 1, date: "2027-01-01", descr: "Tahun Baru" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollCalendarKeys.all })
    expect(toastSuccess).toHaveBeenCalledWith("Holiday added")
  })

  it("update puts the body without the id in it", async () => {
    put.mockResolvedValue({ base: OK, data: holiday })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useUpdateHoliday(), { wrapper })
    await act(() => result.current.mutateAsync({ id: 3, date: "2027-01-02", descr: "x", status: "HOLIDAY" }))
    expect(put).toHaveBeenCalledWith("/api/v1/payroll/calendar/holidays/3", { date: "2027-01-02", descr: "x", status: "HOLIDAY" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollCalendarKeys.all })
  })

  it("delete calls DELETE on the item path", async () => {
    del.mockResolvedValue({ base: OK, data: holiday })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => useDeleteHoliday(), { wrapper })
    await act(() => result.current.mutateAsync(3))
    expect(del).toHaveBeenCalledWith("/api/v1/payroll/calendar/holidays/3")
    expect(toastSuccess).toHaveBeenCalledWith("Holiday deleted")
  })

  it("a failure toasts the backend message as sent and does not invalidate", async () => {
    post.mockRejectedValue(new Error("PERIOD_CLOSED: period 2701 is APPROVED"))
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCreateHoliday(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ companyId: 1, date: "2027-01-01" }).catch(() => {})
    })
    expect(toastError).toHaveBeenCalledWith("PERIOD_CLOSED: period 2701 is APPROVED")
    expect(invalidate).not.toHaveBeenCalled()
  })
})
