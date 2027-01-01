// Query validation shared by the rule set + attendance snapshot/compare read BFF routes (T151, D-103). Mirrors the
// ruleset.proto / attendance.proto field rules so a bad query is answered with 400 before any gRPC call. Built on the
// GL helpers (T128/T135); same style as distribution-query.ts.

import { firstError, intInRange, maxLen, oneOf, pageParams } from "./gl-query"

export { firstError, intInRange, maxLen, oneOf, pageParams } from "./gl-query"

export const ATT_MAX_COMPANY_ID = 32767
export const ATT_MAX_YYMM = 999912
export const ATT_MIN_COMPARE_YYMM = 190001
export const ATT_KINDS = ["", "REKAP", "ADD", "SCH"] as const

/** company_id is required (1..32767): absent/0 is an error, like the proto `gt: 0`. */
function companyParam(sp: URLSearchParams) {
  return intInRange(sp, "companyId", "company_id", 1, ATT_MAX_COMPANY_ID)
}

/** Validated ListRuleSets query, or the first error message. */
export function parseRuleSetListQuery(sp: URLSearchParams) {
  const company = companyParam(sp)
  return { error: firstError(company.error), request: { companyId: company.value } }
}

/** Validated GetRuleSet query (company_id required, division optional); the id comes from the path. */
export function parseRuleSetGetQuery(sp: URLSearchParams) {
  const company = companyParam(sp)
  const division = maxLen(sp, "division", undefined, 30)
  return {
    error: firstError(company.error, division.error),
    request: { companyId: company.value, division: division.value.trim() },
  }
}

/** Validated ListAttSnapshots query, or the first error message. */
export function parseSnapshotListQuery(sp: URLSearchParams) {
  const company = companyParam(sp)
  const division = maxLen(sp, "division", undefined, 30)
  const yymm = intInRange(sp, "yymm", "yymm", 0, ATT_MAX_YYMM)
  const page = pageParams(sp)
  return {
    error: firstError(company.error, division.error, yymm.error, page.error),
    request: {
      companyId: company.value,
      division: division.value.trim(),
      yymm: yymm.value,
      limit: page.limit,
      cursor: page.cursor,
    },
  }
}

/** Validated ListAttSnapshotRows query (kind, nik, page); the snapshot id comes from the path. */
export function parseSnapshotRowsQuery(sp: URLSearchParams) {
  const kind = oneOf(sp, "kind", undefined, ATT_KINDS)
  const nik = maxLen(sp, "nik", undefined, 15)
  const page = pageParams(sp)
  return {
    error: firstError(kind.error, nik.error, page.error),
    request: { kind: kind.value, nik: nik.value.trim(), limit: page.limit, cursor: page.cursor },
  }
}

/** Validated CompareAttendance query: company, period (YYMM) and division are all required. */
export function parseCompareQuery(sp: URLSearchParams) {
  const company = companyParam(sp)
  const yymm = intInRange(sp, "yymm", "yymm", ATT_MIN_COMPARE_YYMM, ATT_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const divisionValue = division.value.trim()
  const divisionError = division.error ?? (divisionValue === "" ? "division is required" : null)
  return {
    error: firstError(company.error, yymm.error, divisionError),
    request: { companyId: company.value, yymm: yymm.value, division: divisionValue },
  }
}
