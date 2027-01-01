// Payroll calendar BFF routes (T208, D-116 (1)(2)): query/body -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listHolidays = vi.fn()
const createHoliday = vi.fn()
const updateHoliday = vi.fn()
const deleteHoliday = vi.fn()
const getWorkdays = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ listHolidays, createHoliday, updateHoliday, deleteHoliday, getWorkdays }),
  }
})

import { GET as listRoute, POST as createRoute } from "@/app/api/v1/payroll/calendar/holidays/route"
import { PUT as updateRoute, DELETE as deleteRoute } from "@/app/api/v1/payroll/calendar/holidays/[id]/route"
import { GET as workdaysRoute } from "@/app/api/v1/payroll/calendar/workdays/route"

const BASE = "http://localhost:3000/api/v1/payroll/calendar"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const send = (method: string, path: string, body?: unknown) =>
  new NextRequest(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET calendar/holidays", () => {
  it("maps companyId and year to ListHolidaysRequest and relays the response", async () => {
    listHolidays.mockResolvedValue({ base: OK, data: [{ id: 1, companyId: 2, date: "2027-01-01", descr: "Tahun Baru", status: "HOLIDAY", year: 2027 }] })
    const res = await listRoute(send("GET", "/holidays?companyId=2&year=2027"))
    expect(res.status).toBe(200)
    expect(listHolidays.mock.calls[0][0]).toEqual({ companyId: 2, year: 2027 })
    expect((await res.json()).data[0].descr).toBe("Tahun Baru")
  })

  it("accepts snake_case company_id", async () => {
    listHolidays.mockResolvedValue({ base: OK, data: [] })
    await listRoute(send("GET", "/holidays?company_id=3&year=2027"))
    expect(listHolidays.mock.calls[0][0]).toEqual({ companyId: 3, year: 2027 })
  })

  it.each([
    ["no company", "/holidays?year=2027"],
    ["company 0", "/holidays?companyId=0&year=2027"],
    ["company too large", "/holidays?companyId=32768&year=2027"],
    ["no year", "/holidays?companyId=1"],
    ["year too small", "/holidays?companyId=1&year=1899"],
    ["year not a number", "/holidays?companyId=1&year=abc"],
  ])("rejects %s with 400 and no gRPC call", async (_n, path) => {
    const res = await listRoute(send("GET", path))
    expect(res.status).toBe(400)
    expect(listHolidays).not.toHaveBeenCalled()
  })

  it("maps PermissionDenied to 403", async () => {
    listHolidays.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    const res = await listRoute(send("GET", "/holidays?companyId=1&year=2027"))
    expect(res.status).toBe(403)
  })
})

describe("POST calendar/holidays", () => {
  it("forwards the body as CreateHolidayRequest and trims strings", async () => {
    createHoliday.mockResolvedValue({ base: OK, data: { id: 9 } })
    const res = await createRoute(send("POST", "/holidays", { companyId: 1, date: " 2027-03-11 ", descr: " Nyepi " }))
    expect(res.status).toBe(200)
    expect(createHoliday.mock.calls[0][0]).toEqual({ companyId: 1, date: "2027-03-11", descr: "Nyepi", status: "" })
    expect((await res.json()).data.id).toBe(9)
  })

  it("accepts status HOLIDAY", async () => {
    createHoliday.mockResolvedValue({ base: OK })
    await createRoute(send("POST", "/holidays", { companyId: 1, date: "2027-03-11", status: "HOLIDAY" }))
    expect(createHoliday.mock.calls[0][0]).toEqual({ companyId: 1, date: "2027-03-11", descr: "", status: "HOLIDAY" })
  })

  it.each([
    ["missing company", { date: "2027-03-11" }],
    ["company as string", { companyId: "1", date: "2027-03-11" }],
    ["bad date", { companyId: 1, date: "11-03-2027" }],
    ["date missing", { companyId: 1 }],
    ["descr too long", { companyId: 1, date: "2027-03-11", descr: "x".repeat(101) }],
    ["status not allowed", { companyId: 1, date: "2027-03-11", status: "WORK" }],
    ["descr not a string", { companyId: 1, date: "2027-03-11", descr: 5 }],
  ])("rejects %s with 400 and no gRPC call", async (_n, body) => {
    const res = await createRoute(send("POST", "/holidays", body))
    expect(res.status).toBe(400)
    expect(createHoliday).not.toHaveBeenCalled()
  })

  it("rejects a non-JSON body", async () => {
    const res = await createRoute(send("POST", "/holidays", "not json"))
    expect(res.status).toBe(400)
    expect(createHoliday).not.toHaveBeenCalled()
  })

  it("relays the backend CONFLICT and PERIOD_CLOSED messages (AlreadyExists = 409) as sent", async () => {
    createHoliday.mockRejectedValue(grpcError(grpc.status.ALREADY_EXISTS, "holiday 2027-03-11 already exists"))
    const res = await createRoute(send("POST", "/holidays", { companyId: 1, date: "2027-03-11" }))
    expect(res.status).toBe(409)
    expect(JSON.stringify(await res.json())).toContain("already exists")
  })
})

