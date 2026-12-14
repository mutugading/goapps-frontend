// Rule set read BFF routes (T151, D-103): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listRuleSets = vi.fn()
const getRuleSet = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ listRuleSets, getRuleSet }) }
})

import { GET as listRoute } from "@/app/api/v1/payroll/rule-sets/route"
import { GET as detailRoute } from "@/app/api/v1/payroll/rule-sets/[id]/route"

const BASE = "http://localhost:3000/api/v1/payroll/rule-sets"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const get = (path: string) => new NextRequest(`${BASE}${path}`)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET rule-sets", () => {
  it("forwards companyId (camelCase and snake_case)", async () => {
    listRuleSets.mockResolvedValue({ base: OK, data: [{ id: 3, name: "RS 2027" }] })
    const res = await listRoute(get("?companyId=1"))
    expect(res.status).toBe(200)
    expect(listRuleSets.mock.calls[0][0]).toEqual({ companyId: 1 })
    expect((await res.json()).data[0].name).toBe("RS 2027")
    await listRoute(get("?company_id=2"))
    expect(listRuleSets.mock.calls[1][0]).toEqual({ companyId: 2 })
  })

  it.each(["", "companyId=0", "companyId=-1", "companyId=32768", "companyId=1.5", "companyId=abc"])(
    "rejects '%s' with 400 and no gRPC",
    async (qs) => {
      expect((await listRoute(get(`?${qs}`))).status).toBe(400)
      expect(listRuleSets).not.toHaveBeenCalled()
    }
  )

  it("accepts company 32767", async () => {
    listRuleSets.mockResolvedValue({ base: OK, data: [] })
    expect((await listRoute(get("?companyId=32767"))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listRuleSets.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await listRoute(get("?companyId=9"))).status).toBe(403)
  })
})

describe("GET rule-sets/{id}", () => {
  it("forwards id, company and trimmed division and relays constants/components", async () => {
    getRuleSet.mockResolvedValue({ base: OK, data: { id: 5 }, constants: [{ key: "UMK", value: "2500000" }], components: [{ id: 1 }] })
    const res = await detailRoute(get("/5?companyId=1&division=%20SOLO%20"), ctx("5"))
    expect(res.status).toBe(200)
    expect(getRuleSet.mock.calls[0][0]).toEqual({ id: 5, companyId: 1, division: "SOLO" })
    const body = await res.json()
    expect(body.constants[0].key).toBe("UMK")
    expect(body.components).toHaveLength(1)
    await detailRoute(get("/5?company_id=1"), ctx("5"))
    expect(getRuleSet.mock.calls[1][0]).toEqual({ id: 5, companyId: 1, division: "" })
  })

  it.each(["0", "-1", "abc", "1.5"])("rejects id '%s' with 400 and no gRPC", async (id) => {
    expect((await detailRoute(get(`/${id}?companyId=1`), ctx(id))).status).toBe(400)
    expect(getRuleSet).not.toHaveBeenCalled()
  })

  it.each(["", "companyId=0", "companyId=32768", `companyId=1&division=${"D".repeat(31)}`])(
    "rejects query '%s' with 400 and no gRPC",
    async (qs) => {
      expect((await detailRoute(get(`/5?${qs}`), ctx("5"))).status).toBe(400)
      expect(getRuleSet).not.toHaveBeenCalled()
    }
  )

  it("maps NOT_FOUND to 404", async () => {
    getRuleSet.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "not found"))
    expect((await detailRoute(get("/5?companyId=1"), ctx("5"))).status).toBe(404)
  })
})
