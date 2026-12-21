import { NextRequest } from "next/server"
import { RunMode } from "@/types/generated/payroll/v1/run"
import { badRequest, payrollProxy, qInt, qStr } from "../_lib/proxy"
import { isUatCommitAllowed } from "@/lib/payroll/uat"
import { isRunRequestId } from "./_lib/request-id"

// GET /api/v1/payroll/runs?yymm=&division=
export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams
  return payrollProxy(request, "Failed to list payroll runs", (c, m) =>
    c.listRuns({ yymm: qInt(sp, "yymm", 0), division: qStr(sp, "division") }, m)
  )
}

const MAX_NIK = 500
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Requested run mode: "dry" (default) or "commit"; anything else is invalid (undefined). */
function parseMode(v: unknown): "dry" | "commit" | undefined {
  if (v === undefined || v === null || v === "") return "dry"
  if (v === "dry" || v === "RUN_MODE_DRY" || v === RunMode.RUN_MODE_DRY) return "dry"
  if (v === "commit" || v === "RUN_MODE_COMMIT" || v === RunMode.RUN_MODE_COMMIT) return "commit"
  return undefined
}

/**
 * POST /api/v1/payroll/runs  body: { yymm, division, nik?: string[], requestId?: uuid, mode?, companyId?, processDate? }
 * (T031b, D-71 (1)(2); requestId = D-122 (2); commit = T235, D-129 (3)).
 * Dry run (default): the BFF forces companyId=0 and processDate="" (backend derives the company from the caller scope, D-71 (3)).
 * mode=commit is accepted only when `isUatCommitAllowed()` (PAYROLL_UAT_ALLOW_COMMIT + PAYROLL_UAT_ENV, never in infra
 * manifests); otherwise 400 like any other mode. A commit needs companyId > 0, processDate YYYY-MM-DD and no NIK list;
 * the backend still requires payroll.run.salary.commit.
 * requestId lets the client cancel (POST runs/cancel) or watch (GET runs/progress) this run; a cancelled run is
 * answered with base.statusCode 499 (relayed as HTTP 499, D-122 (3)).
 */
export async function POST(request: NextRequest) {
  let body: {
    yymm?: unknown; division?: unknown; nik?: unknown; requestId?: unknown; mode?: unknown; companyId?: unknown; processDate?: unknown
  }
  try {
    body = await request.json()
  } catch {
    return badRequest("Invalid JSON body")
  }
  const mode = parseMode(body?.mode)
  if (mode === undefined) return badRequest("mode must be dry")
  if (mode === "commit" && !isUatCommitAllowed()) return badRequest("mode must be dry (commit from the UI is disabled)")
  const yymm = Number(body?.yymm)
  const division = typeof body?.division === "string" ? body.division.trim() : ""
  if (!Number.isInteger(yymm) || yymm < 190001 || yymm > 999912) return badRequest("yymm must be YYYYMM")
  if (!division) return badRequest("division is required")
  let nik: string[] = []
  if (body?.nik !== undefined && body.nik !== null) {
    if (!Array.isArray(body.nik) || body.nik.some((n) => typeof n !== "string")) {
      return badRequest("nik must be an array of strings")
    }
    nik = (body.nik as string[]).map((n) => n.trim()).filter(Boolean)
    if (nik.length > MAX_NIK) return badRequest(`nik allows at most ${MAX_NIK} items`)
  }
  let requestId = ""
  if (body?.requestId !== undefined && body.requestId !== null && body.requestId !== "") {
    if (!isRunRequestId(body.requestId)) return badRequest("requestId must be a UUID")
    requestId = body.requestId
  }
  if (mode === "commit") {
    const companyId = Number(body?.companyId)
    if (!Number.isInteger(companyId) || companyId <= 0 || companyId > 32767) return badRequest("companyId is required to commit")
    const processDate = typeof body?.processDate === "string" ? body.processDate.trim() : ""
    if (!DATE_RE.test(processDate)) return badRequest("processDate must be YYYY-MM-DD to commit")
    if (nik.length > 0) return badRequest("commit per NIK is not supported; leave the NIK list empty")
    return payrollProxy(request, "Failed to commit payroll run", (c, m) =>
      c.createRun({ yymm, division, companyId, processDate, mode: RunMode.RUN_MODE_COMMIT, nik: [], requestId }, m)
    )
  }
  return payrollProxy(request, "Failed to run payroll dry run", (c, m) =>
    c.createRun({ yymm, division, companyId: 0, processDate: "", mode: RunMode.RUN_MODE_DRY, nik, requestId }, m)
  )
}
