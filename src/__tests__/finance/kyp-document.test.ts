// KYP document (K007): editor helpers and the BFF routes.
// Load-bearing: the client-side material name equals the backend KD-04 formula, step renames/removals keep
// inputs consistent, and the BFF surfaces base errors (409 draft exists, 400 invalid graph) as HTTP status.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

import { ApiError } from "@/lib/api"
import {
  KypSourceType,
  applyParamTemplate,
  changeProcessType,
  kypErrorMessage,
  kypMaterialDisplayName,
  kypMaterialTypeLabel,
  newStep,
  nextStepLabel,
  removeMaterial,
  removeStep,
  renameStep,
  validateKypEditor,
  buildSaveRevisionPayload,
  emptyKypHeader,
  type KypEditorState,
  type KypEditorStep,
} from "@/types/finance/kyp"

const listKyps = vi.fn()
const saveRevision = vi.fn()
const createRevision = vi.fn()
const duplicateKyp = vi.fn()
const deleteDraftRevision = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return {
    ...actual,
    createMetadataFromRequest: () => ({ metadata: true }),
    getKypClient: () => ({ listKyps, saveRevision, createRevision, duplicateKyp, deleteDraftRevision }),
  }
})

import { GET as listRoute } from "@/app/api/v1/finance/kyps/route"
import { PUT as saveRoute, DELETE as deleteRoute } from "@/app/api/v1/finance/kyps/[kypId]/revisions/[revNo]/route"
import { POST as createRevRoute } from "@/app/api/v1/finance/kyps/[kypId]/revisions/route"
import { POST as dupRoute } from "@/app/api/v1/finance/kyps/[kypId]/duplicate/route"

const ok = { isSuccess: true, statusCode: "200", message: "ok", validationErrors: [] }
const ctx = (p: Record<string, string>) => ({ params: Promise.resolve(p) })

function step(label: string, inputs: [KypSourceType, string][] = [], uid = `u-${label}`): KypEditorStep {
  return {
    ...newStep([]),
    uid,
    label,
    processTypeCode: "PLY",
    inputs: inputs.map(([sourceType, sourceRef]) => ({ sourceType, sourceRef, position: 0, ends: 1, sortOrder: 0 })),
  }
}

describe("kypMaterialDisplayName (KD-04)", () => {
  it("matches the backend formula and skips empty parts", () => {
    expect(kypMaterialDisplayName("DTY", 300, 96, "DBR SH NI S", "GORDIN BN BR")).toBe("DTY 300/96 DBR SH NI S GORDIN BN BR")
    expect(kypMaterialDisplayName("ATY", 1800, 432, "", "JET BLACK")).toBe("ATY 1800/432 JET BLACK")
    expect(kypMaterialDisplayName(" ", 500, 0, " x ", "")).toBe("500 x")
    expect(kypMaterialDisplayName("POY", 0, 36, "", "")).toBe("POY /36")
    expect(kypMaterialDisplayName("", 0, 0, "", "")).toBe("")
  })

  it("uses the master name, else the code with underscores as spaces", () => {
    expect(kypMaterialTypeLabel("BASE_POY", [{ code: "BASE_POY", name: "BASE POY" }])).toBe("BASE POY")
    expect(kypMaterialTypeLabel("CATIONIC_DTY", [])).toBe("CATIONIC DTY")
  })
})

