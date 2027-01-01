// Payroll GL write hooks (T135, D-98, D-100): request paths/bodies, query invalidation, decoding, toasts.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const { post, put, del, toastSuccess, toastError } = vi.hoisted(() => ({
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
      post: (...a: unknown[]) => post(...a),
      put: (...a: unknown[]) => put(...a),
      delete: (...a: unknown[]) => del(...a),
    },
  }
})
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }))

import {
  glGroupMapDeletePath,
  glSetupClosePath,
  glSetupPath,
  useApproveGLSetupChange,
  useCloseGLSetup,
  useRejectGLSetupChange,
  useCreateGLSetup,
  useDeleteGLGroupMap,
  usePutGLGroupMap,
  useUpdateGLSetup,
  useUpsertFxRate,
} from "@/hooks/payroll/use-payroll-gl-write"
import { payrollGLKeys } from "@/hooks/payroll/use-payroll-gl"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function setupClient() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(qc, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
  return { wrapper, invalidate }
}

beforeEach(() => {
  post.mockReset()
  put.mockReset()
  del.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
})

describe("GL write paths", () => {
  it("builds setup, close and delete paths", () => {
    expect(glSetupPath(5)).toBe("/api/v1/payroll/gl/setups/5")
    expect(glSetupClosePath(5)).toBe("/api/v1/payroll/gl/setups/5/close")
    expect(glGroupMapDeletePath({ companyId: 1, division: "SOLO", level: "L1", deptCode: "D01" })).toBe(
      "/api/v1/payroll/gl/group-maps?company_id=1&division=SOLO&level=L1&dept_code=D01"
    )
  })

  it("delete path omits an empty deptCode (the all-departments row)", () => {
    expect(glGroupMapDeletePath({ companyId: 1, division: "SOLO", level: "L1" })).toBe(
      "/api/v1/payroll/gl/group-maps?company_id=1&division=SOLO&level=L1"
    )
    expect(glGroupMapDeletePath({ companyId: 1, division: "SOLO", level: "L1", deptCode: "" })).not.toContain("dept_code")
  })

  it("is exported from the payroll hooks index", () => {
    expect(hooks.useCreateGLSetup).toBe(useCreateGLSetup)
    expect(hooks.useUpsertFxRate).toBe(useUpsertFxRate)
    expect(hooks.useDeleteGLGroupMap).toBe(useDeleteGLGroupMap)
  })
})

describe("GL write mutations", () => {
  it("create: posts the body, decodes the row, invalidates GL queries", async () => {
    post.mockResolvedValue({ base: OK, data: { id: "7", companyId: 1, accountMain: "2110" } })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCreateGLSetup(), { wrapper })
    const vars = {
      companyId: 1, division: "SOLO", journalType: "GAJI", glGroup: "G1", lineKind: "PAYABLE", accountMain: "2110", drcr: "C", validFrom: 202601,
      reason: "r",
    }
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync(vars)
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/gl/setups", vars)
    expect(out?.data?.accountMain).toBe("2110")
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollGLKeys.all })
    expect(toastSuccess).toHaveBeenCalled()
  })

  it("update: PUTs everything but id to /setups/{id}", async () => {
    put.mockResolvedValue({ base: OK })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useUpdateGLSetup(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ id: 5, accountMain: "2110", drcr: "D", effectiveYymm: 202701, reason: "r" })
    })
    expect(put).toHaveBeenCalledWith("/api/v1/payroll/gl/setups/5", { accountMain: "2110", drcr: "D", effectiveYymm: 202701, reason: "r" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollGLKeys.all })
  })

  it("close: posts validTo to /setups/{id}/close", async () => {
    post.mockResolvedValue({ base: OK })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => useCloseGLSetup(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ id: 5, validTo: 202612, reason: "r" })
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/gl/setups/5/close", { validTo: 202612, reason: "r" })
  })

  it("approve / reject: post the note to /setup-changes/{id}/approve|reject", async () => {
    post.mockResolvedValue({ base: OK, data: { id: "3", status: "APPLIED" } })
    const { wrapper, invalidate } = setupClient()
    const a = renderHook(() => useApproveGLSetupChange(), { wrapper })
    await act(async () => {
      await a.result.current.mutateAsync({ id: 3 })
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/gl/setup-changes/3/approve", { note: "" })
    const r = renderHook(() => useRejectGLSetupChange(), { wrapper })
    await act(async () => {
      await r.result.current.mutateAsync({ id: 4, note: "salah" })
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/gl/setup-changes/4/reject", { note: "salah" })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollGLKeys.all })
  })

  it("put group map: PUTs the key and glGroup", async () => {
    put.mockResolvedValue({ base: OK })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => usePutGLGroupMap(), { wrapper })
    const vars = { companyId: 1, division: "SOLO", level: "L1", glGroup: "G1", deptCode: "D01" }
    await act(async () => {
      await result.current.mutateAsync(vars)
    })
    expect(put).toHaveBeenCalledWith("/api/v1/payroll/gl/group-maps", vars)
  })

  it("delete group map: DELETE carries deptCode in the query (D-100)", async () => {
    del.mockResolvedValue({ base: OK, data: { companyId: 1, level: "L1", deptCode: "D01" } })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useDeleteGLGroupMap(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ companyId: 1, division: "SOLO", level: "L1", deptCode: "D01" })
    })
    expect(del).toHaveBeenCalledWith("/api/v1/payroll/gl/group-maps?company_id=1&division=SOLO&level=L1&dept_code=D01")
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollGLKeys.all })
  })

  it("upsert FX rate: rate stays a string end to end", async () => {
    put.mockResolvedValue({ base: OK, data: { rate: "16250.123456789012" } })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => useUpsertFxRate(), { wrapper })
    const vars = { rateDate: "2026-11-30", fromCcy: "USD", toCcy: "IDR", rateType: "BOOK", rate: "16250.123456789012", source: "BI" }
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync(vars)
    })
    expect(put).toHaveBeenCalledWith("/api/v1/payroll/gl/fx-rates", vars)
    expect(out?.data?.rate).toBe("16250.123456789012")
  })

  it("error: toasts the message and does not invalidate", async () => {
    put.mockRejectedValue(new Error("rate locked by FINAL export"))
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useUpsertFxRate(), { wrapper })
    await act(async () => {
      await result.current
        .mutateAsync({ rateDate: "2026-11-30", fromCcy: "USD", toCcy: "IDR", rateType: "BOOK", rate: "1", source: "BI" })
        .catch(() => {})
    })
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("rate locked by FINAL export"))
    expect(invalidate).not.toHaveBeenCalled()
    expect(toastSuccess).not.toHaveBeenCalled()
  })
})
