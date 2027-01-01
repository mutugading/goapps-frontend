// Payroll GL write BFF routes (T135, D-98, D-100): body/query -> RPC argument, 400 validation without gRPC,
// gRPC error -> HTTP status, rate stays a decimal string, nothing logged.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

const createGLSetup = vi.fn()
const updateGLSetup = vi.fn()
const closeGLSetup = vi.fn()
const putGLGroupMap = vi.fn()
const deleteGLGroupMap = vi.fn()
const upsertFxRate = vi.fn()
const listGLSetupChanges = vi.fn()
const approveGLSetupChange = vi.fn()
const rejectGLSetupChange = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getPayrollClient: () => ({
      createGLSetup, updateGLSetup, closeGLSetup, putGLGroupMap, deleteGLGroupMap, upsertFxRate,
      listGLSetupChanges, approveGLSetupChange, rejectGLSetupChange,
    }),
  }
})

import { POST as createRoute } from "@/app/api/v1/payroll/gl/setups/route"
import { PUT as updateRoute } from "@/app/api/v1/payroll/gl/setups/[id]/route"
import { POST as closeRoute } from "@/app/api/v1/payroll/gl/setups/[id]/close/route"
import { PUT as putMapRoute, DELETE as deleteMapRoute } from "@/app/api/v1/payroll/gl/group-maps/route"
import { PUT as fxRoute } from "@/app/api/v1/payroll/gl/fx-rates/route"
import { GET as listChangesRoute } from "@/app/api/v1/payroll/gl/setup-changes/route"
import { POST as approveRoute } from "@/app/api/v1/payroll/gl/setup-changes/[id]/approve/route"
import { POST as rejectRoute } from "@/app/api/v1/payroll/gl/setup-changes/[id]/reject/route"

const BASE = "http://localhost:3000/api/v1/payroll/gl"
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

const setup = {
  companyId: 1,
  division: "SOLO",
  journalType: "GAJI",
  glGroup: "G1",
  costGroup: "",
  componentSysid: 0,
  lineKind: "PAYABLE",
  accountMain: "2110",
  accountSub: "",
  subFromEmployee: false,
  drcr: "C",
  description: "Hutang gaji",
  validFrom: 202601,
  validTo: 0,
  reason: "akun baru",
}

describe("POST gl/setups", () => {
  it("forwards the body as CreateGLSetupRequest and trims strings", async () => {
    createGLSetup.mockResolvedValue({ base: OK, data: { id: 7 } })
    const res = await createRoute(send("POST", "/setups", { ...setup, division: " SOLO ", accountMain: " 2110 " }))
    expect(res.status).toBe(200)
    expect(createGLSetup.mock.calls[0][0]).toEqual(setup)
    expect((await res.json()).data.id).toBe(7)
  })

  it("defaults optional fields", async () => {
    createGLSetup.mockResolvedValue({ base: OK })
    await createRoute(
      send("POST", "/setups", {
        companyId: 1, division: "SOLO", journalType: "THR", glGroup: "G", lineKind: "COMPONENT", accountMain: "5000", drcr: "D", validFrom: 202601,
        reason: " r ",
      })
    )
    expect(createGLSetup.mock.calls[0][0]).toEqual({
      companyId: 1, division: "SOLO", journalType: "THR", glGroup: "G", costGroup: "", componentSysid: 0, lineKind: "COMPONENT",
      accountMain: "5000", accountSub: "", subFromEmployee: false, drcr: "D", description: "", validFrom: 202601, validTo: 0, reason: "r",
    })
  })

  it.each<[string, Record<string, unknown>]>([
    ["companyId 0", { companyId: 0 }],
    ["companyId 32768", { companyId: 32768 }],
    ["companyId string", { companyId: "1" }],
    ["division empty", { division: " " }],
    ["division too long", { division: "A".repeat(31) }],
    ["journalType", { journalType: "XYZ" }],
    ["glGroup missing", { glGroup: "" }],
    ["costGroup too long", { costGroup: "C".repeat(16) }],
    ["componentSysid negative", { componentSysid: -1 }],
    ["componentSysid fraction", { componentSysid: 1.5 }],
    ["lineKind", { lineKind: "OTHER" }],
    ["lineKind not in a change", { lineKind: "LOAN_PRINCIPAL" }],
    ["reason missing", { reason: " " }],
    ["reason too long", { reason: "r".repeat(501) }],
    ["accountMain empty", { accountMain: "" }],
    ["accountMain too long", { accountMain: "9".repeat(21) }],
    ["accountSub too long", { accountSub: "9".repeat(21) }],
    ["subFromEmployee not bool", { subFromEmployee: "yes" }],
    ["drcr", { drcr: "X" }],
    ["description too long", { description: "d".repeat(201) }],
    ["validFrom too small", { validFrom: 199912 }],
    ["validFrom too big", { validFrom: 210001 }],
    ["validTo set (close after approval)", { validTo: 202612 }],
    ["validTo too big", { validTo: 210001 }],
  ])("rejects %s with 400 and no gRPC", async (_n, patch) => {
    expect((await createRoute(send("POST", "/setups", { ...setup, ...patch }))).status).toBe(400)
    expect(createGLSetup).not.toHaveBeenCalled()
  })

  it("rejects invalid JSON and non-object bodies", async () => {
    expect((await createRoute(send("POST", "/setups", "{oops"))).status).toBe(400)
    expect((await createRoute(send("POST", "/setups", "[1]"))).status).toBe(400)
    expect(createGLSetup).not.toHaveBeenCalled()
  })

  it("maps gRPC errors and does not log the body", async () => {
    createGLSetup.mockRejectedValueOnce(grpcError(grpc.status.ALREADY_EXISTS, "overlap"))
    expect((await createRoute(send("POST", "/setups", setup))).status).toBe(409)
    createGLSetup.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no access"))
    expect((await createRoute(send("POST", "/setups", setup))).status).toBe(403)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Hutang gaji")
  })
})

