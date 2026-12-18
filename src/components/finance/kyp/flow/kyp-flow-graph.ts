// KYP flow chart graph model (PRD F4): nodes and edges built from the editor state, without React.
// Edge label = ends per creel ("X3") and the cabling position ("TOP"/"BOTTOM"); an input of one end without a
// position has no label. Two inputs between the same pair (BELMONT cabling takes A on TOP and BOTTOM) are drawn
// as one edge with both entries in its label, so lines never lie on top of each other.

import {
  KypInputPosition,
  KypSourceType,
  kypMaterialName,
  type KypEditorState,
  type KypStepSourceData,
} from "@/types/finance/kyp"
import type { KypMaterialType, KypProcessType } from "@/types/generated/finance/v1/kyp_master"
import { PACKING_NODE_ID, materialNodeId, resolveFlowPositions, stepNodeId, type FlowBox } from "./kyp-flow-layout"

export interface KypFlowNodeData {
  kind: "material" | "step" | "packing"
  /** Small caption: "RAW MATERIAL-1", process label or "PACKING". */
  tag: string
  title: string
  detail: string
  [key: string]: unknown
}

export interface KypFlowNode {
  id: string
  type: "kyp"
  position: { x: number; y: number }
  data: KypFlowNodeData
  width: number
  height: number
}

export interface KypFlowEdge {
  id: string
  source: string
  target: string
  label?: string
}

export function inputLabel(x: Pick<KypStepSourceData, "ends" | "position">): string {
  const pos = x.position === KypInputPosition.KYP_INPUT_POSITION_TOP ? "TOP" : x.position === KypInputPosition.KYP_INPUT_POSITION_BOTTOM ? "BOTTOM" : ""
  const ends = x.ends > 1 ? `X${x.ends}` : ""
  return [pos, ends].filter(Boolean).join(" ")
}

export interface BuildFlowOptions {
  materialTypes: KypMaterialType[]
  processTypes: KypProcessType[]
  /** Server-generated material names by ref_key (used when the revision is read-only). */
  serverNames?: Map<string, string>
}

export function buildKypFlow(
  s: Pick<KypEditorState, "materials" | "steps" | "packing">,
  opt: BuildFlowOptions,
): { nodes: KypFlowNode[]; edges: KypFlowEdge[]; boxes: FlowBox[] } {
  const { boxes, positions } = resolveFlowPositions(s)
  const data = new Map<string, KypFlowNodeData>()
  for (const m of s.materials) {
    data.set(materialNodeId(m.refKey), {
      kind: "material",
      tag: `RAW MATERIAL-${m.groupNo}`,
      title: opt.serverNames?.get(m.refKey) || kypMaterialName(m, opt.materialTypes) || m.refKey,
      detail: [m.itemCode, m.trialCode].filter(Boolean).join(" · "),
    })
  }
  for (const st of s.steps) {
    const type = opt.processTypes.find((p) => p.code === st.processTypeCode)
    data.set(stepNodeId(st.uid), {
      kind: "step",
      tag: st.label.trim().toUpperCase() || "?",
      title: type?.name || st.processTypeCode.replaceAll("_", " ") || "(process type)",
      detail: st.outputText,
    })
  }
  const kg = s.packing.packingWeightKg.trim()
  data.set(PACKING_NODE_ID, {
    kind: "packing",
    tag: "PACKING",
    title: s.packing.finalDescription.trim() || "FINAL",
    detail: kg ? `${kg} KG` : "",
  })

  const nodes: KypFlowNode[] = boxes.map((b) => ({
    id: b.id,
    type: "kyp",
    position: positions[b.id],
    data: data.get(b.id)!,
    width: b.w,
    height: b.h,
  }))

  const matIds = new Set(s.materials.map((m) => materialNodeId(m.refKey)))
  const stepIds = new Set(s.steps.map((st) => stepNodeId(st.uid)))
  const edges: KypFlowEdge[] = []
  for (const st of s.steps) {
    const target = stepNodeId(st.uid)
    const bySource = new Map<string, string[]>()
    for (const x of st.inputs) {
      const source = x.sourceType === KypSourceType.KYP_SOURCE_TYPE_STEP ? stepNodeId(x.sourceRef) : materialNodeId(x.sourceRef)
      const ok = x.sourceType === KypSourceType.KYP_SOURCE_TYPE_STEP ? stepIds.has(source) && source !== target : matIds.has(source)
      if (!ok) continue
      const parts = bySource.get(source) ?? []
      const l = inputLabel(x)
      if (l) parts.push(l)
      bySource.set(source, parts)
    }
    for (const [source, parts] of bySource) {
      edges.push({ id: `e:${source}>${target}`, source, target, label: parts.length ? parts.join(" + ") : undefined })
    }
  }
  // The packing takes every process nobody else uses.
  for (const st of s.steps) {
    const id = stepNodeId(st.uid)
    if (!s.steps.some((o) => o.uid !== st.uid && o.inputs.some((x) => x.sourceType === KypSourceType.KYP_SOURCE_TYPE_STEP && x.sourceRef === st.uid))) {
      edges.push({ id: `e:${id}>${PACKING_NODE_ID}`, source: id, target: PACKING_NODE_ID })
    }
  }
  return { nodes, edges, boxes }
}
