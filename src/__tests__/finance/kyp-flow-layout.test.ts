// KYP flow chart (K008): auto layout of the STAGE and BELMONT fixtures (copied from the backend kypfixture),
// positions (0,0 = not positioned), edge labels.
import { describe, it, expect } from "vitest"

import {
  KypInputPosition,
  KypSourceType,
  KypTwistDirection,
  newMaterial,
  newStep,
  type KypEditorState,
  type KypEditorStep,
  type KypMaterialData,
} from "@/types/finance/kyp"
import {
  FLOW_SIZE,
  PACKING_NODE_ID,
  STEP_HEAD_H,
  STEP_LINE_H,
  applyFlowMove,
  autoArrangePositions,
  layoutKypFlow,
  materialNodeId,
  normalizeDraggedPosition,
  resolveFlowPositions,
  stepLayers,
  stepNodeId,
  type FlowBox,
} from "@/components/finance/kyp/flow/kyp-flow-layout"
import { buildKypFlow, finalLine, inputLabel } from "@/components/finance/kyp/flow/kyp-flow-graph"

const M = KypSourceType.KYP_SOURCE_TYPE_MATERIAL
const S = KypSourceType.KYP_SOURCE_TYPE_STEP
const TOP = KypInputPosition.KYP_INPUT_POSITION_TOP
const BOTTOM = KypInputPosition.KYP_INPUT_POSITION_BOTTOM

type In = [KypSourceType, string, number?, KypInputPosition?]

function mats(rows: [string, number, string, number, number][]): KypMaterialData[] {
  const out: KypMaterialData[] = []
  for (const [ref, group, type, denier, filament] of rows) {
    out.push({ ...newMaterial(out, group, type), refKey: ref, denier, filament, sortOrder: out.length })
  }
  return out
}

/** Steps in editor order; the uid of a step is "u-<label>" so inputs can name it. */
function steps(rows: [string, string, In[]][]): KypEditorStep[] {
  return rows.map(([label, type, inputs]) => ({
    ...newStep([]),
    uid: `u-${label}`,
    label,
    processTypeCode: type,
    inputs: inputs.map(([t, ref, ends = 1, pos = 0], j) => ({
      sourceType: t,
      sourceRef: t === S ? `u-${ref}` : ref,
      position: pos,
      ends,
      sortOrder: j,
    })),
    positionX: 0,
    positionY: 0,
  }))
}

// STAGE: two groups, autoclave A feeds the parallel plies B1/B2, cabling C (TOP B1, BOTTOM B2), heatset D.
function stage(): KypEditorState {
  return {
    header: { classificationCode: "", developmentDate: "", productDescription: "", productDescDisplay: "", srNo: "", customerCode: "", customerName: "" },
    materials: mats([["POY1", 1, "BASE_POY", 500, 96], ["DTY1", 1, "DTY", 300, 96], ["POY2", 2, "BASE_POY", 500, 96], ["DTY2", 2, "DTY", 300, 96]]),
    steps: steps([
      ["A", "AUTOCLAVE", [[M, "DTY1"], [M, "DTY2"]]],
      ["B1", "PLY", [[M, "DTY1", 2], [S, "A"]]],
      ["B2", "PLY", [[M, "DTY2", 2], [S, "A"]]],
      ["C", "CABLING", [[S, "B1", 1, TOP], [S, "B2", 1, BOTTOM]]],
      ["D", "MEERABAH_HEATSET", [[S, "C"]]],
    ]),
    packing: { finalDescription: "", packingWeightKg: "2.5", positionX: 0, positionY: 0 },
    notes: "",
  }
}