describe("PUT gl/setups/[id]", () => {
  const body = { accountMain: "2110", accountSub: "S1", subFromEmployee: true, drcr: "D", description: "x", reason: "ganti" }

  it("forwards only the mutable fields, effective period and reason with the path id", async () => {
    updateGLSetup.mockResolvedValue({ base: OK })
    const res = await updateRoute(send("PUT", "/setups/5", { ...body, validFrom: 202601, companyId: 9 }), ctx("5"))
    expect(res.status).toBe(200)
    expect(updateGLSetup.mock.calls[0][0]).toEqual({ id: 5, ...body, effectiveYymm: 0 })
    await updateRoute(send("PUT", "/setups/5", { ...body, effectiveYymm: 202701 }), ctx("5"))
    expect(updateGLSetup.mock.calls[1][0]).toEqual({ id: 5, ...body, effectiveYymm: 202701 })
  })

  it.each(["0", "-1", "abc", "1.5"])("rejects id %s with 400", async (id) => {
    expect((await updateRoute(send("PUT", `/setups/${id}`, body), ctx(id))).status).toBe(400)
    expect(updateGLSetup).not.toHaveBeenCalled()
  })

  it.each<[string, Record<string, unknown>]>([
    ["accountMain empty", { accountMain: "" }],
    ["drcr", { drcr: "" }],
    ["subFromEmployee", { subFromEmployee: 1 }],
    ["description", { description: "d".repeat(201) }],
    ["accountSub", { accountSub: "9".repeat(21) }],
    ["reason", { reason: "" }],
    ["effectiveYymm", { effectiveYymm: 210001 }],
  ])("rejects %s with 400 and no gRPC", async (_n, patch) => {
    expect((await updateRoute(send("PUT", "/setups/5", { ...body, ...patch }), ctx("5"))).status).toBe(400)
    expect(updateGLSetup).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    updateGLSetup.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "nf"))
    expect((await updateRoute(send("PUT", "/setups/5", body), ctx("5"))).status).toBe(404)
  })
})

