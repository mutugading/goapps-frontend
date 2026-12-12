// Payroll GL read hooks (T128, D-97): query keys, request paths, enabled rules, decoding, retry rules.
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

import {
  payrollGLKeys,
  glPreviewPath,
  glSetupsPath,
  glGroupMapsPath,
  glFxRatesPath,
  glExportsPath,
  usePayrollGLPreview,
  usePayrollGLSetups,
  usePayrollGLGroupMaps,
  usePayrollFxRates,
  usePayrollGLExports,
} from "@/hooks/payroll/use-payroll-gl"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
  return Wrapper
}

beforeEach(() => get.mockReset())

describe("GL keys and paths", () => {
  it("keys are scoped under payroll/gl", () => {
    expect(payrollGLKeys.all).toEqual(["payroll", "gl"])
    expect(payrollGLKeys.preview({ companyId: 1, yymm: 202611, division: "SOLO" })).toEqual([
      "payroll", "gl", "preview", 1, 202611, "SOLO",
    ])
    expect(payrollGLKeys.setups({ companyId: 1 })[2]).toBe("setups")
    expect(payrollGLKeys.exports()[2]).toBe("exports")
  })

  it("paths use snake_case and skip empty values", () => {
    expect(glPreviewPath({ companyId: 1, yymm: 202611, division: "SOLO" })).toBe(
      "/api/v1/payroll/gl/preview?company_id=1&yymm=202611&division=SOLO"
    )
    expect(glSetupsPath({ companyId: 1, journalType: "GAJI", glGroup: "", lineKind: "PAYABLE", yymm: 202611, cursor: "5" })).toBe(
      "/api/v1/payroll/gl/setups?company_id=1&journal_type=GAJI&line_kind=PAYABLE&yymm=202611&cursor=5"
    )
    expect(glGroupMapsPath({ companyId: 2, division: "JKT", limit: 20 })).toBe(
      "/api/v1/payroll/gl/group-maps?company_id=2&division=JKT&limit=20"
    )
    expect(glFxRatesPath()).toBe("/api/v1/payroll/gl/fx-rates")
    expect(glFxRatesPath({ fromCcy: "USD", rateType: "BOOK", dateFrom: "2026-01-01" })).toBe(
      "/api/v1/payroll/gl/fx-rates?from_ccy=USD&rate_type=BOOK&date_from=2026-01-01"
    )
    expect(glExportsPath({ status: "FINAL", companyId: 0 })).toBe("/api/v1/payroll/gl/exports?status=FINAL&company_id=0")
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollGLPreview).toBe(usePayrollGLPreview)
  })
})

describe("usePayrollGLPreview", () => {
  const p = { companyId: 1, yymm: 202611, division: "SOLO" }

  it("does not fetch until enabled (dialog closed)", () => {
    const { result } = renderHook(() => usePayrollGLPreview(p, false), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("stays disabled for incomplete params even when enabled", () => {
    const a = renderHook(() => usePayrollGLPreview({ ...p, division: " " }, true), { wrapper: wrapper() })
    const b = renderHook(() => usePayrollGLPreview({ ...p, companyId: 0 }, true), { wrapper: wrapper() })
    expect(a.result.current.fetchStatus).toBe("idle")
    expect(b.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes rows, totals and decimal strings as strings", async () => {
    get.mockResolvedValue({
      base: OK,
      rows: [{ dept: "D1", drcr: "D", fc: "1000.50", lc: "16000000.00" }],
      accountTotals: [{ main: "5101", sub: "", drcr: "D", fc: "1000.50", rows: 1 }],
      debit: "1000.50", credit: "1000.50", lcDebit: "16000000.00", lcCredit: "16000000.00",
      netPay: "900.00", nikCount: 3, rate: "15999.999999999999", problems: [],
    })
    const { result } = renderHook(() => usePayrollGLPreview(p, true), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/gl/preview?company_id=1&yymm=202611&division=SOLO")
    expect(result.current.data?.rows[0].lc).toBe("16000000.00")
    expect(result.current.data?.rate).toBe("15999.999999999999")
    expect(result.current.data?.nikCount).toBe(3)
    expect(result.current.data?.problems).toEqual([])
  })

  it("returns problems with NIK for an unbuildable journal", async () => {
    get.mockResolvedValue({ base: OK, problems: [{ code: "NO_GL_GROUP", nik: "T0001", detail: "level A" }] })
    const { result } = renderHook(() => usePayrollGLPreview(p, true), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data?.rows).toEqual([])
    expect(result.current.data?.problems[0]).toMatchObject({ code: "NO_GL_GROUP", nik: "T0001" })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollGLPreview(p, true), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("GL list hooks", () => {
  it("usePayrollGLSetups is disabled without a company and returns nextCursor", async () => {
    const off = renderHook(() => usePayrollGLSetups({ companyId: 0 }), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
    get.mockResolvedValue({ base: OK, data: [{ id: 7, accountMain: "5101" }], nextCursor: "7" })
    const { result } = renderHook(() => usePayrollGLSetups({ companyId: 1, journalType: "GAJI", cursor: "3" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/gl/setups?company_id=1&journal_type=GAJI&cursor=3")
    expect(result.current.data?.nextCursor).toBe("7")
    expect(result.current.data?.data[0].accountMain).toBe("5101")
  })

  it("usePayrollGLGroupMaps", async () => {
    const off = renderHook(() => usePayrollGLGroupMaps({ companyId: 0 }), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    get.mockResolvedValue({ base: OK, data: [{ companyId: 1, level: "A", glGroup: "G1" }], nextCursor: "" })
    const { result } = renderHook(() => usePayrollGLGroupMaps({ companyId: 1, division: "SOLO" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/gl/group-maps?company_id=1&division=SOLO")
    expect(result.current.data?.data[0].glGroup).toBe("G1")
  })

  it("usePayrollFxRates needs no company and keeps the rate as a string", async () => {
    get.mockResolvedValue({ base: OK, data: [{ rateDate: "2026-11-30", rate: "16123.123456789012" }], nextCursor: "" })
    const { result } = renderHook(() => usePayrollFxRates({ rateType: "BOOK" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/gl/fx-rates?rate_type=BOOK")
    expect(result.current.data?.data[0].rate).toBe("16123.123456789012")
  })

  it("usePayrollGLExports decodes history", async () => {
    get.mockResolvedValue({ base: OK, data: [{ id: 3, status: "PREVIEW", totalDebit: "10.00", generatedAt: "2026-12-12T01:00:00Z" }], nextCursor: "c" })
    const { result } = renderHook(() => usePayrollGLExports({ yymm: 202611 }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/gl/exports?yymm=202611")
    expect(result.current.data?.nextCursor).toBe("c")
    expect(result.current.data?.data[0].totalDebit).toBe("10.00")
  })

  it("does not retry a 403 on a list", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollGLExports(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})