// BELMONT: ply A, cabling B (A on TOP and BOTTOM), then the chain C -> D -> F -> E -> G -> H -> I -> J (10 processes).
function belmont(): KypEditorState {
  const chain: [string, string][] = [
    ["C", "HANK_WINDER"], ["D", "PRE_HEATSET"], ["F", "SPACE_DYEING"], ["E", "COLOR_FIXING"],
    ["G", "WASHING_SOFTENING"], ["H", "HIDRO_EXTRACT"], ["I", "DRYING"], ["J", "HANK_TO_CONE"],
  ]
  const rows: [string, string, In[]][] = [
    ["A", "PLY", [[M, "DTY1", 4], [M, "CDTY1", 4]]],
    ["B", "CABLING", [[S, "A", 1, TOP], [S, "A", 1, BOTTOM]]],
  ]
  let prev = "B"
  for (const [l, t] of chain) {
    rows.push([l, t, [[S, prev]]])
    prev = l
  }
  return {
    header: stage().header,
    materials: mats([["POY1", 1, "BASE_POY", 250, 144], ["DTY1", 1, "DTY", 150, 144], ["CDTY1", 1, "CATIONIC_DTY", 160, 144]]),
    steps: steps(rows),
    packing: { finalDescription: "", packingWeightKg: "2.0", positionX: 0, positionY: 0 },
    notes: "",
  }
}

function overlaps(a: FlowBox, b: FlowBox) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function expectNoOverlap(boxes: FlowBox[]) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(overlaps(boxes[i], boxes[j]), `${boxes[i].id} overlaps ${boxes[j].id}`).toBe(false)
    }
  }
}

const byId = (boxes: FlowBox[]) => new Map(boxes.map((b) => [b.id, b]))

describe("layoutKypFlow STAGE", () => {
  const s = stage()
  const boxes = layoutKypFlow(s.materials, s.steps)
  const at = byId(boxes)

  it("places every node once, none overlapping", () => {
    expect(boxes).toHaveLength(4 + 5 + 1)
    expect(new Set(boxes.map((b) => b.id)).size).toBe(boxes.length)
    expectNoOverlap(boxes)
  })

  it("orders layers: materials, A, parallel B1/B2, C, D, packing", () => {
    const layer = (id: string) => at.get(id)!.layer
    expect(["POY1", "DTY1", "POY2", "DTY2"].map((r) => layer(materialNodeId(r)))).toEqual([0, 0, 0, 0])
    expect(["A", "B1", "B2", "C", "D"].map((l) => layer(stepNodeId(`u-${l}`)))).toEqual([1, 2, 2, 3, 4])
    expect(layer(PACKING_NODE_ID)).toBe(5)
    // Left to right by layer.
    expect(at.get(materialNodeId("DTY1"))!.x).toBeLessThan(at.get(stepNodeId("u-A"))!.x)
    expect(at.get(stepNodeId("u-A"))!.x).toBeLessThan(at.get(stepNodeId("u-B1"))!.x)
    expect(at.get(stepNodeId("u-D"))!.x).toBeLessThan(at.get(PACKING_NODE_ID)!.x)
  })

  it("puts the parallel branches B1 and B2 side by side (same column, different rows)", () => {
    const b1 = at.get(stepNodeId("u-B1"))!
    const b2 = at.get(stepNodeId("u-B2"))!
    expect(b1.x).toBe(b2.x)
    expect(Math.abs(b1.y - b2.y)).toBeGreaterThanOrEqual(FLOW_SIZE.step.h)
  })

  it("keeps the cabling inputs readable: B1 (TOP) above B2 (BOTTOM)", () => {
    expect(at.get(stepNodeId("u-B1"))!.y).toBeLessThan(at.get(stepNodeId("u-B2"))!.y)
  })

  it("is deterministic", () => {
    expect(layoutKypFlow(s.materials, s.steps)).toEqual(boxes)
  })
})