describe("PUT/DELETE calendar/holidays/[id]", () => {
  it("PUT forwards id and the editable fields", async () => {
    updateHoliday.mockResolvedValue({ base: OK, data: { id: 4 } })
    const res = await updateRoute(send("PUT", "/holidays/4", { date: "2027-03-12", descr: "Geser", status: "HOLIDAY" }), ctx("4"))
    expect(res.status).toBe(200)
    expect(updateHoliday.mock.calls[0][0]).toEqual({ id: 4, date: "2027-03-12", descr: "Geser", status: "HOLIDAY" })
  })

  it.each([
    ["bad id", "abc", { date: "2027-03-12" }],
    ["id 0", "0", { date: "2027-03-12" }],
    ["bad date", "4", { date: "2027/03/12" }],
    ["bad status", "4", { date: "2027-03-12", status: "x" }],
  ])("PUT rejects %s with 400", async (_n, id, body) => {
    const res = await updateRoute(send("PUT", `/holidays/${id}`, body), ctx(id))
    expect(res.status).toBe(400)
    expect(updateHoliday).not.toHaveBeenCalled()
  })

  it("DELETE forwards the id", async () => {
    deleteHoliday.mockResolvedValue({ base: OK, data: { id: 4 } })
    const res = await deleteRoute(send("DELETE", "/holidays/4"), ctx("4"))
    expect(res.status).toBe(200)
    expect(deleteHoliday.mock.calls[0][0]).toEqual({ id: 4 })
  })

  it("DELETE rejects a bad id with 400", async () => {
    const res = await deleteRoute(send("DELETE", "/holidays/x"), ctx("x"))
    expect(res.status).toBe(400)
    expect(deleteHoliday).not.toHaveBeenCalled()
  })

  it("DELETE relays a base failure status (PERIOD_CLOSED answered as OK + isSuccess=false)", async () => {
    deleteHoliday.mockResolvedValue({ base: { isSuccess: false, statusCode: "409", message: "PERIOD_CLOSED", validationErrors: [] } })
    const res = await deleteRoute(send("DELETE", "/holidays/4"), ctx("4"))
    expect(res.status).toBe(409)
  })
})

describe("GET calendar/workdays", () => {
  it("maps the query to GetWorkdaysRequest", async () => {
    getWorkdays.mockResolvedValue({ base: OK, data: { source: "CALENDAR", workdays: 24 } })
    const res = await workdaysRoute(send("GET", "/workdays?companyId=1&yymm=202701&division=SOLO"))
    expect(res.status).toBe(200)
    expect(getWorkdays.mock.calls[0][0]).toEqual({ companyId: 1, yymm: 202701, division: "SOLO" })
    expect((await res.json()).data.workdays).toBe(24)
  })

  it.each([
    ["no division", "/workdays?companyId=1&yymm=202701"],
    ["blank division", "/workdays?companyId=1&yymm=202701&division=%20"],
    ["division too long", `/workdays?companyId=1&yymm=202701&division=${"X".repeat(31)}`],
    ["yymm too small", "/workdays?companyId=1&yymm=189912&division=SOLO"],
    ["no yymm", "/workdays?companyId=1&division=SOLO"],
    ["no company", "/workdays?yymm=202701&division=SOLO"],
  ])("rejects %s with 400 and no gRPC call", async (_n, path) => {
    const res = await workdaysRoute(send("GET", path))
    expect(res.status).toBe(400)
    expect(getWorkdays).not.toHaveBeenCalled()
  })

  it("maps PermissionDenied (division outside scope) to 403", async () => {
    getWorkdays.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "no scope"))
    const res = await workdaysRoute(send("GET", "/workdays?companyId=1&yymm=202701&division=SOLO"))
    expect(res.status).toBe(403)
  })
})