describe("editor operations", () => {
  it("proposes the next free label", () => {
    expect(nextStepLabel([])).toBe("A")
    expect(nextStepLabel([{ label: "A" }, { label: "C" }])).toBe("B")
    expect(nextStepLabel(Array.from({ length: 26 }, (_, i) => ({ label: String.fromCharCode(65 + i) })))).toBe("A1")
  })

  it("renaming a step keeps references (by local id) even through empty or clashing labels", () => {
    const S = KypSourceType.KYP_SOURCE_TYPE_STEP
    let steps = [step("A"), step("B", [[S, "u-A"]]), step("C", [[S, "u-B"]])]
    for (const l of ["", "b", "C", "x1"]) steps = renameStep(steps, 0, l)
    expect(steps[0].label).toBe("X1")
    expect(steps[1].inputs[0].sourceRef).toBe("u-A")
    const p = buildSaveRevisionPayload(1, 0, {
      header: emptyKypHeader(), materials: [], steps, notes: "",
      packing: { finalDescription: "", packingWeightKg: "", positionX: 0, positionY: 0 },
    })
    expect(p.steps.map((s) => s.inputs.map((i) => i.sourceRef))).toEqual([[], ["X1"], ["B"]])
  })

  it("new steps get unique local ids", () => {
    const a = newStep([])
    const b = newStep([a])
    const c = newStep([a, { ...b, uid: "u7" }])
    expect([a.uid, b.uid, c.uid]).toEqual(["u1", "u2", "u8"])
  })

  it("removing a step or material drops the inputs that used it", () => {
    const S = KypSourceType.KYP_SOURCE_TYPE_STEP
    const M = KypSourceType.KYP_SOURCE_TYPE_MATERIAL
    expect(removeStep([step("A"), step("B", [[S, "u-A"], [M, "M1"]])], 0)[0].inputs).toHaveLength(1)
    const s: KypEditorState = {
      header: {} as KypEditorState["header"],
      materials: [{ refKey: "M1" } as KypEditorState["materials"][number]],
      steps: [step("A", [[M, "m1"]])],
      packing: { finalDescription: "", packingWeightKg: "", positionX: 0, positionY: 0 },
      notes: "",
    }
    const r = removeMaterial(s, 0)
    expect(r.materials).toHaveLength(0)
    expect(r.steps[0].inputs).toHaveLength(0)
  })

  it("fills the parameter template, keeping typed values", () => {
    const tpl = [{ label: "SPEED", unit: "Mpm", sortOrder: 1 }, { label: "TEMP", unit: "C", sortOrder: 0 }]
    expect(applyParamTemplate([], tpl).map((p) => p.label)).toEqual(["TEMP", "SPEED"])
    const kept = applyParamTemplate([{ label: "temp", value: "115", unit: "C", sortOrder: 0 }], tpl)
    expect(kept.map((p) => [p.label, p.value])).toEqual([["temp", "115"], ["SPEED", ""]])
    // A step with typed values keeps them when the process type changes.
    const typed = { ...step("A"), params: [{ label: "X", value: "1", unit: "", sortOrder: 0 }] }
    expect(changeProcessType(typed, "AUTOCLAVE", tpl).params).toHaveLength(1)
    expect(changeProcessType(step("A"), "AUTOCLAVE", tpl).params).toHaveLength(2)
  })
})

describe("validateKypEditor", () => {
  const base = (): KypEditorState => ({
    header: { classificationCode: "", developmentDate: "", productDescription: "", productDescDisplay: "", srNo: "", customerCode: "", customerName: "" },
    materials: [],
    steps: [step("A")],
    packing: { finalDescription: "", packingWeightKg: "", positionX: 0, positionY: 0 },
    notes: "",
  })

  it("accepts a minimal draft and rejects the obvious mistakes", () => {
    expect(validateKypEditor(base())).toBeNull()
    expect(validateKypEditor({ ...base(), steps: [step("A"), step("a")] })).toMatch(/used twice/)
    expect(validateKypEditor({ ...base(), steps: [step("1A")] })).toMatch(/must start with a letter/)
    expect(validateKypEditor({ ...base(), steps: [{ ...step("A"), processTypeCode: "" }] })).toMatch(/process type/)
    expect(validateKypEditor({ ...base(), steps: [{ ...step("A"), tpm: "1.23456" }] })).toMatch(/TPM/)
    expect(validateKypEditor({ ...base(), steps: [step("A", [[KypSourceType.KYP_SOURCE_TYPE_STEP, "u-A"]])] })).toMatch(/own output/)
    expect(validateKypEditor({ ...base(), header: { ...base().header, customerName: "x".repeat(201) } })).toMatch(/Customer name/)
    expect(validateKypEditor({ ...base(), steps: [step("A", [[KypSourceType.KYP_SOURCE_TYPE_MATERIAL, "M9"]])] })).toMatch(/removed/)
    expect(validateKypEditor({ ...base(), packing: { ...base().packing, packingWeightKg: "2.0001" } })).toMatch(/Packing weight/)
  })
})

