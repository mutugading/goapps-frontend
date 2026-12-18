// Static (non-interactive) flow chart for the KYP print page (K009): inline SVG drawn from the same graph and
// layout as the K008 chart (buildKypFlow / resolveFlowPositions), so saved node positions carry over.
// No React hooks and no browser APIs: it renders the same on the server, in a test and on paper.

import { buildKypFlow } from "../flow/kyp-flow-graph"
import { materialNodeId } from "../flow/kyp-flow-layout"
import type { KypEditorState } from "@/types/finance/kyp"
import type { KypMaterialType, KypProcessType } from "@/types/generated/finance/v1/kyp_master"

const PAD = 36
const FONT = 10
const CHAR_W = 5.6

/** Greedy word wrap to at most `lines` lines of `max` characters; the last line ends with "…" when text is cut. */
export function wrapText(text: string, max: number, lines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const out: string[] = []
  let cur = ""
  let i = 0
  for (; i < words.length; i++) {
    const w = words[i]
    const next = cur ? `${cur} ${w}` : w
    if (next.length <= max || !cur) {
      cur = next
      continue
    }
    out.push(cur)
    cur = w
    if (out.length === lines) break
  }
  if (out.length < lines && cur) {
    out.push(cur)
    i = words.length
  }
  const cut = out.slice(0, lines).map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l))
  if (i < words.length && cut.length > 0) {
    const last = cut[cut.length - 1]
    cut[cut.length - 1] = last.length >= max ? `${last.slice(0, max - 1)}…` : `${last}…`
  }
  return cut
}

export interface KypPrintFlowProps {
  state: Pick<KypEditorState, "materials" | "steps" | "packing">
  materialTypes: Pick<KypMaterialType, "code" | "name">[]
  processTypes: Pick<KypProcessType, "code" | "name">[]
  serverNames?: Map<string, string>
}

export function KypPrintFlow({ state, materialTypes, processTypes, serverNames }: KypPrintFlowProps) {
  const flow = buildKypFlow(state, {
    materialTypes: materialTypes as KypMaterialType[],
    processTypes: processTypes as KypProcessType[],
    serverNames,
  })
  // Material nodes read like the legacy sheet ("RM-1 BASE POY" over the rest of the name); the K008 tag/title is the fallback.
  const matByNode = new Map(state.materials.map((m) => [materialNodeId(m.refKey), m]))
  const box = new Map(flow.nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, w: n.width, h: n.height }]))
  const minX = Math.min(...flow.nodes.map((n) => n.position.x)) - PAD
  const minY = Math.min(...flow.nodes.map((n) => n.position.y)) - PAD
  const maxX = Math.max(...flow.nodes.map((n) => n.position.x + n.width)) + PAD
  const maxY = Math.max(...flow.nodes.map((n) => n.position.y + n.height)) + PAD
  const w = maxX - minX
  const h = maxY - minY

  return (
    <svg viewBox={`${minX} ${minY} ${w} ${h}`} role="img" aria-label="Flow chart process" data-testid="kyp-print-flow"
      xmlns="http://www.w3.org/2000/svg" fontSize={FONT}>
      <defs>
        <marker id="kyp-print-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#000" />
        </marker>
      </defs>
      {flow.edges.map((e) => {
        const s = box.get(e.source)
        const t = box.get(e.target)
        if (!s || !t) return null
        const x1 = s.x + s.w
        const y1 = s.y + s.h / 2
        const x2 = t.x
        const y2 = t.y + t.h / 2
        const dx = Math.max(30, Math.abs(x2 - x1) / 2)
        // Label sits on the middle of the curve.
        const u = 0.5
        const k = 1 - u
        const lx = k ** 3 * x1 + 3 * k * k * u * (x1 + dx) + 3 * k * u * u * (x2 - dx) + u ** 3 * x2
        const ly = k ** 3 * y1 + 3 * k * k * u * y1 + 3 * k * u * u * y2 + u ** 3 * y2
        return (
          <g key={e.id} data-testid="kyp-print-edge">
            <path d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`} fill="none" stroke="#000" strokeWidth={1.6}
              markerEnd="url(#kyp-print-arrow)" />
            {e.label && (
              <g>
                <rect x={lx - e.label.length * 3.4 - 3} y={ly - 8} width={e.label.length * 6.8 + 6} height={14} fill="#fff" />
                <text x={lx} y={ly + 3} textAnchor="middle" fontWeight={700} fontSize={12} fill="#d00000">{e.label}</text>
              </g>
            )}
          </g>
        )
      })}
      {flow.nodes.map((n) => {
        const d = n.data
        const max = Math.floor((n.width - 16) / CHAR_W)
        const isStep = d.kind === "step"
        const mat = matByNode.get(n.id)
        const typeLabel = mat ? (materialTypes.find((t) => t.code === mat.materialTypeCode)?.name || mat.materialTypeCode.replaceAll("_", " ")) : ""
        const head = isStep ? d.title.toUpperCase() : mat ? `RM-${mat.groupNo} ${typeLabel}` : d.tag
        const rest = mat && d.title.toUpperCase().startsWith(typeLabel.toUpperCase()) ? d.title.slice(typeLabel.length).trim() : d.title
        // Process: the narrative lines (TOP : x / + / BOTTOM : y / FINAL-..) then the output text, one line each (K017).
        const body = isStep ? [...(d.lines ?? []).map((l) => wrapText(l, max, 1)[0] ?? ""), ...wrapText(d.detail, max, 1)] : [...wrapText(rest, max, 2), ...wrapText(d.detail, max, 1)]
        const lines = [head, ...body]
        const cx = n.position.x + n.width / 2
        const top = n.position.y + n.height / 2 - (lines.length * 12) / 2 + 9
        return (
          <g key={n.id} data-testid={`kyp-print-node-${d.kind}`}>
            <rect x={n.position.x} y={n.position.y} width={n.width} height={n.height} rx={isStep ? 12 : 8} fill="#fff" stroke="#000"
              strokeWidth={1.4} />
            {lines.map((l, i) => (
              <text key={i} x={cx} y={top + i * 12} textAnchor="middle" fontWeight={i === 0 ? 700 : 400} fontSize={i === 0 ? 10.5 : FONT}>{l}</text>
            ))}
            {isStep && (
              <g data-testid="kyp-print-step-tag">
                <circle cx={cx} cy={n.position.y - 13} r={10} fill="#fff" stroke="#d00000" strokeWidth={1.2} />
                <text x={cx} y={n.position.y - 9.5} textAnchor="middle" fontSize={d.tag.length > 2 ? 8 : 10}>{d.tag}</text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}
