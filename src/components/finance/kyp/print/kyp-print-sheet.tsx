// KYP print sheet (K009, KD-06): one revision laid out like the legacy KYP sheet, for A4 landscape.
// Pure presentational (no hooks, no theme), so the page, the tests and the static preview render identical markup.
// Layout: header + raw materials + processes + final/packing on the left, SR.No and notes on the right,
// the flow chart below. A DRAFT is marked with a watermark and a banner.

import type { ReactNode } from "react"

import {
  KypInputPosition,
  KypRevisionStatus,
  KypSourceType,
  KypTwistDirection,
  kypMaterialName,
  kypStatusCode,
  revisionToEditorState,
  type KypMaterialData,
  type KypRevision,
} from "@/types/finance/kyp"
import type { KypClassification, KypMaterialType, KypProcessType } from "@/types/generated/finance/v1/kyp_master"
import { KypPrintFlow } from "./kyp-print-flow"

export interface KypPrintSheetProps {
  revision: KypRevision
  classifications?: Pick<KypClassification, "code" | "name">[]
  materialTypes?: Pick<KypMaterialType, "code" | "name" | "relevantFields">[]
  processTypes?: Pick<KypProcessType, "code" | "name">[]
  /** Shown in the footer ("Printed ..."); omitted in tests and the preview for stable output. */
  printedAt?: string
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

/** "2026-11-02" -> "2 November 2026" (not locale dependent); anything else is shown as typed. */
export function formatKypDate(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
  if (!m) return d
  const month = MONTHS[Number(m[2]) - 1]
  return month ? `${Number(m[3])} ${month} ${m[1]}` : d
}

const ALL_FIELDS = ["SUITABLE_LINE", "DENIER", "FILAMENT", "LUSTER", "SHADE_NAME", "CROSS_SECTION", "TRIAL_CODE", "ITEM_CODE"]
const COLUMN: Record<string, { head: string; value: (m: KypMaterialData) => string }> = {
  SUITABLE_LINE: { head: "Suitable line", value: (m) => m.suitableLine },
  DENIER: { head: "Denier", value: (m) => (m.denier > 0 ? String(m.denier) : "") },
  FILAMENT: { head: "Filament", value: (m) => (m.filament > 0 ? String(m.filament) : "") },
  LUSTER: { head: "Luster / type of tex", value: (m) => m.luster },
  SHADE_NAME: { head: "Shade name", value: (m) => m.shadeName },
  CROSS_SECTION: { head: "Cross sec.", value: (m) => m.crossSection },
  TRIAL_CODE: { head: "Trial code", value: (m) => m.trialCode },
  ITEM_CODE: { head: "Item code", value: (m) => m.itemCode },
}

interface MaterialRun {
  typeCode: string
  typeLabel: string
  fields: string[]
  rows: KypMaterialData[]
}

/** Materials of one group, split into runs of the same material type (each run is one table, like BASE POY / ATY on the sheet). */
function runsOf(materials: KypMaterialData[], types: KypPrintTypes): MaterialRun[] {
  const runs: MaterialRun[] = []
  for (const m of materials) {
    const last = runs[runs.length - 1]
    if (last && last.typeCode === m.materialTypeCode) {
      last.rows.push(m)
      continue
    }
    const t = types.find((x) => x.code === m.materialTypeCode)
    const known = t?.relevantFields?.length ? t.relevantFields : ALL_FIELDS
    runs.push({
      typeCode: m.materialTypeCode,
      typeLabel: (t?.name || m.materialTypeCode.replaceAll("_", " ")).trim(),
      fields: ALL_FIELDS.filter((f) => known.includes(f)),
      rows: [m],
    })
  }
  return runs
}

type KypPrintTypes = Pick<KypMaterialType, "code" | "name" | "relevantFields">[]

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value ? `: ${value}` : ":"}</dd>
    </>
  )
}

function Bar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`kyp-bar${className ? ` ${className}` : ""}`}>{children}</div>
}

