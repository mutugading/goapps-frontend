// Query/body validation shared by the distribution BFF routes (T141, D-99). Mirrors the distribution.proto field
// rules so a bad request is answered with 400 before any gRPC call. Built on the GL helpers (T128/T135).

import { firstError, intInRange, maxLen, oneOf, pageParams } from "./gl-query"

export { bBool, bInt, bStr, firstError, intInRange, maxLen, oneOf, pageParams, readBody } from "./gl-query"

export const DIST_MAX_COMPANY_ID = 32767
export const DIST_MAX_YYMM = 999912
export const DIST_MIN_PRECHECK_YYMM = 190001

export const DIST_BATCH_STATUSES = ["", "DRAFT", "RUNNING", "DONE", "CANCELLED", "SUPERSEDED"] as const
export const DIST_ITEM_STATUSES = [
  "", "PENDING", "RENDERED", "QUEUED", "SENDING", "SENT", "FAILED", "FAILED_FINAL", "BOUNCED",
  "BLOCKED_NO_EMAIL", "BLOCKED_NO_PASSWORD", "EXCLUDED",
] as const

/** Validated ListDistributionBatches query, or the first error message. */
export function parseBatchListQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, DIST_MAX_COMPANY_ID)
  const yymm = intInRange(sp, "yymm", "yymm", 0, DIST_MAX_YYMM)
  const division = maxLen(sp, "division", undefined, 30)
  const docType = maxLen(sp, "docType", "doc_type", 15)
  const status = oneOf(sp, "status", undefined, DIST_BATCH_STATUSES)
  const page = pageParams(sp)
  const error = firstError(company.error, yymm.error, division.error, docType.error, status.error, page.error)
  return {
    error,
    request: {
      companyId: company.value,
      division: division.value.trim(),
      docType: docType.value.trim(),
      yymm: yymm.value,
      status: status.value,
      limit: page.limit,
      cursor: page.cursor,
    },
  }
}

/** Validated ListDistributionItems query (status filter + page), or the first error message. */
export function parseItemListQuery(sp: URLSearchParams) {
  const status = oneOf(sp, "status", undefined, DIST_ITEM_STATUSES)
  const page = pageParams(sp)
  return { error: firstError(status.error, page.error), status: status.value, limit: page.limit, cursor: page.cursor }
}
