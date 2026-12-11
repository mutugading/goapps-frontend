// Payroll master read BFF routes (T113, D-94): param -> RPC argument, 400 validation, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listEmployees = vi.fn()
const getEmployeeComponents = vi.fn()
const listComponents = vi.fn()
const getComponent = vi.fn()
const getComponentTemplate = vi.fn()
const listCompanies = vi.fn()
const listDivisions = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({
      listEmployees, getEmployeeComponents, listComponents, getComponent, getComponentTemplate, listCompanies, listDivisions,
    }),
  }
})

import { GET as employeesRoute } from "@/app/api/v1/payroll/employees/route"
import { GET as employeeComponentsRoute } from "@/app/api/v1/payroll/employees/[nik]/components/route"
import { GET as componentsRoute } from "@/app/api/v1/payroll/components/route"
import { GET as componentRoute } from "@/app/api/v1/payroll/components/[sysid]/route"
import { GET as templateRoute } from "@/app/api/v1/payroll/component-templates/[level]/route"
import { GET as companiesRoute } from "@/app/api/v1/payroll/companies/route"
import { GET as divisionsRoute } from "@/app/api/v1/payroll/companies/[id]/divisions/route"

const BASE = "http://localhost:3000/api/v1/payroll"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const ctx = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) })
const req = (path: string) => new NextRequest(`${BASE}${path}`)

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET employees", () => {
  it("forwards filters (camelCase and snake_case) to ListEmployees", async () => {
    listEmployees.mockResolvedValue({ base: OK, data: [{ nik: "T0001" }], nextCursor: "c2" })
    const res = await employeesRoute(req("/employees?companyId=1&division=SOLO&stsPayroll=2&q=%20T00%20&limit=50&cursor=c1"))
    expect(res.status).toBe(200)
    expect(listEmployees.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", stsPayroll: 2, q: "T00", limit: 50, cursor: "c1",
    })
    expect((await res.json()).nextCursor).toBe("c2")
    await employeesRoute(req("/employees?company_id=3&sts_payroll=1"))
    expect(listEmployees.mock.calls[1][0]).toMatchObject({ companyId: 3, stsPayroll: 1, limit: 0, division: "", q: "", cursor: "" })
  })

  it.each(["limit=201", "limit=-1", "limit=1.5", "companyId=-1", "stsPayroll=-2"])("rejects %s with 400", async (qs) => {
    const res = await employeesRoute(req(`/employees?${qs}`))
    expect(res.status).toBe(400)
    expect(listEmployees).not.toHaveBeenCalled()
  })

  it("accepts the maximum limit 200", async () => {
    listEmployees.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    expect((await employeesRoute(req("/employees?limit=200"))).status).toBe(200)
  })

  it("maps gRPC errors to HTTP status", async () => {
    listEmployees.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await employeesRoute(req("/employees"))).status).toBe(403)
    listEmployees.mockRejectedValueOnce(grpcError(grpc.status.UNAUTHENTICATED, "expired"))
    expect((await employeesRoute(req("/employees"))).status).toBe(401)
    listEmployees.mockRejectedValueOnce(new Error("boom"))
    expect((await employeesRoute(req("/employees"))).status).toBe(500)
  })
})

describe("GET employees/{nik}/components", () => {
  it("passes nik (decoded), companyId and division", async () => {
    getEmployeeComponents.mockResolvedValue({ base: OK, employeeId: 9, items: [] })
    const res = await employeeComponentsRoute(req("/employees/T0001/components?companyId=1&division=SOLO"), ctx({ nik: "T%2F0001" }))
    expect(res.status).toBe(200)
    expect(getEmployeeComponents.mock.calls[0][0]).toEqual({ nik: "T/0001", companyId: 1, division: "SOLO" })
  })

  it("rejects an empty nik and a bad companyId", async () => {
    expect((await employeeComponentsRoute(req("/employees/%20/components"), ctx({ nik: "%20" }))).status).toBe(400)
    expect((await employeeComponentsRoute(req("/employees/T0001/components?companyId=-3"), ctx({ nik: "T0001" }))).status).toBe(400)
    expect(getEmployeeComponents).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    getEmployeeComponents.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "employee not found"))
    expect((await employeeComponentsRoute(req("/employees/T9999/components"), ctx({ nik: "T9999" }))).status).toBe(404)
  })
})

