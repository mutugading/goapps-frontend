// Audit log read BFF routes (T158, D-104): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listAuditLogs = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ listAuditLogs }) }
})

import { GET as listRoute } from "@/app/api/v1/payroll/audit-logs/route"

const BASE = "http://localhost:3000/api/v1/payroll/audit-logs"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
const get = (qs: string) => new NextRequest(`${BASE}${qs}`)

describe("GET audit-logs", () => {
  it("forwards every filter (camelCase and snake_case), trimmed, with defaults", async () => {
    listAuditLogs.mockResolvedValue({ base: OK, data: [{ id: 9, action: "RUN_CREATE" }], nextCursor: "9" })
    const res = await listRoute(get("?companyId=1"))
    expect(res.status).toBe(200)
    expect(listAuditLogs.mock.calls[0][0]).toEqual({
      companyId: 1, division: "", entity: "", entityKey: "", action: "", actor: "", from: "", to: "", limit: 0, cursor: "",
    })
    expect((await res.json()).nextCursor).toBe("9")
    await listRoute(
      get("?company_id=2&division=%20SOLO%20&entity=RUN&entity_key=r-1&action=RUN_CREATE&actor=budi&from=2026-12-01T00:00:00Z&to=2026-12-08T00:00:00%2B07:00&limit=20&cursor=88")
    )
    expect(listAuditLogs.mock.calls[1][0]).toEqual({
      companyId: 2, division: "SOLO", entity: "RUN", entityKey: "r-1", action: "RUN_CREATE", actor: "budi",
      from: "2026-12-01T00:00:00Z", to: "2026-12-08T00:00:00+07:00", limit: 20, cursor: "88",
    })
  })

  it("restores a '+' offset that arrived as a space", async () => {
    listAuditLogs.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    await listRoute(get("?companyId=1&from=2026-12-01T00:00:00+07:00"))
    expect(listAuditLogs.mock.calls[0][0].from).toBe("2026-12-01T00:00:00+07:00")
  })

  it.each([
    "",
    "?companyId=0",
    "?companyId=32768",
    "?companyId=abc",
    "?companyId=1&limit=201",
    "?companyId=1&limit=-1",
    "?companyId=1&from=2026-12-01",
    "?companyId=1&to=yesterday",
    `?companyId=1&entity=${"x".repeat(41)}`,
    `?companyId=1&entityKey=${"x".repeat(201)}`,
    `?companyId=1&action=${"x".repeat(41)}`,
    `?companyId=1&actor=${"x".repeat(65)}`,
    `?companyId=1&division=${"x".repeat(31)}`,
    `?companyId=1&cursor=${"x".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await listRoute(get(qs))).status).toBe(400)
    expect(listAuditLogs).not.toHaveBeenCalled()
  })

  it("accepts limit 200 and 0", async () => {
    listAuditLogs.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await listRoute(get("?companyId=1&limit=200"))).status).toBe(200)
    expect((await listRoute(get("?companyId=1&limit=0"))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403 and does not log the response", async () => {
    listAuditLogs.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await listRoute(get("?companyId=9"))).status).toBe(403)
    listAuditLogs.mockResolvedValueOnce({ base: OK, data: [{ id: 1, afterJson: '{"secret":"x"}' }], nextCursor: "" })
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    await listRoute(get("?companyId=9"))
    expect(log).not.toHaveBeenCalled()
  })
})
