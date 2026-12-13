// Payroll distribution hooks (T141, D-99): query keys, request paths, enabled rules, decoding, retry rules, pre-check mutation.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { ApiError } from "@/lib/api"

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { ...actual.apiClient, get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }
})

import {
  payrollDistributionKeys,
  distributionBatchesPath,
  distributionBatchPath,
  distributionItemsPath,
  distributionPrecheckPath,
  usePayrollDistributionBatches,
  usePayrollDistributionBatch,
  usePayrollDistributionItems,
  usePayrollDistributionPrecheck,
} from "@/hooks/payroll/use-payroll-distribution"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
})

describe("distribution keys and paths", () => {
  it("keys are scoped under payroll/distribution", () => {
    expect(payrollDistributionKeys.all).toEqual(["payroll", "distribution"])
    expect(payrollDistributionKeys.batches({ companyId: 1 })[2]).toBe("batches")
    expect(payrollDistributionKeys.batch(5)).toEqual(["payroll", "distribution", "batch", 5])
    expect(payrollDistributionKeys.items({ id: 5, status: "SENT" }).slice(2, 4)).toEqual(["items", 5])
  })

  it("paths use snake_case and skip empty values", () => {
    expect(distributionBatchesPath({ companyId: 1, division: "SOLO", docType: "SLIP_GAJI", yymm: 202611, status: "", cursor: "9" })).toBe(
      "/api/v1/payroll/distributions?company_id=1&division=SOLO&doc_type=SLIP_GAJI&yymm=202611&cursor=9"
    )
    expect(distributionBatchPath(5)).toBe("/api/v1/payroll/distributions/5")
    expect(distributionItemsPath({ id: 5, status: "FAILED", limit: 20 })).toBe("/api/v1/payroll/distributions/5/items?status=FAILED&limit=20")
    expect(distributionItemsPath({ id: 5 })).toBe("/api/v1/payroll/distributions/5/items")
    expect(distributionPrecheckPath).toBe("/api/v1/payroll/distributions/precheck")
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollDistributionBatches).toBe(usePayrollDistributionBatches)
    expect(hooks.usePayrollDistributionPrecheck).toBe(usePayrollDistributionPrecheck)
  })
})

describe("usePayrollDistributionBatches", () => {
  it("is disabled without a company", () => {
    const { result } = renderHook(() => usePayrollDistributionBatches({ companyId: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes batches and nextCursor", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 7, companyId: 1, division: "SOLO", docType: "SLIP_GAJI", yymm: 202611, status: "DONE", total: 10, sent: 9, failed: 1, supersedesBatchId: 3 }],
      nextCursor: "7",
    })
    const { result } = renderHook(() => usePayrollDistributionBatches({ companyId: 1, status: "DONE", cursor: "9" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/distributions?company_id=1&status=DONE&cursor=9")
    expect(result.current.data?.nextCursor).toBe("7")
    expect(result.current.data?.data[0]).toMatchObject({ id: 7, sent: 9, failed: 1, supersedesBatchId: 3 })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollDistributionBatches({ companyId: 1 }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("usePayrollDistributionBatch", () => {
  it("is disabled without an id", () => {
    const a = renderHook(() => usePayrollDistributionBatch(undefined), { wrapper: wrapper() })
    const b = renderHook(() => usePayrollDistributionBatch(0), { wrapper: wrapper() })
    expect(a.result.current.fetchStatus).toBe("idle")
    expect(b.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes the batch and status counts", async () => {
    get.mockResolvedValue({ base: OK, data: { id: 5, status: "RUNNING", total: 4 }, statusCounts: { SENT: 3, FAILED: 1 } })
    const { result } = renderHook(() => usePayrollDistributionBatch(5), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/distributions/5")
    expect(result.current.data?.data?.status).toBe("RUNNING")
    expect(result.current.data?.statusCounts).toEqual({ SENT: 3, FAILED: 1 })
  })
})

describe("usePayrollDistributionItems", () => {
  it("is disabled without a batch id", () => {
    const { result } = renderHook(() => usePayrollDistributionItems({ id: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes items with masked email and paging", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 11, nik: "T0001", nama: "Budi", emailMasked: "b***@x.com", status: "FAILED", attempts: 2, lastError: "smtp refused ***" }],
      nextCursor: "11",
    })
    const { result } = renderHook(() => usePayrollDistributionItems({ id: 5, status: "FAILED", cursor: "3" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/distributions/5/items?status=FAILED&cursor=3")
    expect(result.current.data?.nextCursor).toBe("11")
    expect(result.current.data?.data[0]).toMatchObject({ nik: "T0001", emailMasked: "b***@x.com", attempts: 2 })
  })
})

describe("usePayrollDistributionPrecheck", () => {
  const vars = { companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true }

  it("does not call anything until mutate is invoked", () => {
    renderHook(() => usePayrollDistributionPrecheck(), { wrapper: wrapper() })
    expect(post).not.toHaveBeenCalled()
  })

  it("posts the body and decodes counts, NIK lists and existingBatchId", async () => {
    post.mockResolvedValue({
      base: OK, total: 10, queued: 6, noEmail: 2, noBirthDate: 1, duplicateEmail: 1,
      noEmailNiks: ["T0001", "T0002"], noBirthDateNiks: ["T0003"], duplicateEmailNiks: ["T0004"], existingBatchId: 8,
    })
    const { result } = renderHook(() => usePayrollDistributionPrecheck(), { wrapper: wrapper() })
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync(vars)
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/distributions/precheck", vars)
    expect(out).toMatchObject({ total: 10, queued: 6, noEmail: 2, noBirthDate: 1, duplicateEmail: 1, existingBatchId: 8 })
    expect(out?.noEmailNiks).toEqual(["T0001", "T0002"])
    expect(out?.duplicateEmailNiks).toEqual(["T0004"])
  })

  it("surfaces a backend error (period not APPROVED) as the mutation error", async () => {
    post.mockRejectedValueOnce(new ApiError("period 202611 is not APPROVED", 422))
    const { result } = renderHook(() => usePayrollDistributionPrecheck(), { wrapper: wrapper() })
    await act(async () => {
      await result.current.mutateAsync(vars).catch(() => {})
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe("period 202611 is not APPROVED")
  })
})