describe("layoutKypFlow BELMONT", () => {
  const s = belmont()
  const boxes = layoutKypFlow(s.materials, s.steps)
  const at = byId(boxes)

  it("has 10 processes, none overlapping", () => {
    expect(s.steps).toHaveLength(10)
    expect(boxes).toHaveLength(3 + 10 + 1)
    expectNoOverlap(boxes)
  })

  it("orders the chain by flow, not by alphabet (D -> F -> E -> G)", () => {
    const layers = stepLayers(s.steps)
    const order = ["A", "B", "C", "D", "F", "E", "G", "H", "I", "J"]
    order.forEach((l, i) => expect(layers.get(`u-${l}`)).toBe(i + 1))
    const xs = order.map((l) => at.get(stepNodeId(`u-${l}`))!.x)
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThan(xs[i - 1])
    expect(at.get(PACKING_NODE_ID)!.x).toBeGreaterThan(xs[xs.length - 1])
    expect(at.get(PACKING_NODE_ID)!.layer).toBe(11)
  })

  it("lays every node strictly after its inputs", () => {
    for (const st of s.steps) {
      for (const x of st.inputs) {
        if (x.sourceType !== S) continue
        expect(at.get(stepNodeId(x.sourceRef))!.layer).toBeLessThan(at.get(stepNodeId(st.uid))!.layer)
      }
    }
  })
})

describe("layout edge cases", () => {
  it("handles an empty revision (only the packing node)", () => {
    const boxes = layoutKypFlow([], [])
    expect(boxes.map((b) => b.id)).toEqual([PACKING_NODE_ID])
  })

  it("does not hang on a cycle or a self reference (the server rejects them on save)", () => {
    const st = steps([["A", "PLY", [[S, "B"]]], ["B", "PLY", [[S, "A"]]], ["C", "PLY", [[S, "C"]]]])
    const boxes = layoutKypFlow([], st)
    expect(boxes).toHaveLength(4)
    expectNoOverlap(boxes)
  })

  it("ignores inputs that refer to a removed material or process", () => {
    const st = steps([["A", "PLY", [[M, "GONE"], [S, "ZZ"]]]])
    expect(layoutKypFlow([], st)).toHaveLength(2)
  })

  it("handles 100 processes without overlap", () => {
    const rows: [string, string, In[]][] = []
    for (let i = 0; i < 100; i++) rows.push([`P${i}`, "PLY", i % 3 === 0 && i > 0 ? [[S, `P${i - 1}`]] : []])
    expectNoOverlap(layoutKypFlow([], steps(rows)))
  })
})

describe("positions", () => {
  it("uses the auto layout for a revision that was never positioned (all 0,0)", () => {
    const s = stage()
    const { boxes, positions } = resolveFlowPositions(s)
    expect(boxes.every((b) => b.x > 0 && b.y > 0)).toBe(true)
    expect(positions).toEqual(autoArrangePositions(s.materials, s.steps))
  })

  it("keeps the saved position of a positioned node and lays out the rest", () => {
    const s = stage()
    s.steps[0] = { ...s.steps[0], positionX: 900, positionY: 700 }
    const { positions } = resolveFlowPositions(s)
    expect(positions[stepNodeId("u-A")]).toEqual({ x: 900, y: 700 })
    expect(positions[stepNodeId("u-B1")]).toEqual(autoArrangePositions(s.materials, s.steps)[stepNodeId("u-B1")])
  })

  it("a first drag freezes the layout of the other nodes and stores the dragged one", () => {
    const s = stage()
    const moved = applyFlowMove(s, { [stepNodeId("u-C")]: { x: 1234.4, y: 55.6 } })
    expect(moved.steps.find((x) => x.label === "C")).toMatchObject({ positionX: 1234, positionY: 56 })
    // Nothing is (0,0) any more and the shown boxes equal the saved positions.
    const all = [...moved.materials, ...moved.steps, moved.packing]
    expect(all.every((p) => p.positionX !== 0 || p.positionY !== 0)).toBe(true)
    const shown = resolveFlowPositions(moved).positions
    expect(shown[materialNodeId("POY1")]).toEqual({ x: moved.materials[0].positionX, y: moved.materials[0].positionY })
    expect(shown[stepNodeId("u-C")]).toEqual({ x: 1234, y: 56 })
  })

  it("auto arrange resets every node to the layout", () => {
    const s = applyFlowMove(stage(), { [stepNodeId("u-C")]: { x: 5, y: 5 } })
    const arranged = applyFlowMove(s, autoArrangePositions(s.materials, s.steps))
    expect(resolveFlowPositions(arranged).boxes.map(({ id, x, y }) => ({ id, x, y }))).toEqual(
      layoutKypFlow(s.materials, s.steps).map(({ id, x, y }) => ({ id, x, y })),
    )
    expectNoOverlap(resolveFlowPositions(arranged).boxes)
  })

  it("never saves a dragged node at exactly (0,0)", () => {
    expect(normalizeDraggedPosition(0.2, -0.3)).toEqual({ x: 1, y: 0 })
    expect(normalizeDraggedPosition(0, 10)).toEqual({ x: 0, y: 10 })
  })
})

