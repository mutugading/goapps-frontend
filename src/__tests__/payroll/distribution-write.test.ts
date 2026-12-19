// Payroll distribution write BFF + hooks (T225, D-123 (4)(5)): body -> RPC argument, 400 before gRPC (reason >= 5,
// Idempotency-Key on create), Idempotency-Key forwarded as gRPC metadata, gRPC error -> HTTP status, hook paths/bodies,
// cache invalidation, toasts. Queue only: nothing here sends mail.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const { post, toastSuccess, toastError } = vi.hoisted(() => ({ post: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { ...actual.apiClient, post: (...a: unknown[]) => post(...a) } }
})
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }))

const createDistribution = vi.fn()
const cancelDistribution = vi.fn()
const retryFailedDistribution = vi.fn()
const resendDistributionItem = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  const g = await import("@grpc/grpc-js")
  return {
    ...actual,
    createMetadataFromRequest: () => new g.Metadata(),
    getPayrollClient: () => ({ createDistribution, cancelDistribution, retryFailedDistribution, resendDistributionItem }),
  }
})

import { POST as createRoute } from "@/app/api/v1/payroll/distributions/route"
import { POST as cancelRoute } from "@/app/api/v1/payroll/distributions/[id]/cancel/route"
import { POST as retryRoute } from "@/app/api/v1/payroll/distributions/[id]/retry-failed/route"
import { POST as resendRoute } from "@/app/api/v1/payroll/distributions/items/[id]/resend/route"
import {
  distributionCancelPath,
  distributionItemResendPath,
  distributionRetryFailedPath,
  distributionsWritePath,
  isValidDistributionReason,
  payrollDistributionKeys,
  useCancelDistribution,
  useCreateDistribution,
  useResendDistributionItem,
  useRetryFailedDistribution,
} from "@/hooks/payroll/use-payroll-distribution"
import * as hooks from "@/hooks/payroll"