export function KypPrintSheet({ revision: r, classifications = [], materialTypes = [], processTypes = [], printedAt }: KypPrintSheetProps) {
  const h = r.header
  const isDraft = r.status === KypRevisionStatus.KYP_REVISION_STATUS_DRAFT
  const statusCode = kypStatusCode(r.status)
  const names = new Map(r.materials.map((m) => [m.refKey, m.materialDisplayName]))
  const matByKey = new Map(r.materials.map((m) => [m.refKey.toLowerCase(), m]))
  const matName = (key: string) => {
    const m = matByKey.get(key.toLowerCase())
    return m ? names.get(m.refKey) || kypMaterialName(m, materialTypes) : key
  }
  const stepByLabel = new Map(r.steps.map((s) => [s.label.toUpperCase(), s]))
  const classification = h?.classificationName || classifications.find((c) => c.code === h?.classificationCode)?.name || h?.classificationCode || ""

  const groups = [...new Set(r.materials.map((m) => m.groupNo))].sort((a, b) => a - b)
  const materialsOf = (g: number) => r.materials.filter((m) => m.groupNo === g).sort((a, b) => a.sortOrder - b.sortOrder)
  const steps = [...r.steps].sort((a, b) => a.sortOrder - b.sortOrder)
  const kg = r.packing?.packingWeightKg?.trim() ?? ""
  const finalText = r.packing?.finalDescription?.trim() ?? ""

  return (
    <div className="kyp-print-sheet" data-testid="kyp-print-sheet" data-status={statusCode}>
      {isDraft && <div className="kyp-watermark" aria-hidden="true" data-testid="kyp-print-watermark">DRAFT</div>}
      {isDraft && <div className="kyp-draft-banner" data-testid="kyp-print-draft-banner">DRAFT - not released, not valid as a production document</div>}

      <div className="kyp-top">
        <div className="kyp-left">
          <div className="kyp-box">
            <div className="kyp-title">
              <span>KNOW YOUR PRODUCT (KYP)</span>
              <span className={`kyp-rev${isDraft ? " is-draft" : ""}`} data-testid="kyp-print-rev">REV {r.revNo} · {statusCode}</span>
            </div>
            <div className="kyp-head-body">
              <dl className="kyp-kv">
                <Kv label="Product name" value={r.kypName} />
                <Kv label="Classification" value={classification} />
                <Kv label="Development date" value={formatKypDate(h?.developmentDate ?? "")} />
                <Kv label="Product descriptions" value={h?.productDescription ?? ""} />
                <Kv label="Product descriptions display" value={h?.productDescDisplay ?? ""} />
              </dl>
              <div className="kyp-head-right">
                <div className="kyp-name" data-testid="kyp-print-name">{r.kypName}</div>
                <div className="kyp-cust"><u>Customer ref.</u><b data-testid="kyp-print-customer">{h?.customerName ?? ""}</b></div>
              </div>
            </div>
          </div>

          {groups.map((g) => (
            <div className="kyp-rm" key={g} data-testid="kyp-print-rm-group">
              <div className="kyp-vert">{groups.length > 1 ? `Raw material -${g}` : "Raw material"}</div>
              <div className="kyp-rm-types">
                {runsOf(materialsOf(g), materialTypes).map((run, i) => (
                  <div className="kyp-rm-type" key={`${run.typeCode}-${i}`}>
                    <div className="kyp-vert">{run.typeLabel}</div>
                    <table className="kyp-mt">
                      <thead>
                        <tr>
                          <th>Material</th>
                          {run.fields.map((f) => <th key={f}>{COLUMN[f].head}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {run.rows.map((m) => (
                          <tr key={m.refKey} data-testid="kyp-print-material">
                            <td className="kyp-mt-name">{names.get(m.refKey) || kypMaterialName(m, materialTypes)}</td>
                            {run.fields.map((f) => <td key={f}>{COLUMN[f].value(m)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {steps.map((s) => {
            const typeName = s.processTypeName || processTypes.find((p) => p.code === s.processTypeCode)?.name || s.processTypeCode.replaceAll("_", " ")
            const inputs = [...s.inputs].sort((a, b) => a.sortOrder - b.sortOrder)
            const twist = s.twistDirection === KypTwistDirection.KYP_TWIST_DIRECTION_S ? "S" : s.twistDirection === KypTwistDirection.KYP_TWIST_DIRECTION_Z ? "Z" : ""
            const output = s.outputText.trim() || [s.tpm && `TPM ${s.tpm}`, twist && `"${twist}"`].filter(Boolean).join(" ")
            // A lone, plain output of the previous process (one end, no TOP/BOTTOM) is implied by the chain: the legacy sheet leaves it out.
            const implied = inputs.length === 1 && inputs[0].sourceType === KypSourceType.KYP_SOURCE_TYPE_STEP && inputs[0].ends <= 1 &&
              inputs[0].position === KypInputPosition.KYP_INPUT_POSITION_UNSPECIFIED
            const shown = implied ? [] : inputs
            const params = [...s.params].sort((a, b) => a.sortOrder - b.sortOrder)
            return (
              <div className="kyp-step" key={s.label} data-testid="kyp-print-step">
                <Bar>Process - {s.label} : {typeName}</Bar>
                <div className="kyp-step-body">
                  {shown.length > 0 && (
                    <div className="kyp-io">
                      <div>
                        {shown.map((x, i) => {
                          const fromStep = x.sourceType === KypSourceType.KYP_SOURCE_TYPE_STEP
                          const src = fromStep ? stepByLabel.get(x.sourceRef.toUpperCase()) : undefined
                          const text = fromStep ? (src?.outputText.trim() || `Process ${x.sourceRef}`) : matName(x.sourceRef)
                          const pos = x.position === KypInputPosition.KYP_INPUT_POSITION_TOP ? "TOP" : x.position === KypInputPosition.KYP_INPUT_POSITION_BOTTOM ? "BOTTOM" : ""
                          return (
                            <div className="kyp-in" key={i} data-testid="kyp-print-input">
                              <span className="kyp-pos">{pos}</span>
                              <span>{pos ? ": " : ""}{text}</span>
                              <span className="kyp-ends">{x.ends > 1 ? `X${x.ends}` : ""}</span>
                            </div>
                          )
                        })}
                      </div>
                      <div className="kyp-brace" aria-hidden="true" />
                      <div className="kyp-out" data-testid="kyp-print-output">{output}</div>
                    </div>
                  )}
                  {shown.length === 0 && output && <div className="kyp-out" data-testid="kyp-print-output">{output}</div>}
                  {s.machines.length > 0 && (
                    <div className="kyp-machines" data-testid="kyp-print-machines">{s.machines.map((m) => m.machineCode || m.machineName).join(", ")}</div>
                  )}
                  {params.length > 0 && (
                    <dl className="kyp-params" data-testid="kyp-print-params">
                      {params.map((p, i) => (
                        <Kv key={i} label={p.label} value={[p.value, p.unit].filter(Boolean).join(" ")} />
                      ))}
                    </dl>
                  )}
                  {s.notes.trim() && <div className="kyp-step-note">{s.notes}</div>}
                </div>
              </div>
            )
          })}

          <div className="kyp-final" data-testid="kyp-print-final">
            <Bar>Final / packing</Bar>
            <div className="kyp-final-body">
              <span>{finalText ? `FINAL: ${finalText}` : "FINAL"}</span>
              <span>PACKING {kg ? `${kg} KG` : "-"}</span>
            </div>
          </div>
        </div>

        <div className="kyp-right">
          <div className="kyp-sr">
            <div className="kyp-sr-label">SR.No</div>
            <div className="kyp-sr-value" data-testid="kyp-print-srno">{h?.srNo ?? ""}</div>
          </div>
          <div className="kyp-notes">
            <div className="kyp-notes-label">Notes</div>
            <div className="kyp-notes-text" data-testid="kyp-print-notes">{r.notes}</div>
          </div>
        </div>
      </div>

      <div className="kyp-flow">
        <Bar>Flow chart process</Bar>
        <KypPrintFlow state={revisionToEditorState(r)} materialTypes={materialTypes} processTypes={processTypes}
          serverNames={names} />
      </div>

      <div className="kyp-foot">
        <span>{r.kypName} · rev {r.revNo} · {statusCode}{r.releasedAt ? ` · released ${r.releasedAt.slice(0, 10)}${r.releasedBy ? ` by ${r.releasedBy}` : ""}` : ""}</span>
        {printedAt && <span>Printed {printedAt}</span>}
      </div>
    </div>
  )
}
