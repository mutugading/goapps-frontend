// Subsidy read BFF routes (T158, D-104): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listSubsidyRules = vi.fn()
const listSubsidyOverrides = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ listSubsidyRules, listSubsidyOverrides }) }
})

import { GET as rulesRoute } from "@/app/api/v1/payroll/subsidy-rules/route"
import { GET as overridesRoute } from "@/app/api/v1/payroll/subsidy-overrides/route"

const RULES = "http://localhost:3000/api/v1/payroll/subsidy-rules"
const OVERRIDES = "http://localhost:3000/api/v1/payroll/subsidy-overrides"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET subsidy-rules", () => {
  const get = (qs: string) => new NextRequest(`${RULES}${qs}`)

  it("forwards company and filters (camelCase and snake_case)", async () => {
    listSubsidyRules.mockResolvedValue({ base: OK, data: [{ id: 3, name: "Subsidi A" }] })
    const res = await rulesRoute(get("?companyId=1"))
    expect(res.status).toBe(200)
    expect(listSubsidyRules.mock.calls[0][0]).toEqual({ companyId: 1, status: "", appliesTo: "", yymm: 0 })
    expect((await res.json()).data[0].name).toBe("Subsidi A")
    await rulesRoute(get("?company_id=2&status=ACTIVE&applies_to=THR&yymm=202612"))
    expect(listSubsidyRules.mock.calls[1][0]).toEqual({ companyId: 2, status: "ACTIVE", appliesTo: "THR", yymm: 202612 })
  })

  it.each([
    "",
    "?companyId=0",
    "?companyId=32768",
    "?companyId=1.5",
    "?companyId=1&status=OPEN",
    "?companyId=1&status=active",
    "?companyId=1&appliesTo=ALL",
    "?companyId=1&yymm=-1",
    "?companyId=1&yymm=1000000",
    "?companyId=1&yymm=abc",
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await rulesRoute(get(qs))).status).toBe(400)
    expect(listSubsidyRules).not.toHaveBeenCalled()
  })

  it.each(["DRAFT", "PENDING_APPROVAL", "ACTIVE", "RETIRED"])("accepts status %s", async (status) => {
    listSubsidyRules.mockResolvedValue({ base: OK, data: [] })
    expect((await rulesRoute(get(`?companyId=1&status=${status}`))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listSubsidyRules.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await rulesRoute(get("?companyId=9"))).status).toBe(403)
  })
})

describe("GET subsidy-overrides", () => {
  const get = (qs: string) => new NextRequest(`${OVERRIDES}${qs}`)

  it("forwards company, period, trimmed filters and paging", async () => {
    listSubsidyOverrides.mockResolvedValue({ base: OK, data: [{ nik: "T0001", amount: "***" }], nextCursor: "c2" })
    const res = await overridesRoute(get("?companyId=1&yymm=202612"))
    expect(res.status).toBe(200)
    expect(listSubsidyOverrides.mock.calls[0][0]).toEqual({ companyId: 1, yymm: 202612, division: "", nik: "", limit: 0, cursor: "" })
    expect((await res.json()).nextCursor).toBe("c2")
    await overridesRoute(get("?company_id=2&yymm=202701&division=%20SOLO%20&nik=T0001&limit=50&cursor=c1"))
    expect(listSubsidyOverrides.mock.calls[1][0]).toEqual({ companyId: 2, yymm: 202701, division: "SOLO", nik: "T0001", limit: 50, cursor: "c1" })
  })

  it.each([
    "",
    "?companyId=1",
    "?companyId=1&yymm=0",
    "?companyId=1&yymm=190000",
    "?companyId=1&yymm=1000000",
    "?yymm=202612",
    "?companyId=0&yymm=202612",
    "?companyId=1&yymm=202612&limit=201",
    `?companyId=1&yymm=202612&nik=${"x".repeat(16)}`,
    `?companyId=1&yymm=202612&division=${"x".repeat(31)}`,
    `?companyId=1&yymm=202612&cursor=${"x".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await overridesRoute(get(qs))).status).toBe(400)
    expect(listSubsidyOverrides).not.toHaveBeenCalled()
  })

  it("accepts the boundary periods", async () => {
    listSubsidyOverrides.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await overridesRoute(get("?companyId=1&yymm=190001"))).status).toBe(200)
    expect((await overridesRoute(get("?companyId=1&yymm=999912"))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listSubsidyOverrides.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await overridesRoute(get("?companyId=9&yymm=202612"))).status).toBe(403)
  })
})
