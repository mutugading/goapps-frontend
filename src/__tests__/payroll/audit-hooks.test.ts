// Payroll audit hooks (T158, D-104): query keys, request paths, enabled rules, decoding, retry rules.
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

import { payrollAuditKeys, auditLogsPath, usePayrollAuditLogs } from "@/hooks/payroll/use-payroll-audit"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => get.mockReset())

describe("audit keys and paths", () => {
  it("keys are scoped under payroll/audit", () => {
    expect(payrollAuditKeys.all).toEqual(["payroll", "audit"])
    expect(payrollAuditKeys.list({ companyId: 1 })[2]).toBe("list")
  })

  it("path uses snake_case and skips empty values", () => {
    expect(auditLogsPath({ companyId: 1, entityKey: "r-1", from: "2026-12-01T00:00:00Z", cursor: "9", division: "" })).toBe(
      "/api/v1/payroll/audit-logs?company_id=1&entity_key=r-1&from=2026-12-01T00%3A00%3A00Z&cursor=9"
    )
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollAuditLogs).toBe(usePayrollAuditLogs)
  })
})

describe("usePayrollAuditLogs", () => {
  it("is disabled without a company", () => {
    const { result } = renderHook(() => usePayrollAuditLogs({ companyId: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes entries and nextCursor", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 9, at: "2026-12-14T01:00:00Z", actor: "budi", action: "RUN_CREATE", entity: "RUN", entityKey: "r-1", division: "SOLO", beforeJson: "", afterJson: '{"a":1}', ip: "10.0.0.1" }],
      nextCursor: "9",
    })
    const { result } = renderHook(() => usePayrollAuditLogs({ companyId: 1, action: "RUN_CREATE", cursor: "20" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/audit-logs?company_id=1&action=RUN_CREATE&cursor=20")
    expect(result.current.data?.nextCursor).toBe("9")
    expect(result.current.data?.data[0]).toMatchObject({ id: 9, actor: "budi", afterJson: '{"a":1}', ip: "10.0.0.1" })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollAuditLogs({ companyId: 1 }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})
