// Payroll GL read BFF routes (T128, D-97): param -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const previewGLJournal = vi.fn()
const listGLSetups = vi.fn()
const listGLGroupMaps = vi.fn()
const listFxRates = vi.fn()
const listGLExports = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ previewGLJournal, listGLSetups, listGLGroupMaps, listFxRates, listGLExports }),
  }
})

import { GET as previewRoute } from "@/app/api/v1/payroll/gl/preview/route"
import { GET as setupsRoute } from "@/app/api/v1/payroll/gl/setups/route"
import { GET as groupMapsRoute } from "@/app/api/v1/payroll/gl/group-maps/route"
import { GET as fxRatesRoute } from "@/app/api/v1/payroll/gl/fx-rates/route"
import { GET as exportsRoute } from "@/app/api/v1/payroll/gl/exports/route"

const BASE = "http://localhost:3000/api/v1/payroll/gl"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const req = (path: string) => new NextRequest(`${BASE}${path}`)

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET gl/preview", () => {
  it("forwards company, yymm and division (camelCase and snake_case)", async () => {
    previewGLJournal.mockResolvedValue({ base: OK, rows: [], problems: [{ code: "X", nik: "T0001", detail: "d" }] })
    const res = await previewRoute(req("/preview?companyId=1&yymm=202611&division=%20SOLO%20"))
    expect(res.status).toBe(200)
    expect(previewGLJournal.mock.calls[0][0]).toEqual({ companyId: 1, yymm: 202611, division: "SOLO" })
    expect((await res.json()).problems[0].nik).toBe("T0001")
    await previewRoute(req("/preview?company_id=2&yymm=202612&division=JKT"))
    expect(previewGLJournal.mock.calls[1][0]).toEqual({ companyId: 2, yymm: 202612, division: "JKT" })
  })

  it.each([
    "yymm=202611&division=SOLO",
    "companyId=0&yymm=202611&division=SOLO",
    "companyId=32768&yymm=202611&division=SOLO",
    "companyId=1&division=SOLO",
    "companyId=1&yymm=190000&division=SOLO",
    "companyId=1&yymm=1000000&division=SOLO",
    "companyId=1&yymm=202611",
    "companyId=1&yymm=202611&division=",
    `companyId=1&yymm=202611&division=${"A".repeat(31)}`,
    "companyId=1.5&yymm=202611&division=SOLO",
  ])("rejects %s with 400 and no gRPC", async (qs) => {
    const res = await previewRoute(req(`/preview?${qs}`))
    expect(res.status).toBe(400)
    expect(previewGLJournal).not.toHaveBeenCalled()
  })

  it("maps gRPC errors and does not log the response body", async () => {
    previewGLJournal.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await previewRoute(req("/preview?companyId=1&yymm=202611&division=SOLO"))).status).toBe(403)
    previewGLJournal.mockResolvedValueOnce({ base: OK, problems: [{ nik: "T0001" }] })
    await previewRoute(req("/preview?companyId=1&yymm=202611&division=SOLO"))
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("T0001")
  })

  it("relays a business error carried in base as its HTTP status", async () => {
    previewGLJournal.mockResolvedValue({ base: { isSuccess: false, statusCode: "422", message: "no BOOK rate", validationErrors: [] } })
    expect((await previewRoute(req("/preview?companyId=1&yymm=202611&division=SOLO"))).status).toBe(422)
  })
})

