// Payroll master read hooks (T113, D-94): query keys, request paths, hook fetch + retry rules.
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
  payrollMasterKeys,
  employeesPath,
  employeeComponentsPath,
  componentsPath,
  componentPath,
  componentTemplatePath,
  companiesPath,
  divisionsPath,
  shouldRetryMasterQuery,
  usePayrollEmployees,
  usePayrollEmployeeComponents,
  usePayrollComponents,
  usePayrollComponent,
  usePayrollComponentTemplate,
  usePayrollCompanies,
  usePayrollDivisions,
} from "@/hooks/payroll/use-payroll-master"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
  function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
  return Wrapper
}

beforeEach(() => get.mockReset())

describe("master query keys", () => {
  it("are scoped under payroll/master", () => {
    expect(payrollMasterKeys.all).toEqual(["payroll", "master"])
    expect(payrollMasterKeys.employees({ division: "SOLO" })).toEqual([
      "payroll", "master", "employees", JSON.stringify({ division: "SOLO" }),
    ])
    expect(payrollMasterKeys.employeeComponents("T0001", "SOLO", 1)).toEqual([
      "payroll", "master", "employee-components", "T0001", "SOLO", 1,
    ])
    expect(payrollMasterKeys.component(4)).toEqual(["payroll", "master", "component", 4])
    expect(payrollMasterKeys.template("A")).toEqual(["payroll", "master", "template", "A"])
    expect(payrollMasterKeys.divisions(2)).toEqual(["payroll", "master", "divisions", 2])
  })
})

describe("path builders", () => {
  it("build query strings in snake_case and skip empty values", () => {
    expect(employeesPath()).toBe("/api/v1/payroll/employees")
    expect(employeesPath({ companyId: 1, division: "SOLO", stsPayroll: 2, q: "T00", limit: 50 })).toBe(
      "/api/v1/payroll/employees?company_id=1&division=SOLO&sts_payroll=2&q=T00&limit=50"
    )
    expect(componentsPath({ type: "T", status: "", cursor: "abc" })).toBe("/api/v1/payroll/components?type=T&cursor=abc")
  })

  it("encode path segments", () => {
    expect(employeeComponentsPath("T/0001", "A B")).toBe("/api/v1/payroll/employees/T%2F0001/components?division=A+B")
    expect(componentPath(7)).toBe("/api/v1/payroll/components/7")
    expect(componentTemplatePath("A 1")).toBe("/api/v1/payroll/component-templates/A%201")
    expect(companiesPath).toBe("/api/v1/payroll/companies")
    expect(divisionsPath(2)).toBe("/api/v1/payroll/companies/2/divisions")
  })
})

describe("shouldRetryMasterQuery", () => {
  it("does not retry 4xx and stops after two retries on others", () => {
    expect(shouldRetryMasterQuery(0, new ApiError("forbidden", 403))).toBe(false)
    expect(shouldRetryMasterQuery(0, new ApiError("boom", 500))).toBe(true)
    expect(shouldRetryMasterQuery(2, new ApiError("boom", 500))).toBe(false)
    expect(shouldRetryMasterQuery(0, new Error("network"))).toBe(true)
  })
})

describe("master hooks", () => {
  it("usePayrollEmployees decodes data and nextCursor", async () => {
    get.mockResolvedValue({ base: OK, data: [{ nik: "T0001", name: "Uji Satu" }], nextCursor: "c2" })
    const { result } = renderHook(() => usePayrollEmployees({ division: "SOLO" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/employees?division=SOLO")
    expect(result.current.data?.nextCursor).toBe("c2")
    expect(result.current.data?.data[0].nik).toBe("T0001")
  })

  it("usePayrollEmployeeComponents is disabled for an empty NIK and fetches otherwise", async () => {
    const off = renderHook(() => usePayrollEmployeeComponents(""), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
    get.mockResolvedValue({ base: OK, employeeId: 9, items: [] })
    const { result } = renderHook(() => usePayrollEmployeeComponents("T0001", "SOLO"), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/employees/T0001/components?division=SOLO")
    expect(result.current.data?.employeeId).toBe(9)
  })

  it("usePayrollComponents and usePayrollComponent", async () => {
    get.mockResolvedValueOnce({ base: OK, data: [], nextCursor: "" })
    const list = renderHook(() => usePayrollComponents({ type: "T" }), { wrapper: wrapper() })
    await waitFor(() => expect(list.result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/components?type=T")

    const off = renderHook(() => usePayrollComponent(0), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    get.mockResolvedValueOnce({ base: OK, data: { sysid: 5 } })
    const one = renderHook(() => usePayrollComponent(5), { wrapper: wrapper() })
    await waitFor(() => expect(one.result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenLastCalledWith("/api/v1/payroll/components/5")
    expect(one.result.current.data?.sysid).toBe(5)
  })

  it("usePayrollComponentTemplate waits for a level", async () => {
    const off = renderHook(() => usePayrollComponentTemplate("  "), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    get.mockResolvedValue({ base: OK, level: "A1", items: [] })
    const { result } = renderHook(() => usePayrollComponentTemplate("A1"), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/component-templates/A1")
    expect(result.current.data?.level).toBe("A1")
  })

  it("usePayrollCompanies and usePayrollDivisions", async () => {
    get.mockResolvedValueOnce({ base: OK, data: [{ companyId: 1, name: "PT Uji" }] })
    const c = renderHook(() => usePayrollCompanies(), { wrapper: wrapper() })
    await waitFor(() => expect(c.result.current.isSuccess).toBe(true))
    expect(c.result.current.data?.[0].companyId).toBe(1)

    const off = renderHook(() => usePayrollDivisions(0), { wrapper: wrapper() })
    expect(off.result.current.fetchStatus).toBe("idle")
    get.mockResolvedValueOnce({ base: OK, data: [{ code: "SOLO" }] })
    const d = renderHook(() => usePayrollDivisions(1), { wrapper: wrapper() })
    await waitFor(() => expect(d.result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenLastCalledWith("/api/v1/payroll/companies/1/divisions")
  })

  it("does not retry a 403 and surfaces the error at once", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollCompanies(), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})