describe("kypErrorMessage", () => {
  it("spells out the customer and lifecycle errors", () => {
    expect(kypErrorMessage(new ApiError('unknown master reference: customer "C9" is inactive', 400))).toMatch(/Customer C9 is inactive/)
    expect(kypErrorMessage(new ApiError('unknown master reference: customer "C9" not found', 400))).toMatch(/not in the customer master/)
    expect(kypErrorMessage(new ApiError("kyp already has a draft revision", 409))).toMatch(/already has a DRAFT/)
    expect(kypErrorMessage(new ApiError("revision has no process step and cannot be released", 400))).toMatch(/at least one process/)
    expect(kypErrorMessage(new ApiError("process graph has a cycle: A -> B -> A", 400))).toBe("process graph has a cycle: A -> B -> A")
    expect(kypErrorMessage(new ApiError("validation failed", 400, [{ field: "steps[0].label", message: "value does not match regex" }])))
      .toBe("validation failed: steps[0].label: value does not match regex")
  })
})

describe("KYP BFF routes", () => {
  beforeEach(() => vi.clearAllMocks())

  it("list maps query params (camel and snake case) to ListKypsRequest", async () => {
    listKyps.mockResolvedValue({ base: ok, data: [], pagination: {} })
    const res = await listRoute(new NextRequest("http://x/api/v1/finance/kyps?page=2&page_size=20&search=hel&classification_code=DOPEDYED&status=1&customer=BRO&sort_by=name&sort_order=asc"))
    expect(res.status).toBe(200)
    expect(listKyps.mock.calls[0][0]).toMatchObject({
      page: 2, pageSize: 20, search: "hel", classificationCode: "DOPEDYED", status: 1, customer: "BRO", sortBy: "name", sortOrder: "asc",
    })
  })

  it("save takes kypId/revNo from the path and returns base errors as HTTP status", async () => {
    saveRevision.mockResolvedValue({ base: { ...ok, isSuccess: false, statusCode: "400", message: "process graph has a cycle" } })
    const req = new NextRequest("http://x/api/v1/finance/kyps/7/revisions/1", { method: "PUT", body: JSON.stringify({ kypId: 99, notes: "n" }) })
    const res = await saveRoute(req, ctx({ kypId: "7", revNo: "1" }))
    expect(res.status).toBe(400)
    expect(saveRevision.mock.calls[0][0]).toMatchObject({ kypId: 7, revNo: 1, notes: "n" })
  })

  it("create-revision returns 409 when a DRAFT already exists", async () => {
    createRevision.mockResolvedValue({ base: { ...ok, isSuccess: false, statusCode: "409", message: "kyp already has a draft revision" } })
    const res = await createRevRoute(new NextRequest("http://x", { method: "POST" }), ctx({ kypId: "7" }))
    expect(res.status).toBe(409)
    expect(createRevision.mock.calls[0][0]).toEqual({ kypId: 7 })
  })

  it("rejects non-integer or out-of-range path ids with 400 without calling the backend", async () => {
    for (const [kypId, revNo] of [["abc", "0"], ["1.5", "0"], ["0", "0"], ["7", "-1"], ["7", "x"]]) {
      const res = await deleteRoute(new NextRequest("http://x", { method: "DELETE" }), ctx({ kypId, revNo }))
      expect(res.status, `${kypId}/${revNo}`).toBe(400)
    }
    expect(deleteDraftRevision).not.toHaveBeenCalled()
  })

  it("duplicate leaves source_rev_no unset unless given; delete passes the path ids", async () => {
    duplicateKyp.mockResolvedValue({ base: ok })
    await dupRoute(new NextRequest("http://x", { method: "POST", body: JSON.stringify({ newName: "HELIOS-3", note: "" }) }), ctx({ kypId: "7" }))
    expect(duplicateKyp.mock.calls[0][0]).toMatchObject({ kypId: 7, newName: "HELIOS-3" })
    expect(duplicateKyp.mock.calls[0][0].sourceRevNo).toBeUndefined()
    deleteDraftRevision.mockResolvedValue({ base: ok, kypDeleted: true })
    const res = await deleteRoute(new NextRequest("http://x", { method: "DELETE" }), ctx({ kypId: "7", revNo: "0" }))
    expect(res.status).toBe(200)
    expect(deleteDraftRevision.mock.calls[0][0]).toEqual({ kypId: 7, revNo: 0 })
  })
})