describe("GET gl/setups", () => {
  it("forwards all filters", async () => {
    listGLSetups.mockResolvedValue({ base: OK, data: [{ id: 1 }], nextCursor: "9" })
    const res = await setupsRoute(
      req("/setups?companyId=1&division=SOLO&journalType=GAJI&glGroup=G1&lineKind=COMPONENT&yymm=202611&limit=50&cursor=5")
    )
    expect(res.status).toBe(200)
    expect(listGLSetups.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", journalType: "GAJI", glGroup: "G1", lineKind: "COMPONENT", yymm: 202611, limit: 50, cursor: "5",
    })
    expect((await res.json()).nextCursor).toBe("9")
    await setupsRoute(req("/setups?company_id=2&journal_type=THR&gl_group=G2&line_kind=PAYABLE"))
    expect(listGLSetups.mock.calls[1][0]).toEqual({
      companyId: 2, division: "", journalType: "THR", glGroup: "G2", lineKind: "PAYABLE", yymm: 0, limit: 0, cursor: "",
    })
  })

  it.each([
    "",
    "companyId=0",
    "companyId=1&journalType=XYZ",
    "companyId=1&lineKind=OTHER",
    "companyId=1&yymm=-1",
    "companyId=1&yymm=1000000",
    "companyId=1&limit=201",
    "companyId=1&limit=-1",
    `companyId=1&glGroup=${"G".repeat(51)}`,
    `companyId=1&cursor=${"c".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await setupsRoute(req(`/setups?${qs}`))).status).toBe(400)
    expect(listGLSetups).not.toHaveBeenCalled()
  })

  it("accepts limit 200 and yymm 0", async () => {
    listGLSetups.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await setupsRoute(req("/setups?companyId=1&limit=200&yymm=0"))).status).toBe(200)
  })

  it("maps DIVISION_FORBIDDEN-style PERMISSION_DENIED to 403", async () => {
    listGLSetups.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "out of scope"))
    expect((await setupsRoute(req("/setups?companyId=9"))).status).toBe(403)
  })
})

describe("GET gl/group-maps", () => {
  it("forwards filters and paging", async () => {
    listGLGroupMaps.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await groupMapsRoute(req("/group-maps?companyId=1&division=SOLO&limit=20&cursor=a|b|c"))).status).toBe(200)
    expect(listGLGroupMaps.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", limit: 20, cursor: "a|b|c" })
  })

  it.each(["", "companyId=0", "companyId=1&limit=201", `companyId=1&division=${"D".repeat(31)}`])(
    "rejects '%s' with 400",
    async (qs) => {
      expect((await groupMapsRoute(req(`/group-maps?${qs}`))).status).toBe(400)
      expect(listGLGroupMaps).not.toHaveBeenCalled()
    }
  )
})

describe("GET gl/fx-rates", () => {
  it("forwards filters, rate stays a string", async () => {
    listFxRates.mockResolvedValue({ base: OK, data: [{ rate: "16123.123456789012" }], nextCursor: "" })
    const res = await fxRatesRoute(req("/fx-rates?fromCcy=USD&toCcy=IDR&rateType=BOOK&dateFrom=2026-01-01&dateTo=2026-12-31&limit=10"))
    expect(res.status).toBe(200)
    expect(listFxRates.mock.calls[0][0]).toEqual({
      fromCcy: "USD", toCcy: "IDR", rateType: "BOOK", dateFrom: "2026-01-01", dateTo: "2026-12-31", limit: 10, cursor: "",
    })
    expect((await res.json()).data[0].rate).toBe("16123.123456789012")
  })

  it("allows an empty query (global list)", async () => {
    listFxRates.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await fxRatesRoute(req("/fx-rates"))).status).toBe(200)
    expect(listFxRates.mock.calls[0][0]).toEqual({
      fromCcy: "", toCcy: "", rateType: "", dateFrom: "", dateTo: "", limit: 0, cursor: "",
    })
  })

  it.each(["fromCcy=usd", "toCcy=IDRR", "rateType=SPOT", "dateFrom=2026-1-1", "dateTo=31-12-2026", "limit=201"])(
    "rejects %s with 400",
    async (qs) => {
      expect((await fxRatesRoute(req(`/fx-rates?${qs}`))).status).toBe(400)
      expect(listFxRates).not.toHaveBeenCalled()
    }
  )
})

describe("GET gl/exports", () => {
  it("forwards filters; companyId 0 = all companies", async () => {
    listGLExports.mockResolvedValue({ base: OK, data: [{ id: 1 }], nextCursor: "t|1" })
    const res = await exportsRoute(req("/exports?companyId=1&division=SOLO&yymm=202611&status=FINAL&limit=25&cursor=x"))
    expect(res.status).toBe(200)
    expect(listGLExports.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", yymm: 202611, status: "FINAL", limit: 25, cursor: "x" })
    await exportsRoute(req("/exports"))
    expect(listGLExports.mock.calls[1][0]).toEqual({ companyId: 0, division: "", yymm: 0, status: "", limit: 0, cursor: "" })
  })

  it.each(["companyId=-1", "companyId=32768", "yymm=1000000", "status=DONE", "limit=201", "limit=abc"])(
    "rejects %s with 400",
    async (qs) => {
      expect((await exportsRoute(req(`/exports?${qs}`))).status).toBe(400)
      expect(listGLExports).not.toHaveBeenCalled()
    }
  )

  it("maps gRPC errors to HTTP status", async () => {
    listGLExports.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no amount.view"))
    expect((await exportsRoute(req("/exports"))).status).toBe(403)
    listGLExports.mockRejectedValueOnce(grpcError(grpc.status.UNAVAILABLE, "down"))
    expect((await exportsRoute(req("/exports"))).status).toBeGreaterThanOrEqual(500)
  })
})
