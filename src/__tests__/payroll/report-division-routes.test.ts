// Payroll report-division BFF routes (T217, D-121 (4)): path/body -> RPC argument, 400 validation without gRPC, gRPC error -> HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const listReportDivisions = vi.fn()
const upsertReportDivision = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({ listReportDivisions, upsertReportDivision }),
  }
})

import { GET as listRoute } from "@/app/api/v1/payroll/companies/[id]/report-divisions/route"
import { PUT as upsertRoute } from "@/app/api/v1/payroll/companies/[id]/report-divisions/[division]/route"

const BASE = "http://localhost:3000/api/v1/payroll/companies"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError
const body = {
  bankBranch: "SOLO",
  escrowAccount: "1380011122233",
  signer1Name: "Budi",
  signer1Title: "Direktur",
  signer2Name: "Sari",
  signer2Title: "Manajer Keuangan",
}
const put = (b: unknown) =>
  new NextRequest(`${BASE}/1/report-divisions/SOLO`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: typeof b === "string" ? b : JSON.stringify(b),
  })
const listCtx = (id: string) => ({ params: Promise.resolve({ id }) })
const putCtx = (id: string, division: string) => ({ params: Promise.resolve({ id, division }) })

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("GET companies/{id}/report-divisions", () => {
  it("maps the path id to ListReportDivisionsRequest and relays the response", async () => {
    listReportDivisions.mockResolvedValue({ base: OK, data: [{ companyId: 1, division: "SOLO", bankBranch: "SOLO" }] })
    const res = await listRoute(new NextRequest(`${BASE}/1/report-divisions`), listCtx("1"))
    expect(res.status).toBe(200)
    expect(listReportDivisions.mock.calls[0][0]).toEqual({ companyId: 1 })
    expect((await res.json()).data[0].division).toBe("SOLO")
  })

  it.each(["0", "abc", "-1", "32768"])("answers 400 without a gRPC call for company id %s", async (id) => {
    const res = await listRoute(new NextRequest(`${BASE}/${id}/report-divisions`), listCtx(id))
    expect(res.status).toBe(400)
    expect(listReportDivisions).not.toHaveBeenCalled()
  })

  it("maps PermissionDenied to 403", async () => {
    listReportDivisions.mockRejectedValue(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    const res = await listRoute(new NextRequest(`${BASE}/1/report-divisions`), listCtx("1"))
    expect(res.status).toBe(403)
  })
})

describe("PUT companies/{id}/report-divisions/{division}", () => {
  it("maps path and body to UpsertReportDivisionRequest (trimmed)", async () => {
    upsertReportDivision.mockResolvedValue({ base: OK, data: { companyId: 1, division: "SOLO", ...body } })
    const res = await upsertRoute(put({ ...body, bankBranch: "  SOLO  " }), putCtx("1", "SOLO"))
    expect(res.status).toBe(200)
    expect(upsertReportDivision.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", ...body })
  })

  it.each([
    ["missing bankBranch", { ...body, bankBranch: undefined }],
    ["blank signer2Title", { ...body, signer2Title: "   " }],
    ["escrow over 40", { ...body, escrowAccount: "9".repeat(41) }],
    ["name over 100", { ...body, signer1Name: "x".repeat(101) }],
    ["non-string title", { ...body, signer1Title: 5 }],
  ])("answers 400 without a gRPC call: %s", async (_n, b) => {
    const res = await upsertRoute(put(b), putCtx("1", "SOLO"))
    expect(res.status).toBe(400)
    expect(upsertReportDivision).not.toHaveBeenCalled()
  })

  it("answers 400 for an invalid body, company id, or division", async () => {
    expect((await upsertRoute(put("not json"), putCtx("1", "SOLO"))).status).toBe(400)
    expect((await upsertRoute(put(body), putCtx("0", "SOLO"))).status).toBe(400)
    expect((await upsertRoute(put(body), putCtx("1", "D".repeat(31)))).status).toBe(400)
    expect(upsertReportDivision).not.toHaveBeenCalled()
  })

  it("maps PermissionDenied to 403 and relays a business error status", async () => {
    upsertReportDivision.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "division out of scope"))
    expect((await upsertRoute(put(body), putCtx("1", "SOLO"))).status).toBe(403)
    upsertReportDivision.mockResolvedValueOnce({ base: { isSuccess: false, statusCode: "422", message: "division not in company", validationErrors: [] } })
    expect((await upsertRoute(put(body), putCtx("1", "SOLO"))).status).toBe(422)
  })
})
