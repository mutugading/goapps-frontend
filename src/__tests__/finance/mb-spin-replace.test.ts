import { describe, it, expect, vi, afterEach } from "vitest"
import { NextRequest } from "next/server"

const previewReplaceMBSpin = vi.fn()
const replaceMBSpin = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({}), getMBSpinClient: () => ({ previewReplaceMBSpin, replaceMBSpin }) }
})

import { GET } from "@/app/api/v1/finance/mb-spins/[id]/replace-preview/route"
import { POST } from "@/app/api/v1/finance/mb-spins/[id]/replace/route"
import { buildBaseErrorMessage, normalizeReplacePreview, normalizeReplaceResult } from "@/types/finance/mb-spin"
import { duplicateMBSpin } from "@/services/finance/mb-spin-api"

const OLD = "11111111-1111-1111-1111-111111111111"
const NEW = "22222222-2222-2222-2222-222222222222"
const ctx = { params: Promise.resolve({ id: OLD }) }
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

afterEach(() => vi.clearAllMocks())

describe("normalizers", () => {
  it("normalizes preview camel + snake and coerces numbers", () => {
    const p = normalizeReplacePreview({
      old_spin: { spin_id: "a", spin_code: "S1", head_code: "H1" },
      newSpin: { spinId: "b", spinCode: "S2", headCode: "H2" },
      affectedProducts: [{ productSysId: "5", productCode: "P", productName: "N", paramRows: "3", locked: true }],
      total_param_rows: "3",
      willDeactivateHead: true,
      warnings: ["w"],
    })
    expect(p.oldSpin.spinCode).toBe("S1")
    expect(p.newSpin.headCode).toBe("H2")
    expect(p.affectedProducts[0]).toMatchObject({ productSysId: 5, paramRows: 3, locked: true })
    expect(p.totalParamRows).toBe(3)
    expect(p.willDeactivateHead).toBe(true)
    expect(p.willDeactivateProduct).toBe(false)
    expect(p.warnings).toEqual(["w"])
  })
  it("normalizes empty input and result", () => {
    expect(normalizeReplacePreview(undefined).affectedProducts).toEqual([])
    const r = normalizeReplaceResult({ batchId: "b", repointedRows: "4", affectedProductIds: [1, "2"] })
    expect(r).toMatchObject({ batchId: "b", repointedRows: 4, affectedProductIds: [1, 2], warnings: [] })
  })
})

describe("routes", () => {
  it("GET preview forwards ids", async () => {
    previewReplaceMBSpin.mockResolvedValue({ base: OK, data: { totalParamRows: 1 } })
    const res = await GET(new NextRequest(`http://localhost/x?new_mbs_id=${NEW}`), ctx)
    expect(previewReplaceMBSpin).toHaveBeenCalledWith({ mbsId: OLD, newMbsId: NEW }, {})
    expect(res.status).toBe(200)
  })
  it("GET preview maps backend 400", async () => {
    previewReplaceMBSpin.mockResolvedValue({ base: { isSuccess: false, statusCode: "400", message: "same spin", validationErrors: [] } })
    const res = await GET(new NextRequest(`http://localhost/x?new_mbs_id=${OLD}`), ctx)
    expect(res.status).toBe(400)
    expect((await res.json()).base.message).toBe("same spin")
  })
  it("POST rejects non-uuid newMbsId without calling gRPC", async () => {
    const req = new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ newMbsId: "nope" }) })
    const res = await POST(req, ctx)
    expect(res.status).toBe(400)
    expect(replaceMBSpin).not.toHaveBeenCalled()
  })
  it("POST forwards valid body", async () => {
    replaceMBSpin.mockResolvedValue({ base: OK, data: { repointedRows: 2 } })
    const req = new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ newMbsId: NEW }) })
    const res = await POST(req, ctx)
    expect(replaceMBSpin).toHaveBeenCalledWith({ mbsId: OLD, newMbsId: NEW }, {})
    expect((await res.json()).data.repointedRows).toBe(2)
  })
})

describe("duplicate error message builder", () => {
  it("prefers validationErrors, falls back to message then default", () => {
    expect(
      buildBaseErrorMessage(
        { message: "Validation failed", validationErrors: [{ field: "mbh_id", message: "required" }, { field: "", message: "bad" }] },
        "d"
      )
    ).toBe("mbh_id: required; bad")
    expect(buildBaseErrorMessage({ message: "boom", validationErrors: [] }, "d")).toBe("boom")
    expect(buildBaseErrorMessage(undefined, "d")).toBe("d")
  })
  it("duplicateMBSpin throws the detailed message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: async () => ({ base: { isSuccess: false, message: "Validation failed", validationErrors: [{ field: "mbh_id", message: "required" }] } }),
      })
    )
    await expect(duplicateMBSpin({ mbhId: "", mbsId: OLD })).rejects.toThrow("mbh_id: required")
    vi.unstubAllGlobals()
  })
})
