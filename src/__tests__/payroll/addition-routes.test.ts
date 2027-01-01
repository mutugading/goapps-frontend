// Addition read BFF routes (T158, D-104): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listAdditions = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ listAdditions }) }
})

import { GET as listRoute } from "@/app/api/v1/payroll/additions/route"

const BASE = "http://localhost:3000/api/v1/payroll/additions"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
const get = (qs: string) => new NextRequest(`${BASE}${qs}`)
const Q = "?companyId=1&yymm=202612&division=SOLO"

describe("GET additions", () => {
  it("forwards company, period, division with defaults and relays rows + totals", async () => {
    listAdditions.mockResolvedValue({
      base: OK,
      data: [{ nik: "T0001", type: "T", componentId: 5, amount: "***" }],
      nextCursor: "T0001|T|5",
      totals: [{ type: "T", componentId: 5, componentName: "Tunjangan", count: 1, total: "***" }],
    })
    const res = await listRoute(get(Q))
    expect(res.status).toBe(200)
    expect(listAdditions.mock.calls[0][0]).toEqual({
      companyId: 1, yymm: 202612, division: "SOLO", nik: "", type: "", componentId: 0, source: "", limit: 0, cursor: "",
    })
    const body = await res.json()
    expect(body.nextCursor).toBe("T0001|T|5")
    expect(body.totals[0].total).toBe("***")
  })

  it("forwards every filter (camelCase and snake_case), trimmed", async () => {
    listAdditions.mockResolvedValue({ base: OK, data: [], nextCursor: "", totals: [] })
    await listRoute(get("?company_id=2&yymm=202701&division=%20SMG%20&nik=T0002&type=P&component_id=7&source=UPLOAD&limit=100&cursor=x"))
    expect(listAdditions.mock.calls[0][0]).toEqual({
      companyId: 2, yymm: 202701, division: "SMG", nik: "T0002", type: "P", componentId: 7, source: "UPLOAD", limit: 100, cursor: "x",
    })
  })

  it.each([
    "",
    "?yymm=202612&division=SOLO",
    "?companyId=0&yymm=202612&division=SOLO",
    "?companyId=32768&yymm=202612&division=SOLO",
    "?companyId=1&division=SOLO",
    "?companyId=1&yymm=190000&division=SOLO",
    "?companyId=1&yymm=1000000&division=SOLO",
    "?companyId=1&yymm=202612",
    "?companyId=1&yymm=202612&division=%20%20",
    `?companyId=1&yymm=202612&division=${"x".repeat(31)}`,
    `${Q}&nik=${"x".repeat(16)}`,
    `${Q}&type=X`,
    `${Q}&type=t`,
    `${Q}&source=EXCEL`,
    `${Q}&componentId=-1`,
    `${Q}&componentId=1.5`,
    `${Q}&limit=201`,
    `${Q}&cursor=${"x".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await listRoute(get(qs))).status).toBe(400)
    expect(listAdditions).not.toHaveBeenCalled()
  })

  it.each(["MANUAL", "UPLOAD", "LOAN", "MIGRASI"])("accepts source %s", async (source) => {
    listAdditions.mockResolvedValue({ base: OK, data: [], nextCursor: "", totals: [] })
    expect((await listRoute(get(`${Q}&source=${source}`))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listAdditions.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await listRoute(get(Q))).status).toBe(403)
  })
})