describe("GET components", () => {
  it("forwards filters to ListComponents", async () => {
    listComponents.mockResolvedValue({ base: OK, data: [], nextCursor: "" })
    const res = await componentsRoute(req("/components?companyId=1&type=T&status=ACTIVE&q=gaji&limit=20&cursor=x"))
    expect(res.status).toBe(200)
    expect(listComponents.mock.calls[0][0]).toEqual({
      companyId: 1, type: "T", status: "ACTIVE", q: "gaji", limit: 20, cursor: "x",
    })
  })

  it("rejects limit > 200 and a negative companyId", async () => {
    expect((await componentsRoute(req("/components?limit=500"))).status).toBe(400)
    expect((await componentsRoute(req("/components?companyId=-1"))).status).toBe(400)
    expect(listComponents).not.toHaveBeenCalled()
  })

  it("maps a gRPC error", async () => {
    listComponents.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no"))
    expect((await componentsRoute(req("/components"))).status).toBe(403)
  })
})

describe("GET components/{sysid}", () => {
  it("passes sysid as number", async () => {
    getComponent.mockResolvedValue({ base: OK, data: { sysid: 12 } })
    const res = await componentRoute(req("/components/12"), ctx({ sysid: "12" }))
    expect(res.status).toBe(200)
    expect(getComponent.mock.calls[0][0]).toEqual({ sysid: 12 })
  })

  it.each(["0", "-1", "abc", "1.5"])("rejects sysid %s", async (v) => {
    expect((await componentRoute(req(`/components/${v}`), ctx({ sysid: v }))).status).toBe(400)
    expect(getComponent).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    getComponent.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "missing"))
    expect((await componentRoute(req("/components/5"), ctx({ sysid: "5" }))).status).toBe(404)
  })
})

describe("GET component-templates/{level}", () => {
  it("passes the decoded level", async () => {
    getComponentTemplate.mockResolvedValue({ base: OK, level: "A 1", items: [] })
    const res = await templateRoute(req("/component-templates/A%201"), ctx({ level: "A%201" }))
    expect(res.status).toBe(200)
    expect(getComponentTemplate.mock.calls[0][0]).toEqual({ level: "A 1" })
  })

  it("rejects an empty level", async () => {
    expect((await templateRoute(req("/component-templates/%20"), ctx({ level: "%20" }))).status).toBe(400)
    expect(getComponentTemplate).not.toHaveBeenCalled()
  })
})

describe("GET companies and divisions", () => {
  it("lists companies with an empty request", async () => {
    listCompanies.mockResolvedValue({ base: OK, data: [{ companyId: 1 }] })
    const res = await companiesRoute(req("/companies"))
    expect(res.status).toBe(200)
    expect(listCompanies.mock.calls[0][0]).toEqual({})
  })

  it("lists divisions of a company and validates the id", async () => {
    listDivisions.mockResolvedValue({ base: OK, data: [] })
    expect((await divisionsRoute(req("/companies/2/divisions"), ctx({ id: "2" }))).status).toBe(200)
    expect(listDivisions.mock.calls[0][0]).toEqual({ companyId: 2 })
    for (const id of ["0", "-1", "x"]) {
      expect((await divisionsRoute(req(`/companies/${id}/divisions`), ctx({ id }))).status).toBe(400)
    }
    expect(listDivisions).toHaveBeenCalledTimes(1)
  })

  it("maps a gRPC error", async () => {
    listCompanies.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no"))
    expect((await companiesRoute(req("/companies"))).status).toBe(403)
  })
})
