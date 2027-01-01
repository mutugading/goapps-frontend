// Payroll rule set hooks (T151, D-103): query keys, request paths, enabled rules, decoding, retry rules.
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

import { payrollRuleSetKeys, ruleSetsPath, ruleSetPath, usePayrollRuleSets, usePayrollRuleSet } from "@/hooks/payroll/use-payroll-ruleset"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => get.mockReset())

describe("rule set keys and paths", () => {
  it("keys are scoped under payroll/ruleset", () => {
    expect(payrollRuleSetKeys.all).toEqual(["payroll", "ruleset"])
    expect(payrollRuleSetKeys.list(1)).toEqual(["payroll", "ruleset", "list", 1])
    expect(payrollRuleSetKeys.detail({ id: 5, companyId: 1, division: "SOLO" })).toEqual(["payroll", "ruleset", "detail", 5, 1, "SOLO"])
  })

  it("paths use snake_case and skip empty values", () => {
    expect(ruleSetsPath(1)).toBe("/api/v1/payroll/rule-sets?company_id=1")
    expect(ruleSetPath({ id: 5, companyId: 1, division: "SOLO" })).toBe("/api/v1/payroll/rule-sets/5?company_id=1&division=SOLO")
    expect(ruleSetPath({ id: 5, companyId: 1 })).toBe("/api/v1/payroll/rule-sets/5?company_id=1")
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollRuleSets).toBe(usePayrollRuleSets)
    expect(hooks.usePayrollRuleSet).toBe(usePayrollRuleSet)
  })
})

describe("usePayrollRuleSets", () => {
  it("is disabled without a company", () => {
    const { result } = renderHook(() => usePayrollRuleSets(0), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes the rule sets", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 3, name: "RS 2027", effectiveFrom: 202701, legacyCompat: true, status: "ACTIVE", approvedBy: "admin", approvedAt: "2026-12-01T00:00:00Z" }],
    })
    const { result } = renderHook(() => usePayrollRuleSets(1), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/rule-sets?company_id=1")
    expect(result.current.data?.[0]).toMatchObject({ id: 3, name: "RS 2027", effectiveFrom: 202701, legacyCompat: true, status: "ACTIVE" })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollRuleSets(1), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("usePayrollRuleSet", () => {
  it("is disabled without an id or a company", () => {
    const a = renderHook(() => usePayrollRuleSet({ id: undefined, companyId: 1 }), { wrapper: wrapper() })
    const b = renderHook(() => usePayrollRuleSet({ id: 0, companyId: 1 }), { wrapper: wrapper() })
    const c = renderHook(() => usePayrollRuleSet({ id: 5, companyId: 0 }), { wrapper: wrapper() })
    for (const r of [a, b, c]) expect(r.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes the rule set with constants and components", async () => {
    get.mockResolvedValue({
      base: OK,
      data: { id: 5, name: "RS", status: "ACTIVE" },
      constants: [{ key: "UMK", value: "2500000", division: "", effective: true }],
      components: [{ type: "Tunjangan", id: 2, name: "Premi", formula: "PREMI", paramsJson: "{\"a\":1}", remarkTpl: "", effective: true }],
    })
    const { result } = renderHook(() => usePayrollRuleSet({ id: 5, companyId: 1, division: "SOLO" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/rule-sets/5?company_id=1&division=SOLO")
    expect(result.current.data?.data?.status).toBe("ACTIVE")
    expect(result.current.data?.constants[0]).toMatchObject({ key: "UMK", value: "2500000", effective: true })
    expect(result.current.data?.components[0]).toMatchObject({ type: "Tunjangan", formula: "PREMI", paramsJson: "{\"a\":1}" })
  })
})