describe("flow edges", () => {
  const opt = { materialTypes: [], processTypes: [] }

  it("labels ends (X3) and TOP/BOTTOM", () => {
    expect(inputLabel({ ends: 1, position: 0 })).toBe("")
    expect(inputLabel({ ends: 3, position: 0 })).toBe("X3")
    expect(inputLabel({ ends: 2, position: TOP })).toBe("TOP X2")
    expect(inputLabel({ ends: 1, position: BOTTOM })).toBe("BOTTOM")
  })

  it("STAGE: ends on the material edges, TOP/BOTTOM on the cabling inputs, packing after D", () => {
    const { edges } = buildKypFlow(stage(), opt)
    const e = (from: string, to: string) => edges.find((x) => x.source === from && x.target === to)
    expect(e(materialNodeId("DTY1"), stepNodeId("u-B1"))?.label).toBe("X2")
    expect(e(materialNodeId("DTY1"), stepNodeId("u-A"))?.label).toBeUndefined()
    expect(e(stepNodeId("u-B1"), stepNodeId("u-C"))?.label).toBe("TOP")
    expect(e(stepNodeId("u-B2"), stepNodeId("u-C"))?.label).toBe("BOTTOM")
    expect(edges.filter((x) => x.target === PACKING_NODE_ID).map((x) => x.source)).toEqual([stepNodeId("u-D")])
  })

  it("BELMONT: A feeds the cabling twice as one edge with both labels; X4 on the plies", () => {
    const { edges } = buildKypFlow(belmont(), opt)
    const ab = edges.filter((x) => x.source === stepNodeId("u-A") && x.target === stepNodeId("u-B"))
    expect(ab).toHaveLength(1)
    expect(ab[0].label).toBe("TOP + BOTTOM")
    expect(edges.find((x) => x.source === materialNodeId("DTY1") && x.target === stepNodeId("u-A"))?.label).toBe("X4")
    expect(new Set(edges.map((x) => x.id)).size).toBe(edges.length)
  })

  it("node data: material name, process tag/type, packing weight", () => {
    const { nodes } = buildKypFlow(stage(), {
      materialTypes: [{ code: "DTY", name: "DTY" } as never],
      processTypes: [{ code: "PLY", name: "Ply" } as never],
    })
    expect(nodes.find((n) => n.id === materialNodeId("DTY1"))?.data.title).toBe("DTY 300/96")
    const b1 = nodes.find((n) => n.id === stepNodeId("u-B1"))!
    expect(b1.data.tag).toBe("B1")
    expect(b1.data.title).toBe("Ply")
    expect(nodes.find((n) => n.id === PACKING_NODE_ID)?.data.detail).toBe("2.5 KG")
  })
})

