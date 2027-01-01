// Payroll report-division hooks (T217, D-121): request paths/bodies, query invalidation, decoding, toasts.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const { get, put, toastSuccess, toastError } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { ...actual.apiClient, get: (...a: unknown[]) => get(...a), put: (...a: unknown[]) => put(...a) } }
})
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }))

import {
  payrollReportDivisionKeys,
  reportDivisionPath,
  reportDivisionsPath,
  usePayrollReportDivisions,
  useUpsertReportDivision,
} from "@/hooks/payroll/use-payroll-report-division"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const row = { companyId: 1, division: "SOLO", bankBranch: "SOLO", escrowAccount: "1", signer1Name: "a", signer1Title: "b", signer2Name: "c", signer2Title: "d", updatedBy: "u", updatedAt: "t" }
const vars = { companyId: 1, division: "SOLO", bankBranch: "SOLO", escrowAccount: "1", signer1Name: "a", signer1Title: "b", signer2Name: "c", signer2Title: "d" }

function setupClient() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(qc, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
  return { wrapper, invalidate }
}

beforeEach(() => {
  get.mockReset()
  put.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
})

describe("paths and exports", () => {
  it("builds the paths and is exported from the hooks barrel", () => {
    expect(reportDivisionsPath(3)).toBe("/api/v1/payroll/companies/3/report-divisions")
    expect(reportDivisionPath(3, "SOLO 1")).toBe("/api/v1/payroll/companies/3/report-divisions/SOLO%201")
    expect(hooks.usePayrollReportDivisions).toBe(usePayrollReportDivisions)
    expect(payrollReportDivisionKeys.list(3)).toEqual(["payroll", "report-divisions", 3])
  })
})

describe("usePayrollReportDivisions", () => {
  it("decodes the rows and is disabled for company 0", async () => {
    get.mockResolvedValue({ base: OK, data: [row] })
    const { wrapper } = setupClient()
    const off = renderHook(() => usePayrollReportDivisions(0), { wrapper })
    expect(off.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
    const { result } = renderHook(() => usePayrollReportDivisions(1), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/companies/1/report-divisions")
    expect(result.current.data?.[0].bankBranch).toBe("SOLO")
  })
})

describe("useUpsertReportDivision", () => {
  it("PUTs the body without the path fields, invalidates the list and toasts", async () => {
    put.mockResolvedValue({ base: OK, data: row })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useUpsertReportDivision(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(vars)
    })
    const body = { bankBranch: "SOLO", escrowAccount: "1", signer1Name: "a", signer1Title: "b", signer2Name: "c", signer2Title: "d" }
    expect(put).toHaveBeenCalledWith("/api/v1/payroll/companies/1/report-divisions/SOLO", body)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollReportDivisionKeys.all })
    expect(toastSuccess).toHaveBeenCalled()
  })

  it("toasts the backend message as sent on failure", async () => {
    put.mockRejectedValue(new Error("division not in company"))
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useUpsertReportDivision(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(vars).catch(() => {})
    })
    expect(toastError).toHaveBeenCalledWith("division not in company")
    expect(invalidate).not.toHaveBeenCalled()
  })
})
