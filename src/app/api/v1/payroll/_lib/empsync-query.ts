// Query validation for the employee sync history read BFF routes (T189, D-112 (1)). Mirrors empsync.proto field rules so a bad
// query is answered with 400 before any gRPC call. Built on the GL helpers (T128/T135).

import { firstError, intInRange, maxLen, pageParams } from "./gl-query"

export const EMPSYNC_MAX_COMPANY_ID = 32767

/** Validated ListEmployeeSyncRuns query (company_id required), or the first error message. */
export function parseSyncRunsQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, EMPSYNC_MAX_COMPANY_ID)
  const page = pageParams(sp)
  return {
    error: firstError(company.error, page.error),
    request: { companyId: company.value, limit: page.limit, cursor: page.cursor },
  }
}

/** Validated GetEmployeeSyncRun query for run `id` (company_id required, empty category = all), or the first error message. */
export function parseSyncRunQuery(id: number, sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, EMPSYNC_MAX_COMPANY_ID)
  const category = maxLen(sp, "category", undefined, 40)
  const page = pageParams(sp)
  return {
    error: firstError(company.error, category.error, page.error),
    request: { id, companyId: company.value, category: category.value.trim(), limit: page.limit, cursor: page.cursor },
  }
}
