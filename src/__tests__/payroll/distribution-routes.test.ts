// Payroll distribution BFF routes (T141, D-99): param/body -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listDistributionBatches = vi.fn()
const getDistributionBatch = vi.fn()
const listDistributionItems = vi.fn()
const precheckDistribution = vi.fn()
const exportDistributionReport = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ listDistributionBatches, getDistributionBatch, listDistributionItems, precheckDistribution, exportDistributionReport }),
  }
})

import { GET as listRoute } from "@/app/api/v1/payroll/distributions/route"
import { GET as detailRoute } from "@/app/api/v1/payroll/distributions/[id]/route"
import { GET as itemsRoute } from "@/app/api/v1/payroll/distributions/[id]/items/route"
import { GET as reportRoute } from "@/app/api/v1/payroll/distributions/[id]/report/route"
import { POST as precheckRoute } from "@/app/api/v1/payroll/distributions/precheck/route"

const BASE = "http://localhost:3000/api/v1/payroll/distributions"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const get = (path: string) => new NextRequest(`${BASE}${path}`)
const post = (body: unknown) =>
  new NextRequest(`${BASE}/precheck`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET distributions", () => {
  it("forwards all filters (camelCase and snake_case)", async () => {
    listDistributionBatches.mockResolvedValue({ base: OK, data: [{ id: 3 }], nextCursor: "3" })
    const res = await listRoute(get("?companyId=1&division=%20SOLO%20&docType=SLIP_GAJI&yymm=202611&status=DONE&limit=50&cursor=9"))
    expect(res.status).toBe(200)
    expect(listDistributionBatches.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", docType: "SLIP_GAJI", yymm: 202611, status: "DONE", limit: 50, cursor: "9",
    })
    expect((await res.json()).nextCursor).toBe("3")
    await listRoute(get("?company_id=2&doc_type=THR"))
    expect(listDistributionBatches.mock.calls[1][0]).toEqual({
      companyId: 2, division: "", docType: "THR", yymm: 0, status: "", limit: 0, cursor: "",
    })
  })

  it.each([
    "",
    "companyId=0",
    "companyId=32768",
    "companyId=1.5",
    "companyId=1&status=BOGUS",
    "companyId=1&yymm=-1",
    "companyId=1&yymm=1000000",
    "companyId=1&limit=201",
    "companyId=1&limit=-1",
    `companyId=1&division=${"D".repeat(31)}`,
    `companyId=1&docType=${"T".repeat(16)}`,
    `companyId=1&cursor=${"c".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await listRoute(get(`?${qs}`))).status).toBe(400)
    expect(listDistributionBatches).not.toHaveBeenCalled()
  })

  it("accepts limit 200 and yymm 0", async () => {
    listDistributionBatches.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await listRoute(get("?companyId=1&limit=200&yymm=0"))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listDistributionBatches.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await listRoute(get("?companyId=9"))).status).toBe(403)
  })
})

describe("GET distributions/{id}", () => {
  it("forwards the id and relays status counts", async () => {
    getDistributionBatch.mockResolvedValue({ base: OK, data: { id: 5 }, statusCounts: { SENT: 3, FAILED: 1 } })
    const res = await detailRoute(get("/5"), ctx("5"))
    expect(res.status).toBe(200)
    expect(getDistributionBatch.mock.calls[0][0]).toEqual({ id: 5 })
    expect((await res.json()).statusCounts.SENT).toBe(3)
  })

  it.each(["0", "-1", "abc", "1.5"])("rejects id '%s' with 400 and no gRPC", async (id) => {
    expect((await detailRoute(get(`/${id}`), ctx(id))).status).toBe(400)
    expect(getDistributionBatch).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    getDistributionBatch.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "not found"))
    expect((await detailRoute(get("/5"), ctx("5"))).status).toBe(404)
  })
})

describe("GET distributions/{id}/items", () => {
  it("forwards id, status and paging", async () => {
    listDistributionItems.mockResolvedValue({ base: OK, data: [{ id: 1, emailMasked: "a***@x.com" }], nextCursor: "1" })
    const res = await itemsRoute(get("/5/items?status=FAILED&limit=20&cursor=7"), ctx("5"))
    expect(res.status).toBe(200)
    expect(listDistributionItems.mock.calls[0][0]).toEqual({ id: 5, status: "FAILED", limit: 20, cursor: "7" })
    await itemsRoute(get("/5/items"), ctx("5"))
    expect(listDistributionItems.mock.calls[1][0]).toEqual({ id: 5, status: "", limit: 0, cursor: "" })
  })

  it.each(["status=NOPE", "status=sent", "limit=201", "limit=-1", `cursor=${"c".repeat(101)}`])(
    "rejects '%s' with 400 and no gRPC",
    async (qs) => {
      expect((await itemsRoute(get(`/5/items?${qs}`), ctx("5"))).status).toBe(400)
      expect(listDistributionItems).not.toHaveBeenCalled()
    }
  )

  it("rejects a bad batch id with 400", async () => {
    expect((await itemsRoute(get("/x/items"), ctx("x"))).status).toBe(400)
    expect(listDistributionItems).not.toHaveBeenCalled()
  })

  it("does not log the response body", async () => {
    listDistributionItems.mockResolvedValueOnce({ base: OK, data: [{ nik: "T0001", nama: "Budi" }] })
    await itemsRoute(get("/5/items"), ctx("5"))
    listDistributionItems.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await itemsRoute(get("/5/items"), ctx("5"))).status).toBe(403)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("T0001")
  })
})

describe("POST distributions/precheck", () => {
  it("forwards the body and relays the result", async () => {
    precheckDistribution.mockResolvedValue({ base: OK, total: 10, queued: 7, noEmailNiks: ["T0001"], existingBatchId: 4 })
    const res = await precheckRoute(post({ companyId: 1, division: " SOLO ", yymm: 202611, allowDuplicateEmail: true }))
    expect(res.status).toBe(200)
    expect(precheckDistribution.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: true })
    const body = await res.json()
    expect(body.existingBatchId).toBe(4)
    expect(body.noEmailNiks).toEqual(["T0001"])
  })

  it("defaults allowDuplicateEmail to false", async () => {
    precheckDistribution.mockResolvedValue({ base: OK })
    await precheckRoute(post({ companyId: 1, division: "SOLO", yymm: 202611 }))
    expect(precheckDistribution.mock.calls[0][0].allowDuplicateEmail).toBe(false)
  })

  it.each([
    ["no body", {}],
    ["invalid JSON", "not json"],
    ["array body", []],
    ["companyId 0", { companyId: 0, division: "SOLO", yymm: 202611 }],
    ["companyId 32768", { companyId: 32768, division: "SOLO", yymm: 202611 }],
    ["companyId as string", { companyId: "1", division: "SOLO", yymm: 202611 }],
    ["missing division", { companyId: 1, yymm: 202611 }],
    ["blank division", { companyId: 1, division: "  ", yymm: 202611 }],
    ["long division", { companyId: 1, division: "D".repeat(31), yymm: 202611 }],
    ["yymm below range", { companyId: 1, division: "SOLO", yymm: 190000 }],
    ["yymm above range", { companyId: 1, division: "SOLO", yymm: 1000000 }],
    ["yymm missing", { companyId: 1, division: "SOLO" }],
    ["allowDuplicateEmail not boolean", { companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: "yes" }],
  ])("rejects %s with 400 and no gRPC", async (_n, body) => {
    expect((await precheckRoute(post(body))).status).toBe(400)
    expect(precheckDistribution).not.toHaveBeenCalled()
  })

  it("maps gRPC errors and relays a business error carried in base; never logs NIKs", async () => {
    precheckDistribution.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await precheckRoute(post({ companyId: 1, division: "SOLO", yymm: 202611 }))).status).toBe(403)
    precheckDistribution.mockResolvedValueOnce({
      base: { isSuccess: false, statusCode: "422", message: "period not APPROVED", validationErrors: [] },
      noEmailNiks: ["T0001"],
    })
    expect((await precheckRoute(post({ companyId: 1, division: "SOLO", yymm: 202611 }))).status).toBe(422)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("T0001")
  })
})

describe("GET distributions/{id}/report (T146, D-102)", () => {
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

  it("relays the xlsx bytes with Content-Disposition from file_name", async () => {
    exportDistributionReport.mockResolvedValue({
      base: OK, fileContent: new Uint8Array([80, 75, 3, 4]), fileName: "distribusi_SOLO_2611_batch12.xlsx", rowCount: 7,
    })
    const res = await reportRoute(get("/12/report"), ctx("12"))
    expect(res.status).toBe(200)
    expect(exportDistributionReport.mock.calls[0][0]).toEqual({ id: 12 })
    expect(res.headers.get("Content-Type")).toBe(XLSX)
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="distribusi_SOLO_2611_batch12.xlsx"')
    expect(res.headers.get("X-Row-Count")).toBe("7")
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([80, 75, 3, 4])
  })

  it("sanitises the file name and falls back when it is empty", async () => {
    exportDistributionReport.mockResolvedValueOnce({ base: OK, fileContent: new Uint8Array([1]), fileName: 'a"b\\c.xlsx', rowCount: 0 })
    expect((await reportRoute(get("/3/report"), ctx("3"))).headers.get("Content-Disposition")).toBe('attachment; filename="a_b_c.xlsx"')
    exportDistributionReport.mockResolvedValueOnce({ base: OK, fileContent: new Uint8Array([1]), fileName: "", rowCount: 0 })
    expect((await reportRoute(get("/3/report"), ctx("3"))).headers.get("Content-Disposition")).toBe('attachment; filename="distribusi_batch3.xlsx"')
  })

  it.each(["0", "-1", "abc", "1.5", ""])("rejects id %j with 400 and no gRPC", async (id) => {
    expect((await reportRoute(get(`/${id}/report`), ctx(id))).status).toBe(400)
    expect(exportDistributionReport).not.toHaveBeenCalled()
  })

  it("maps gRPC errors, relays a business error in base, and never logs the content", async () => {
    exportDistributionReport.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await reportRoute(get("/5/report"), ctx("5"))).status).toBe(403)
    exportDistributionReport.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "batch not found"))
    expect((await reportRoute(get("/5/report"), ctx("5"))).status).toBe(404)
    exportDistributionReport.mockResolvedValueOnce({
      base: { isSuccess: false, statusCode: "404", message: "batch not found", validationErrors: [] },
      fileContent: new Uint8Array(), fileName: "", rowCount: 0,
    })
    expect((await reportRoute(get("/5/report"), ctx("5"))).status).toBe(404)
    exportDistributionReport.mockRejectedValueOnce(new Error("boom"))
    expect((await reportRoute(get("/5/report"), ctx("5"))).status).toBe(500)
  })
})