describe("POST gl/setups/[id]/close", () => {
  it("forwards id and validTo", async () => {
    closeGLSetup.mockResolvedValue({ base: OK })
    expect((await closeRoute(send("POST", "/setups/5/close", { validTo: 202612, reason: "tutup" }), ctx("5"))).status).toBe(200)
    expect(closeGLSetup.mock.calls[0][0]).toEqual({ id: 5, validTo: 202612, reason: "tutup" })
  })

  it.each([{}, { validTo: 202612 }, { validTo: 0 }, { validTo: 199912 }, { validTo: 210001 }, { validTo: "202612" }, { validTo: 202612.5 }])(
    "rejects body %j with 400",
    async (b) => {
      expect((await closeRoute(send("POST", "/setups/5/close", b), ctx("5"))).status).toBe(400)
      expect(closeGLSetup).not.toHaveBeenCalled()
    }
  )

  it("rejects an invalid id", async () => {
    expect((await closeRoute(send("POST", "/setups/x/close", { validTo: 202612, reason: "tutup" }), ctx("x"))).status).toBe(400)
  })

  it("maps FINAL-export conflict to 409", async () => {
    closeGLSetup.mockRejectedValueOnce(grpcError(grpc.status.ALREADY_EXISTS, "final"))
    expect((await closeRoute(send("POST", "/setups/5/close", { validTo: 202612, reason: "tutup" }), ctx("5"))).status).toBe(409)
  })
})

describe("PUT gl/group-maps", () => {
  const body = { companyId: 1, division: "SOLO", level: "L1", glGroup: "G1", deptCode: "D01" }

  it("forwards the body; absent deptCode = empty string (all departments)", async () => {
    putGLGroupMap.mockResolvedValue({ base: OK })
    expect((await putMapRoute(send("PUT", "/group-maps", body))).status).toBe(200)
    expect(putGLGroupMap.mock.calls[0][0]).toEqual(body)
    await putMapRoute(send("PUT", "/group-maps", { ...body, deptCode: undefined }))
    expect(putGLGroupMap.mock.calls[1][0]).toEqual({ ...body, deptCode: "" })
  })

  it.each<[string, Record<string, unknown>]>([
    ["companyId", { companyId: 0 }],
    ["division", { division: "" }],
    ["level", { level: "" }],
    ["level long", { level: "L".repeat(51) }],
    ["glGroup", { glGroup: "" }],
    ["deptCode long", { deptCode: "D".repeat(11) }],
    ["deptCode number", { deptCode: 5 }],
  ])("rejects %s with 400 and no gRPC", async (_n, patch) => {
    expect((await putMapRoute(send("PUT", "/group-maps", { ...body, ...patch }))).status).toBe(400)
    expect(putGLGroupMap).not.toHaveBeenCalled()
  })
})

describe("DELETE gl/group-maps", () => {
  it("forwards the key from the query incl. deptCode (D-100)", async () => {
    deleteGLGroupMap.mockResolvedValue({ base: OK })
    const res = await deleteMapRoute(send("DELETE", "/group-maps?companyId=1&division=SOLO&level=L1&deptCode=D01"))
    expect(res.status).toBe(200)
    expect(deleteGLGroupMap.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", level: "L1", deptCode: "D01" })
    await deleteMapRoute(send("DELETE", "/group-maps?company_id=1&division=SOLO&level=L1&dept_code=D02"))
    expect(deleteGLGroupMap.mock.calls[1][0].deptCode).toBe("D02")
  })

  it("absent deptCode addresses the all-departments row (empty string)", async () => {
    deleteGLGroupMap.mockResolvedValue({ base: OK })
    await deleteMapRoute(send("DELETE", "/group-maps?companyId=1&division=SOLO&level=L1"))
    expect(deleteGLGroupMap.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", level: "L1", deptCode: "" })
  })

  it.each([
    "division=SOLO&level=L1",
    "companyId=0&division=SOLO&level=L1",
    "companyId=1&level=L1",
    "companyId=1&division=SOLO",
    `companyId=1&division=SOLO&level=${"L".repeat(51)}`,
    `companyId=1&division=SOLO&level=L1&deptCode=${"D".repeat(11)}`,
  ])("rejects '%s' with 400 and no gRPC", async (qs) => {
    expect((await deleteMapRoute(send("DELETE", `/group-maps?${qs}`))).status).toBe(400)
    expect(deleteGLGroupMap).not.toHaveBeenCalled()
  })

  it("maps NOT_FOUND to 404", async () => {
    deleteGLGroupMap.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "nf"))
    expect((await deleteMapRoute(send("DELETE", "/group-maps?companyId=1&division=SOLO&level=L1"))).status).toBe(404)
  })
})