const BASE = "http://localhost:3000/api/v1/payroll/distributions"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const req = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${BASE}${path}`, {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json", ...headers },
  })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const KEY = { "Idempotency-Key": "k-123" }
const createBody = { companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true, scheduledAt: "2026-12-20T01:00:00Z" }

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("POST distributions (create)", () => {
  it("forwards the body and the Idempotency-Key as gRPC metadata", async () => {
    createDistribution.mockResolvedValue({ base: OK, data: { id: 9 }, total: 10, queued: 9, noEmail: 1 })
    const res = await createRoute(req("", createBody, KEY))
    expect(res.status).toBe(200)
    expect(createDistribution.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true, scheduledAt: "2026-12-20T01:00:00Z",
    })
    expect((createDistribution.mock.calls[0][1] as grpc.Metadata).get("idempotency-key")).toEqual(["k-123"])
    expect((await res.json()).queued).toBe(9)
  })

  it("defaults allowDuplicateEmail=false and scheduledAt empty", async () => {
    createDistribution.mockResolvedValue({ base: OK })
    await createRoute(req("", { companyId: 1, division: " SOLO ", yymm: 202611 }, KEY))
    expect(createDistribution.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: false, scheduledAt: "",
    })
  })

  it.each([
    ["no Idempotency-Key", createBody, {}],
    ["blank Idempotency-Key", createBody, { "Idempotency-Key": "   " }],
    ["Idempotency-Key over 128", createBody, { "Idempotency-Key": "k".repeat(129) }],
    ["companyId 0", { ...createBody, companyId: 0 }, KEY],
    ["companyId 32768", { ...createBody, companyId: 32768 }, KEY],
    ["blank division", { ...createBody, division: " " }, KEY],
    ["division over 30", { ...createBody, division: "D".repeat(31) }, KEY],
    ["yymm 189912", { ...createBody, yymm: 189912 }, KEY],
    ["yymm string", { ...createBody, yymm: "202611" }, KEY],
    ["allowDuplicateEmail string", { ...createBody, allowDuplicateEmail: "yes" }, KEY],
    ["scheduledAt over 40", { ...createBody, scheduledAt: "x".repeat(41) }, KEY],
    ["scheduledAt number", { ...createBody, scheduledAt: 5 }, KEY],
    ["invalid JSON", "{nope", KEY],
  ])("rejects %s with 400 and no gRPC", async (_n, body, headers) => {
    expect((await createRoute(req("", body, headers))).status).toBe(400)
    expect(createDistribution).not.toHaveBeenCalled()
  })

  it.each([
    [grpc.status.PERMISSION_DENIED, 403],
    [grpc.status.NOT_FOUND, 404],
  ])("maps gRPC code %i to HTTP %i", async (code, http) => {
    createDistribution.mockRejectedValueOnce(grpcError(code, "x"))
    expect((await createRoute(req("", createBody, KEY))).status).toBe(http)
  })

  it("relays a business error carried in base as its status", async () => {
    createDistribution.mockResolvedValue({ base: { isSuccess: false, statusCode: "409", message: "period not APPROVED", validationErrors: [] } })
    expect((await createRoute(req("", createBody, KEY))).status).toBe(409)
  })
})

describe.each([
  ["cancel", cancelRoute, cancelDistribution],
  ["retry-failed", retryRoute, retryFailedDistribution],
] as const)("POST distributions/{id}/%s", (name, route, rpc) => {
  it("forwards batchId and the trimmed reason; the key is optional but forwarded when sent", async () => {
    rpc.mockResolvedValue({ base: OK, data: { id: 4 }, retried: 2 })
    const res = await route(req(`/4/${name}`, { reason: "  salah periode  " }), ctx("4"))
    expect(res.status).toBe(200)
    expect(rpc.mock.calls[0][0]).toEqual({ batchId: 4, reason: "salah periode" })
    expect((rpc.mock.calls[0][1] as grpc.Metadata).get("idempotency-key")).toEqual([])
    await route(req(`/4/${name}`, { reason: "salah periode" }, KEY), ctx("4"))
    expect((rpc.mock.calls[1][1] as grpc.Metadata).get("idempotency-key")).toEqual(["k-123"])
  })

  it.each([
    ["reason 4 chars", { reason: "abcd" }, "4"],
    ["reason blank", { reason: "     " }, "4"],
    ["reason missing", {}, "4"],
    ["reason over 500", { reason: "r".repeat(501) }, "4"],
    ["reason number", { reason: 12345 }, "4"],
    ["invalid id 0", { reason: "valid reason" }, "0"],
    ["invalid id abc", { reason: "valid reason" }, "abc"],
    ["invalid id 1.5", { reason: "valid reason" }, "1.5"],
  ])("rejects %s with 400 and no gRPC", async (_n, body, id) => {
    expect((await route(req(`/${id}/${name}`, body), ctx(id))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })

  it("accepts a 500-char reason (boundary)", async () => {
    rpc.mockResolvedValue({ base: OK })
    expect((await route(req(`/4/${name}`, { reason: "r".repeat(500) }), ctx("4"))).status).toBe(200)
  })

  it("maps NOT_FOUND to 404 and PERMISSION_DENIED to 403", async () => {
    rpc.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "batch not found"))
    expect((await route(req(`/4/${name}`, { reason: "valid reason" }), ctx("4"))).status).toBe(404)
    rpc.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await route(req(`/4/${name}`, { reason: "valid reason" }), ctx("4"))).status).toBe(403)
  })
})

describe("POST distributions/items/{id}/resend", () => {
  it("forwards itemId, reason and allowDuplicateEmail", async () => {
    resendDistributionItem.mockResolvedValue({ base: OK, newItemId: 77 })
    const res = await resendRoute(req("/items/12/resend", { reason: " email diganti ", allowDuplicateEmail: true }, KEY), ctx("12"))
    expect(res.status).toBe(200)
    expect(resendDistributionItem.mock.calls[0][0]).toEqual({ itemId: 12, reason: "email diganti", allowDuplicateEmail: true })
    expect((resendDistributionItem.mock.calls[0][1] as grpc.Metadata).get("idempotency-key")).toEqual(["k-123"])
    expect((await res.json()).newItemId).toBe(77)
  })

  it("defaults allowDuplicateEmail=false", async () => {
    resendDistributionItem.mockResolvedValue({ base: OK })
    await resendRoute(req("/items/12/resend", { reason: "email diganti" }), ctx("12"))
    expect(resendDistributionItem.mock.calls[0][0]).toEqual({ itemId: 12, reason: "email diganti", allowDuplicateEmail: false })
  })

  it.each([
    ["reason short", { reason: "abc" }, "12"],
    ["allowDuplicateEmail string", { reason: "valid reason", allowDuplicateEmail: "true" }, "12"],
    ["item id 0", { reason: "valid reason" }, "0"],
    ["item id abc", { reason: "valid reason" }, "abc"],
  ])("rejects %s with 400 and no gRPC", async (_n, body, id) => {
    expect((await resendRoute(req(`/items/${id}/resend`, body), ctx(id))).status).toBe(400)
    expect(resendDistributionItem).not.toHaveBeenCalled()
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    resendDistributionItem.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await resendRoute(req("/items/12/resend", { reason: "valid reason" }), ctx("12"))).status).toBe(403)
  })
})

function setupClient() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(qc, "invalidateQueries")
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
  return { wrapper, invalidate }
}

describe("distribution write paths and barrel", () => {
  it("builds the BFF paths", () => {
    expect(distributionsWritePath).toBe("/api/v1/payroll/distributions")
    expect(distributionCancelPath(4)).toBe("/api/v1/payroll/distributions/4/cancel")
    expect(distributionRetryFailedPath(4)).toBe("/api/v1/payroll/distributions/4/retry-failed")
    expect(distributionItemResendPath(12)).toBe("/api/v1/payroll/distributions/items/12/resend")
  })

  it("validates the reason like the proto (5..500, trimmed)", () => {
    expect(isValidDistributionReason("abcd")).toBe(false)
    expect(isValidDistributionReason("  abcd  ")).toBe(false)
    expect(isValidDistributionReason("abcde")).toBe(true)
    expect(isValidDistributionReason("r".repeat(500))).toBe(true)
    expect(isValidDistributionReason("r".repeat(501))).toBe(false)
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.useCreateDistribution).toBe(useCreateDistribution)
    expect(hooks.useCancelDistribution).toBe(useCancelDistribution)
    expect(hooks.useRetryFailedDistribution).toBe(useRetryFailedDistribution)
    expect(hooks.useResendDistributionItem).toBe(useResendDistributionItem)
  })
})

describe("useCreateDistribution", () => {
  it("posts the body with the given Idempotency-Key, no auto-retry, and invalidates the distribution cache", async () => {
    post.mockResolvedValue({ base: OK, data: { id: 9 }, total: 10, queued: 9, noEmailNiks: ["T1"] })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCreateDistribution(), { wrapper })
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync({ companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true, idempotencyKey: "abc" })
    })
    expect(post).toHaveBeenCalledWith(
      "/api/v1/payroll/distributions",
      { companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true },
      { headers: { "Idempotency-Key": "abc" }, retries: 0 }
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollDistributionKeys.all })
    expect(toastSuccess).toHaveBeenCalledTimes(1)
    expect(out).toMatchObject({ total: 10, queued: 9, noEmailNiks: ["T1"] })
  })

  it("generates a fresh Idempotency-Key per call when none is given", async () => {
    post.mockResolvedValue({ base: OK })
    const { wrapper } = setupClient()
    const { result } = renderHook(() => useCreateDistribution(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ companyId: 1, division: "SOLO", yymm: 202611 })
      await result.current.mutateAsync({ companyId: 1, division: "SOLO", yymm: 202611 })
    })
    const k1 = post.mock.calls[0][2].headers["Idempotency-Key"]
    const k2 = post.mock.calls[1][2].headers["Idempotency-Key"]
    expect(k1).toBeTruthy()
    expect(k1).not.toBe(k2)
  })

  it("toasts the error and does not invalidate", async () => {
    post.mockRejectedValueOnce(new Error("period not APPROVED"))
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCreateDistribution(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ companyId: 1, division: "SOLO", yymm: 202611 }).catch(() => {})
    })
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("period not APPROVED"))
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe("cancel / retry-failed / resend hooks", () => {
  it("useCancelDistribution posts the trimmed reason and invalidates", async () => {
    post.mockResolvedValue({ base: OK, data: { id: 4, status: "CANCELLED" } })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useCancelDistribution(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ id: 4, reason: "  salah periode " })
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/distributions/4/cancel", { reason: "salah periode" }, { retries: 0 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollDistributionKeys.all })
    expect(toastSuccess).toHaveBeenCalledTimes(1)
  })

  it("useRetryFailedDistribution posts the reason and toasts the retried count", async () => {
    post.mockResolvedValue({ base: OK, data: { id: 4 }, retried: 3 })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useRetryFailedDistribution(), { wrapper })
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync({ id: 4, reason: "SMTP sudah pulih" })
    })
    expect(post).toHaveBeenCalledWith("/api/v1/payroll/distributions/4/retry-failed", { reason: "SMTP sudah pulih" }, { retries: 0 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollDistributionKeys.all })
    expect(toastSuccess.mock.calls[0][0]).toContain("3")
    expect(out?.retried).toBe(3)
  })

  it("useResendDistributionItem posts reason + allowDuplicateEmail (default false) and decodes newItemId", async () => {
    post.mockResolvedValue({ base: OK, data: { id: 4 }, newItemId: 77 })
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useResendDistributionItem(), { wrapper })
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync({ id: 12, reason: "email diganti" })
    })
    expect(post).toHaveBeenCalledWith(
      "/api/v1/payroll/distributions/items/12/resend",
      { reason: "email diganti", allowDuplicateEmail: false },
      { retries: 0 }
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: payrollDistributionKeys.all })
    expect(out?.newItemId).toBe(77)
  })

  it.each([
    ["cancel", useCancelDistribution, "Failed to cancel distribution batch"],
    ["retry", useRetryFailedDistribution, "Failed to retry failed distribution items"],
    ["resend", useResendDistributionItem, "Failed to resend distribution item"],
  ] as const)("%s toasts the fallback message on an empty error and does not invalidate", async (_n, useHook, fallback) => {
    post.mockRejectedValueOnce(new Error(""))
    const { wrapper, invalidate } = setupClient()
    const { result } = renderHook(() => useHook(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ id: 1, reason: "valid reason" }).catch(() => {})
    })
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(fallback))
    expect(invalidate).not.toHaveBeenCalled()
  })
})
