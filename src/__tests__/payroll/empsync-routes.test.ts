// Employee sync history read BFF routes (T189, D-112 (1)): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listEmployeeSyncRuns = vi.fn()
const getEmployeeSyncRun = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ listEmployeeSyncRuns, getEmployeeSyncRun }) }
})

import { GET as listRoute } from "@/app/api/v1/payroll/employee-sync-runs/route"
import { GET as getRoute } from "@/app/api/v1/payroll/employee-sync-runs/[id]/route"

const BASE = "http://localhost:3000/api/v1/payroll/employee-sync-runs"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET employee-sync-runs", () => {
  it("forwards company, limit and cursor (camelCase and snake_case) and relays the response", async () => {
    listEmployeeSyncRuns.mockResolvedValue({ base: OK, data: [{ id: 7 }], nextCursor: "7" })
    const res = await listRoute(new NextRequest(`${BASE}?companyId=1`))
    expect(res.status).toBe(200)
    expect(listEmployeeSyncRuns.mock.calls[0][0]).toEqual({ companyId: 1, limit: 0, cursor: "" })
    expect((await res.json()).nextCursor).toBe("7")
    await listRoute(new NextRequest(`${BASE}?company_id=2&limit=20&cursor=88`))
    expect(listEmployeeSyncRuns.mock.calls[1][0]).toEqual({ companyId: 2, limit: 20, cursor: "88" })
  })

  it.each(["", "?companyId=0", "?companyId=32768", "?companyId=abc", "?companyId=1&limit=201", "?companyId=1&limit=-1", `?companyId=1&cursor=${"x".repeat(101)}`])(
    "400 without a gRPC call for %s",
    async (qs) => {
      const res = await listRoute(new NextRequest(`${BASE}${qs}`))
      expect(res.status).toBe(400)
      expect(listEmployeeSyncRuns).not.toHaveBeenCalled()
    }
  )

  it("maps gRPC errors to HTTP status", async () => {
    listEmployeeSyncRuns.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "no permission"))
    expect((await listRoute(new NextRequest(`${BASE}?companyId=1`))).status).toBe(403)
  })
})

describe("GET employee-sync-runs/{id}", () => {
  it("forwards id, company, trimmed category and paging", async () => {
    getEmployeeSyncRun.mockResolvedValue({ base: OK, run: { id: 7 }, items: [], nextCursor: "" })
    const res = await getRoute(new NextRequest(`${BASE}/7?companyId=1`), ctx("7"))
    expect(res.status).toBe(200)
    expect(getEmployeeSyncRun.mock.calls[0][0]).toEqual({ id: 7, companyId: 1, category: "", limit: 0, cursor: "" })
    await getRoute(new NextRequest(`${BASE}/7?company_id=1&category=%20VALUE_DIFF%20&limit=10&cursor=5`), ctx("7"))
    expect(getEmployeeSyncRun.mock.calls[1][0]).toEqual({ id: 7, companyId: 1, category: "VALUE_DIFF", limit: 10, cursor: "5" })
  })

  it.each([
    ["abc", "?companyId=1"],
    ["0", "?companyId=1"],
    ["7", ""],
    ["7", "?companyId=1&limit=201"],
    ["7", `?companyId=1&category=${"x".repeat(41)}`],
  ])("400 without a gRPC call for id=%s %s", async (id, qs) => {
    const res = await getRoute(new NextRequest(`${BASE}/${id}${qs}`), ctx(id))
    expect(res.status).toBe(400)
    expect(getEmployeeSyncRun).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    getEmployeeSyncRun.mockRejectedValue(grpcError(grpc.status.NOT_FOUND, "run not found"))
    expect((await getRoute(new NextRequest(`${BASE}/7?companyId=1`), ctx("7"))).status).toBe(404)
  })
})
