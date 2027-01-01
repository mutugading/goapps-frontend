// Query validation for the PPh subsidy read BFF routes (T158, D-104 (4)). Mirrors the subsidy.proto field rules so a
// bad query is answered with 400 before any gRPC call. Built on the GL helpers (T128/T135).

import { firstError, intInRange, maxLen, oneOf, pageParams } from "./gl-query"

export const SUBSIDY_MAX_COMPANY_ID = 32767
export const SUBSIDY_MAX_YYMM = 999912
export const SUBSIDY_MIN_OVERRIDE_YYMM = 190001
export const SUBSIDY_STATUSES = ["", "DRAFT", "PENDING_APPROVAL", "ACTIVE", "RETIRED"] as const
export const SUBSIDY_APPLIES_TO = ["", "SALARY", "THR", "BONUS"] as const

/** Validated ListSubsidyRules query (company required; status, applies_to, yymm optional filters). */
export function parseSubsidyRulesQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, SUBSIDY_MAX_COMPANY_ID)
  const status = oneOf(sp, "status", undefined, SUBSIDY_STATUSES)
  const appliesTo = oneOf(sp, "appliesTo", "applies_to", SUBSIDY_APPLIES_TO)
  const yymm = intInRange(sp, "yymm", "yymm", 0, SUBSIDY_MAX_YYMM)
  return {
    error: firstError(company.error, status.error, appliesTo.error, yymm.error),
    request: { companyId: company.value, status: status.value, appliesTo: appliesTo.value, yymm: yymm.value },
  }
}

/** Validated ListSubsidyOverrides query: company and period (YYMM) required, division and NIK optional. */
export function parseSubsidyOverridesQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, SUBSIDY_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", SUBSIDY_MIN_OVERRIDE_YYMM, SUBSIDY_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const nik = maxLen(sp, "nik", undefined, 15)
  const page = pageParams(sp)
  return {
    error: firstError(company.error, yymm.error, division.error, nik.error, page.error),
    request: {
      companyId: company.value,
      yymm: yymm.value,
      division: division.value.trim(),
      nik: nik.value.trim(),
      limit: page.limit,
      cursor: page.cursor,
    },
  }
}