describe("process node narrative (K017)", () => {
  const opt = { materialTypes: [{ code: "DTY", name: "DTY" } as never], processTypes: [{ code: "CABLING", name: "Cabling" } as never, { code: "PLY", name: "Ply" } as never] }
  const withStep = (uid: string, patch: Partial<KypEditorStep>) => {
    const st = stage()
    st.steps = st.steps.map((x) => (x.uid === uid ? { ...x, ...patch } : x))
    return st
  }
  const lines = (st: KypEditorState, uid: string) => buildKypFlow(st, opt).nodes.find((n) => n.id === stepNodeId(uid))!.data.lines

  it("finalLine: TPM + twist, skipped without TPM", () => {
    expect(finalLine({ tpm: "210", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_S })).toBe('FINAL-210 TPM "S"')
    expect(finalLine({ tpm: "150.5", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_Z })).toBe('FINAL-150.5 TPM "Z"')
    expect(finalLine({ tpm: "210", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_UNSPECIFIED })).toBe("FINAL-210 TPM")
    expect(finalLine({ tpm: " ", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_S })).toBe("")
  })

  it("cabling: TOP / + / BOTTOM (source = output text of the process) / FINAL", () => {
    const st = withStep("u-C", { tpm: "210", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_S, outputText: "TCY 600/192-210 TPM \"S\"" })
    st.steps = st.steps.map((x) => (x.uid === "u-B1" ? { ...x, outputText: "B1 OUT" } : x.uid === "u-B2" ? { ...x, outputText: "B2 OUT" } : x))
    const n = buildKypFlow(st, opt).nodes.find((x) => x.id === stepNodeId("u-C"))!
    expect(n.data.lines).toEqual(["TOP : B1 OUT", "+", "BOTTOM : B2 OUT", 'FINAL-210 TPM "S"'])
    expect(n.data.detail).toBe('TCY 600/192-210 TPM "S"')
    // 4 narrative lines + the output text = 5 lines
    expect(n.height).toBe(STEP_HEAD_H + 5 * STEP_LINE_H)
  })

  it("inputs without position: one line per input, material name; TOP sorts before BOTTOM", () => {
    expect(lines(stage(), "u-B1")).toEqual(["DTY 300/96", "+", "AUTOCLAVE A"])
    const st = withStep("u-C", {})
    st.steps = st.steps.map((x) => (x.uid === "u-C" ? { ...x, inputs: [...x.inputs].reverse() } : x))
    expect(lines(st, "u-C")?.filter((l) => l !== "+").map((l) => l.split(" : ")[0])).toEqual(["TOP", "BOTTOM"])
  })

  it("outputText equal to a line above is not repeated; empty FINAL/output add no lines", () => {
    const st = withStep("u-D", { outputText: "tcy x" })
    st.steps = st.steps.map((x) => (x.uid === "u-C" ? { ...x, outputText: "TCY X" } : x))
    const d = buildKypFlow(st, opt).nodes.find((x) => x.id === stepNodeId("u-D"))!
    expect(d.data.lines).toEqual(["TCY X"])
    expect(d.data.detail).toBe("")
    const plain = buildKypFlow(stage(), opt).nodes.find((x) => x.id === stepNodeId("u-A"))!
    expect(plain.data.lines).toEqual(["DTY 300/96", "+", "DTY 300/96"])
    expect(plain.data.detail).toBe("")
  })

  it("height grows with the line count, layout never overlaps and the box height is the node height", () => {
    const st = withStep("u-C", { tpm: "210", twistDirection: KypTwistDirection.KYP_TWIST_DIRECTION_S, outputText: "OUT" })
    const { nodes, boxes } = buildKypFlow(st, opt)
    const c = nodes.find((x) => x.id === stepNodeId("u-C"))!
    const a = nodes.find((x) => x.id === stepNodeId("u-A"))!
    expect(c.height).toBeGreaterThan(a.height)
    expect(a.height).toBeGreaterThanOrEqual(FLOW_SIZE.step.h)
    expect(c.height).toBe(boxes.find((b) => b.id === c.id)!.h)
    expectNoOverlap(boxes)
    expectNoOverlap(layoutKypFlow(belmont().materials, belmont().steps))
  })
})
