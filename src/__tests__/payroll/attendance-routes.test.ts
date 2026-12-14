// Attendance snapshot/compare read BFF routes (T151, D-103): param -> RPC argument, 400 validation without gRPC,
// gRPC error -> HTTP status, no NIK in logs.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listAttSnapshots = vi.fn()
const getAttSnapshot = vi.fn()
const listAttSnapshotRows = vi.fn()
const compareAttendance = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ listAttSnapshots, getAttSnapshot, listAttSnapshotRows, compareAttendance }),
  }
})

import { GET as listRoute } from "@/app/api/v1/payroll/attendance/snapshots/route"
import { GET as detailRoute } from "@/app/api/v1/payroll/attendance/snapshots/[id]/route"
import { GET as rowsRoute } from "@/app/api/v1/payroll/attendance/snapshots/[id]/rows/route"
import { GET as compareRoute } from "@/app/api/v1/payroll/attendance/compare/route"

const BASE = "http://localhost:3000/api/v1/payroll/attendance"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const get = (path: string) => new NextRequest(`${BASE}${path}`)
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET attendance/snapshots", () => {
  it("forwards all filters (camelCase and snake_case)", async () => {
    listAttSnapshots.mockResolvedValue({ base: OK, data: [{ id: 3 }], nextCursor: "3" })
    const res = await listRoute(get("/snapshots?companyId=1&division=%20SOLO%20&yymm=202611&limit=50&cursor=9"))
    expect(res.status).toBe(200)
    expect(listAttSnapshots.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", yymm: 202611, limit: 50, cursor: "9" })
    expect((await res.json()).nextCursor).toBe("3")
    await listRoute(get("/snapshots?company_id=2"))
    expect(listAttSnapshots.mock.calls[1][0]).toEqual({ companyId: 2, division: "", yymm: 0, limit: 0, cursor: "" })
  })

  it.each([
    "",
    "companyId=0",
    "companyId=32768",
    "companyId=1.5",
    "companyId=1&yymm=-1",
    "companyId=1&yymm=1000000",
    "companyId=1&yymm=abc",
    "companyId=1&limit=201",
    "companyId=1&limit=-1",
    `companyId=1&division=${"D".repeat(31)}`,
    `companyId=1&cursor=${"c".repeat(101)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await listRoute(get(`/snapshots?${qs}`))).status).toBe(400)
    expect(listAttSnapshots).not.toHaveBeenCalled()
  })

  it("accepts limit 200 and yymm 0", async () => {
    listAttSnapshots.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await listRoute(get("/snapshots?companyId=1&limit=200&yymm=0"))).status).toBe(200)
  })

  it("maps PERMISSION_DENIED to 403", async () => {
    listAttSnapshots.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await listRoute(get("/snapshots?companyId=9"))).status).toBe(403)
  })
})

describe("GET attendance/snapshots/{id}", () => {
  it("forwards the id", async () => {
    getAttSnapshot.mockResolvedValue({ base: OK, data: { id: 5, source: "SYNC", rowCounts: { REKAP: 10 } } })
    const res = await detailRoute(get("/snapshots/5"), ctx("5"))
    expect(res.status).toBe(200)
    expect(getAttSnapshot.mock.calls[0][0]).toEqual({ id: 5 })
    expect((await res.json()).data.rowCounts.REKAP).toBe(10)
  })

  it.each(["0", "-1", "abc", "1.5"])("rejects id '%s' with 400 and no gRPC", async (id) => {
    expect((await detailRoute(get(`/snapshots/${id}`), ctx(id))).status).toBe(400)
    expect(getAttSnapshot).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    getAttSnapshot.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "not found"))
    expect((await detailRoute(get("/snapshots/5"), ctx("5"))).status).toBe(404)
  })
})

describe("GET attendance/snapshots/{id}/rows", () => {
  it("forwards id, kind, trimmed nik and paging", async () => {
    listAttSnapshotRows.mockResolvedValue({ base: OK, data: [{ kind: "REKAP", nik: "T0001" }], nextCursor: "x" })
    const res = await rowsRoute(get("/snapshots/5/rows?kind=REKAP&nik=%20T0001%20&limit=20&cursor=7"), ctx("5"))
    expect(res.status).toBe(200)
    expect(listAttSnapshotRows.mock.calls[0][0]).toEqual({ id: 5, kind: "REKAP", nik: "T0001", limit: 20, cursor: "7" })
    await rowsRoute(get("/snapshots/5/rows"), ctx("5"))
    expect(listAttSnapshotRows.mock.calls[1][0]).toEqual({ id: 5, kind: "", nik: "", limit: 0, cursor: "" })
  })

  it.each(["kind=NOPE", "kind=rekap", `nik=${"1".repeat(16)}`, "limit=201", "limit=-1", `cursor=${"c".repeat(101)}`])(
    "rejects '%s' with 400 and no gRPC",
    async (qs) => {
      expect((await rowsRoute(get(`/snapshots/5/rows?${qs}`), ctx("5"))).status).toBe(400)
      expect(listAttSnapshotRows).not.toHaveBeenCalled()
    }
  )

  it("rejects a bad snapshot id with 400", async () => {
    expect((await rowsRoute(get("/snapshots/x/rows"), ctx("x"))).status).toBe(400)
    expect(listAttSnapshotRows).not.toHaveBeenCalled()
  })

  it("does not log the response body", async () => {
    listAttSnapshotRows.mockResolvedValueOnce({ base: OK, data: [{ nik: "T0001", nama: "Budi" }] })
    await rowsRoute(get("/snapshots/5/rows"), ctx("5"))
    listAttSnapshotRows.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await rowsRoute(get("/snapshots/5/rows"), ctx("5"))).status).toBe(403)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("T0001")
  })
})

describe("GET attendance/compare", () => {
  it("forwards company, period and trimmed division and relays the groups", async () => {
    compareAttendance.mockResolvedValue({
      base: OK,
      groups: [{ category: "ATT_COMPARE_CATEGORY_CHANGED", count: 2, truncated: false, items: [{ nik: "T0001", nama: "Budi" }] }],
      snapshotId: 12,
    })
    const res = await compareRoute(get("/compare?companyId=1&yymm=202611&division=%20SOLO%20"))
    expect(res.status).toBe(200)
    expect(compareAttendance.mock.calls[0][0]).toEqual({ companyId: 1, yymm: 202611, division: "SOLO" })
    const body = await res.json()
    expect(body.snapshotId).toBe(12)
    expect(body.groups[0].count).toBe(2)
    await compareRoute(get("/compare?company_id=2&yymm=202612&division=SMG"))
    expect(compareAttendance.mock.calls[1][0]).toEqual({ companyId: 2, yymm: 202612, division: "SMG" })
  })

  it.each([
    "",
    "companyId=1&yymm=202611",
    "companyId=1&yymm=202611&division=",
    "companyId=1&yymm=202611&division=%20%20",
    "yymm=202611&division=SOLO",
    "companyId=0&yymm=202611&division=SOLO",
    "companyId=32768&yymm=202611&division=SOLO",
    "companyId=1&division=SOLO",
    "companyId=1&yymm=0&division=SOLO",
    "companyId=1&yymm=190000&division=SOLO",
    "companyId=1&yymm=1000000&division=SOLO",
    "companyId=1&yymm=2026.5&division=SOLO",
    `companyId=1&yymm=202611&division=${"D".repeat(31)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await compareRoute(get(`/compare?${qs}`))).status).toBe(400)
    expect(compareAttendance).not.toHaveBeenCalled()
  })

  it("accepts the period bounds 190001 and 999912", async () => {
    compareAttendance.mockResolvedValue({ base: OK, groups: [], snapshotId: 0 })
    expect((await compareRoute(get("/compare?companyId=1&yymm=190001&division=A"))).status).toBe(200)
    expect((await compareRoute(get("/compare?companyId=1&yymm=999912&division=A"))).status).toBe(200)
  })

  it("relays a business error (isSuccess=false) with its status", async () => {
    compareAttendance.mockResolvedValueOnce({ base: { isSuccess: false, statusCode: "422", message: "no SYNC snapshot", validationErrors: [] } })
    expect((await compareRoute(get("/compare?companyId=1&yymm=202611&division=SOLO"))).status).toBe(422)
  })

  it("maps PERMISSION_DENIED to 403 and does not log NIK", async () => {
    compareAttendance.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await compareRoute(get("/compare?companyId=1&yymm=202611&division=SOLO"))).status).toBe(403)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("T0001")
  })
})
