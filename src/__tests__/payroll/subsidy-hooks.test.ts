// Payroll subsidy hooks (T158, D-104): query keys, request paths, enabled rules, decoding, retry rules.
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
  payrollSubsidyKeys,
  subsidyRulesPath,
  subsidyOverridesPath,
  usePayrollSubsidyRules,
  usePayrollSubsidyOverrides,
} from "@/hooks/payroll/use-payroll-subsidy"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => get.mockReset())

describe("subsidy keys and paths", () => {
  it("keys are scoped under payroll/subsidy", () => {
    expect(payrollSubsidyKeys.all).toEqual(["payroll", "subsidy"])
    expect(payrollSubsidyKeys.rules({ companyId: 1 })[2]).toBe("rules")
    expect(payrollSubsidyKeys.overrides({ companyId: 1, yymm: 202612 })[2]).toBe("overrides")
  })

  it("paths use snake_case and skip empty values", () => {
    expect(subsidyRulesPath({ companyId: 1, status: "ACTIVE", appliesTo: "THR", yymm: 0 })).toBe(
      "/api/v1/payroll/subsidy-rules?company_id=1&status=ACTIVE&applies_to=THR&yymm=0"
    )
    expect(subsidyRulesPath({ companyId: 1, status: "" })).toBe("/api/v1/payroll/subsidy-rules?company_id=1")
    expect(subsidyOverridesPath({ companyId: 1, yymm: 202612, division: "SOLO", nik: "T0001", cursor: "c" })).toBe(
      "/api/v1/payroll/subsidy-overrides?company_id=1&yymm=202612&division=SOLO&nik=T0001&cursor=c"
    )
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollSubsidyRules).toBe(usePayrollSubsidyRules)
    expect(hooks.usePayrollSubsidyOverrides).toBe(usePayrollSubsidyOverrides)
  })
})

describe("usePayrollSubsidyRules", () => {
  it("is disabled without a company", () => {
    const { result } = renderHook(() => usePayrollSubsidyRules({ companyId: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes rules (expressions as text, masked amounts as given)", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 3, companyId: 1, name: "Subsidi A", priority: 1, divisions: ["SOLO"], conditionExpr: "gaji < 5", limitAmount: "***", subsidyKind: "PCT", status: "ACTIVE", appliesTo: "SALARY" }],
    })
    const { result } = renderHook(() => usePayrollSubsidyRules({ companyId: 1, status: "ACTIVE" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/subsidy-rules?company_id=1&status=ACTIVE")
    expect(result.current.data?.[0]).toMatchObject({ id: 3, name: "Subsidi A", divisions: ["SOLO"], conditionExpr: "gaji < 5", limitAmount: "***", status: "ACTIVE" })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollSubsidyRules({ companyId: 1 }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("usePayrollSubsidyOverrides", () => {
  it("is disabled without a company or a period", () => {
    const a = renderHook(() => usePayrollSubsidyOverrides({ companyId: 0, yymm: 202612 }), { wrapper: wrapper() })
    const b = renderHook(() => usePayrollSubsidyOverrides({ companyId: 1, yymm: 0 }), { wrapper: wrapper() })
    expect(a.result.current.fetchStatus).toBe("idle")
    expect(b.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes overrides and nextCursor", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ yymm: 202612, companyId: 1, division: "SOLO", nik: "T0001", ruleId: 3, ruleName: "Subsidi A", action: "FORCE", amount: "***", reason: "r", createdBy: "a", approvedBy: "b" }],
      nextCursor: "SOLO|T0001",
    })
    const { result } = renderHook(() => usePayrollSubsidyOverrides({ companyId: 1, yymm: 202612, cursor: "x" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/subsidy-overrides?company_id=1&yymm=202612&cursor=x")
    expect(result.current.data?.nextCursor).toBe("SOLO|T0001")
    expect(result.current.data?.data[0]).toMatchObject({ nik: "T0001", ruleId: 3, action: "FORCE", amount: "***" })
  })
})