describe("PUT gl/fx-rates", () => {
  const body = { rateDate: "2026-11-30", fromCcy: "USD", toCcy: "IDR", rateType: "BOOK", rate: "16250.123456789012", source: "BI" }

  it("forwards the rate as the exact decimal string", async () => {
    upsertFxRate.mockResolvedValue({ base: OK })
    expect((await fxRoute(send("PUT", "/fx-rates", body))).status).toBe(200)
    expect(upsertFxRate.mock.calls[0][0]).toEqual(body)
    expect(typeof upsertFxRate.mock.calls[0][0].rate).toBe("string")
  })

  it.each<[string, Record<string, unknown>]>([
    ["rate as number", { rate: 16250.5 }],
    ["rate 13 fraction digits", { rate: "1.1234567890123" }],
    ["rate 13 integer digits", { rate: "1234567890123" }],
    ["rate exponent", { rate: "1e3" }],
    ["rate negative", { rate: "-1" }],
    ["rate empty", { rate: "" }],
    ["rate trailing dot", { rate: "1." }],
    ["rateDate", { rateDate: "2026-1-5" }],
    ["fromCcy lowercase", { fromCcy: "usd" }],
    ["toCcy long", { toCcy: "IDRR" }],
    ["rateType", { rateType: "OTHER" }],
    ["source empty", { source: "" }],
    ["source long", { source: "S".repeat(31) }],
  ])("rejects %s with 400 and no gRPC", async (_n, patch) => {
    expect((await fxRoute(send("PUT", "/fx-rates", { ...body, ...patch }))).status).toBe(400)
    expect(upsertFxRate).not.toHaveBeenCalled()
  })

  it("maps a BOOK-FINAL conflict to 409 and relays base errors", async () => {
    upsertFxRate.mockRejectedValueOnce(grpcError(grpc.status.ALREADY_EXISTS, "final"))
    expect((await fxRoute(send("PUT", "/fx-rates", body))).status).toBe(409)
    upsertFxRate.mockResolvedValueOnce({ base: { isSuccess: false, statusCode: "422", message: "rate must be > 0", validationErrors: [] } })
    expect((await fxRoute(send("PUT", "/fx-rates", { ...body, rate: "0" }))).status).toBe(422)
  })
})

describe("GL setup changes (T256)", () => {
  it("lists by company/division/status", async () => {
    listGLSetupChanges.mockResolvedValue({ base: OK, data: [{ id: 3 }] })
    const res = await listChangesRoute(new NextRequest(`${BASE}/setup-changes?companyId=1&division=SOLO`))
    expect(res.status).toBe(200)
    expect(listGLSetupChanges.mock.calls[0][0]).toEqual({ companyId: 1, division: "SOLO", status: "" })
  })

  it.each(["companyId=1", "division=SOLO", "companyId=1&division=SOLO&status=X"])("rejects %s with 400", async (q) => {
    expect((await listChangesRoute(new NextRequest(`${BASE}/setup-changes?${q}`))).status).toBe(400)
    expect(listGLSetupChanges).not.toHaveBeenCalled()
  })

  it("approves with an optional note; 4-eyes refusal maps to 403", async () => {
    approveGLSetupChange.mockResolvedValue({ base: OK, data: { id: 3, status: "APPLIED" } })
    expect((await approveRoute(send("POST", "/setup-changes/3/approve", {}), ctx("3"))).status).toBe(200)
    expect(approveGLSetupChange.mock.calls[0][0]).toEqual({ id: 3, note: "" })
    approveGLSetupChange.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "4-eyes"))
    expect((await approveRoute(send("POST", "/setup-changes/3/approve", { note: "ok" }), ctx("3"))).status).toBe(403)
    expect((await approveRoute(send("POST", "/setup-changes/x/approve", {}), ctx("x"))).status).toBe(400)
  })

  it("rejects only with a note", async () => {
    expect((await rejectRoute(send("POST", "/setup-changes/3/reject", {}), ctx("3"))).status).toBe(400)
    expect(rejectGLSetupChange).not.toHaveBeenCalled()
    rejectGLSetupChange.mockResolvedValue({ base: OK, data: { id: 3, status: "REJECTED" } })
    expect((await rejectRoute(send("POST", "/setup-changes/3/reject", { note: " salah " }), ctx("3"))).status).toBe(200)
    expect(rejectGLSetupChange.mock.calls[0][0]).toEqual({ id: 3, note: "salah" })
  })
})
