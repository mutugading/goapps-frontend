// Payroll addition hooks (T158, D-104): query keys, request paths, enabled rules, decoding, retry rules.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { ApiError } from "@/lib/api"

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { ...actual.apiClient, get: (...a: unknown[]) => get(...a) } }
})

import { payrollAdditionKeys, additionsPath, usePayrollAdditions } from "@/hooks/payroll/use-payroll-addition"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => get.mockReset())

describe("addition keys and paths", () => {
  it("keys are scoped under payroll/addition", () => {
    expect(payrollAdditionKeys.all).toEqual(["payroll", "addition"])
    expect(payrollAdditionKeys.list({ companyId: 1, yymm: 202612, division: "SOLO" })[2]).toBe("list")
  })

  it("path uses snake_case and skips empty values", () => {
    expect(additionsPath({ companyId: 1, yymm: 202612, division: "SOLO", type: "T", componentId: 5, source: "", cursor: "c" })).toBe(
      "/api/v1/payroll/additions?company_id=1&yymm=202612&division=SOLO&type=T&component_id=5&cursor=c"
    )
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollAdditions).toBe(usePayrollAdditions)
  })
})

describe("usePayrollAdditions", () => {
  it.each([
    [{ companyId: 0, yymm: 202612, division: "SOLO" }],
    [{ companyId: 1, yymm: 0, division: "SOLO" }],
    [{ companyId: 1, yymm: 202612, division: "" }],
    [{ companyId: 1, yymm: 202612, division: "  " }],
  ])("is disabled without company, period and division: %j", (params) => {
    const { result } = renderHook(() => usePayrollAdditions(params), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes rows, nextCursor and totals", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ yymm: 202612, nik: "T0001", nama: "Budi", division: "SOLO", type: "T", componentId: 5, componentName: "Tunjangan", amount: "***", source: "UPLOAD", generated: false }],
      nextCursor: "T0001|T|5",
      totals: [{ type: "T", componentId: 5, componentName: "Tunjangan", count: 12, total: "1500000.50" }],
    })
    const { result } = renderHook(() => usePayrollAdditions({ companyId: 1, yymm: 202612, division: "SOLO", source: "UPLOAD" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/additions?company_id=1&yymm=202612&division=SOLO&source=UPLOAD")
    expect(result.current.data?.nextCursor).toBe("T0001|T|5")
    expect(result.current.data?.data[0]).toMatchObject({ nik: "T0001", componentId: 5, source: "UPLOAD", generated: false })
    expect(result.current.data?.totals[0]).toEqual({ type: "T", componentId: 5, componentName: "Tunjangan", count: 12, total: "1500000.50" })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollAdditions({ companyId: 1, yymm: 202612, division: "SOLO" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})
