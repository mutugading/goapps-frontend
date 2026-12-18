// T210: BFF /api/v1/payroll/gl/layout (D-116 (5)): GET relay, PUT validation (13 keys, header rules) without gRPC, gRPC errors mapped.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const getGLExportLayout = vi.fn()
const updateGLExportLayout = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ getGLExportLayout, updateGLExportLayout }),
  }
})

import { GET, PUT } from "@/app/api/v1/payroll/gl/layout/route"

const URL_ = "http://localhost:3000/api/v1/payroll/gl/layout"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const KEYS = ["no", "yymm", "dept", "status", "level", "cost", "main", "sub", "drcr", "desc", "fc", "rate", "lc"]
const cols = () => KEYS.map((k) => ({ fieldKey: k, header: `H ${k}` }))
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const put = (body: unknown) =>
  new NextRequest(URL_, { method: "PUT", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET gl/layout", () => {
  it("defaults to GAJI and relays the response", async () => {
    getGLExportLayout.mockResolvedValue({ base: OK, data: [{ position: 1, fieldKey: "no", header: "No." }] })
    const res = await GET(new NextRequest(URL_))
    expect(res.status).toBe(200)
    expect(getGLExportLayout.mock.calls[0][0]).toEqual({ journalType: "GAJI" })
    expect((await res.json()).data[0].header).toBe("No.")
  })

  it("accepts journal_type=GAJI and rejects other journal types without gRPC", async () => {
    getGLExportLayout.mockResolvedValue({ base: OK, data: [] })
    expect((await GET(new NextRequest(`${URL_}?journal_type=GAJI`))).status).toBe(200)
    expect((await GET(new NextRequest(`${URL_}?journalType=THR`))).status).toBe(400)
    expect(getGLExportLayout).toHaveBeenCalledTimes(1)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    getGLExportLayout.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await GET(new NextRequest(URL_))).status).toBe(403)
  })
})

describe("PUT gl/layout", () => {
  it("sends positions 1..13 in array order, trimmed", async () => {
    updateGLExportLayout.mockResolvedValue({ base: OK, data: [] })
    const reordered = [...cols().slice(1), { fieldKey: "no", header: "  First  " }]
    const res = await PUT(put({ columns: reordered }))
    expect(res.status).toBe(200)
    const req = updateGLExportLayout.mock.calls[0][0] as { journalType: string; columns: { position: number; fieldKey: string; header: string }[] }
    expect(req.journalType).toBe("GAJI")
    expect(req.columns).toHaveLength(13)
    expect(req.columns[0]).toEqual({ position: 1, fieldKey: "yymm", header: "H yymm" })
    expect(req.columns[12]).toEqual({ position: 13, fieldKey: "no", header: "First" })
  })

  const bad: [string, () => unknown][] = [
    ["not JSON", () => "{oops"],
    ["columns missing", () => ({})],
    ["columns not an array", () => ({ columns: "x" })],
    ["12 columns", () => ({ columns: cols().slice(1) })],
    ["14 columns", () => ({ columns: [...cols(), { fieldKey: "no", header: "x" }] })],
    ["duplicate key", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "no", header: "x" }] })],
    ["unknown key", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "zzz", header: "x" }] })],
    ["column not an object", () => ({ columns: [...cols().slice(0, 12), "x"] })],
    ["header not a string", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: 5 }] })],
    ["header empty", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "  " }] })],
    ["header 61 chars", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "a".repeat(61) }] })],
    ["header control char", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "a\u0007b" }] })],
    ["header newline", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "a\nb" }] })],
    ["header = prefix", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "=SUM(A1)" }] })],
    ["header + prefix", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "+1" }] })],
    ["header - prefix", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "-x" }] })],
    ["header @ prefix", () => ({ columns: [...cols().slice(0, 12), { fieldKey: "lc", header: "@x" }] })],
    ["journalType THR", () => ({ journalType: "THR", columns: cols() })],
  ]
  it.each(bad)("rejects %s with 400 and no gRPC", async (_n, body) => {
    expect((await PUT(put(body()))).status).toBe(400)
    expect(updateGLExportLayout).not.toHaveBeenCalled()
  })

  it("allows a 60-character multibyte header and a header with a dash inside", async () => {
    updateGLExportLayout.mockResolvedValue({ base: OK, data: [] })
    const c = cols()
    c[2] = { fieldKey: "dept", header: "é".repeat(60) }
    c[3] = { fieldKey: "status", header: "A-B" }
    expect((await PUT(put({ columns: c }))).status).toBe(200)
  })

  it("maps gRPC errors (INVALID_ARGUMENT 400, PERMISSION_DENIED 403) and relays the message", async () => {
    updateGLExportLayout.mockRejectedValueOnce(grpcError(grpc.status.INVALID_ARGUMENT, "header ditolak"))
    const r1 = await PUT(put({ columns: cols() }))
    expect(r1.status).toBe(400)
    expect(JSON.stringify(await r1.json())).toContain("header ditolak")
    updateGLExportLayout.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await PUT(put({ columns: cols() }))).status).toBe(403)
  })
})
