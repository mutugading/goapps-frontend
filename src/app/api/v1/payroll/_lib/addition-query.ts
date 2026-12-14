// Query validation for the addition read BFF route (T158, D-104 (5)). Mirrors the addition.proto field rules so a bad
// query is answered with 400 before any gRPC call. Built on the GL helpers (T128/T135).

import { firstError, intInRange, maxLen, oneOf, pageParams } from "./gl-query"

export const ADDITION_MAX_COMPANY_ID = 32767
export const ADDITION_MAX_YYMM = 999912
export const ADDITION_MIN_YYMM = 190001
export const ADDITION_TYPES = ["", "T", "P"] as const
export const ADDITION_SOURCES = ["", "MANUAL", "UPLOAD", "LOAN", "MIGRASI"] as const

/** Validated ListAdditions query: company, period (YYMM) and division are all required. */
export function parseAdditionsQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, ADDITION_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", ADDITION_MIN_YYMM, ADDITION_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const divisionValue = division.value.trim()
  const divisionError = division.error ?? (divisionValue === "" ? "division is required" : null)
  const nik = maxLen(sp, "nik", undefined, 15)
  const type = oneOf(sp, "type", undefined, ADDITION_TYPES)
  const componentId = intInRange(sp, "componentId", "component_id", 0, 2147483647)
  const source = oneOf(sp, "source", undefined, ADDITION_SOURCES)
  const page = pageParams(sp)
  return {
    error: firstError(company.error, yymm.error, divisionError, nik.error, type.error, componentId.error, source.error, page.error),
    request: {
      companyId: company.value,
      yymm: yymm.value,
      division: divisionValue,
      nik: nik.value.trim(),
      type: type.value,
      componentId: componentId.value,
      source: source.value,
      limit: page.limit,
      cursor: page.cursor,
    },
  }
}
