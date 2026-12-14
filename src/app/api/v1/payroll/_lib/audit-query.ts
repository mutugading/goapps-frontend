// Query validation for the audit log read BFF route (T158, D-104 (3)). Mirrors the audit.proto field rules so a bad
// query is answered with 400 before any gRPC call. Built on the GL helpers (T128/T135).

import { firstError, intInRange, maxLen, pageParams } from "./gl-query"
import { qStr } from "./proxy"

export const AUDIT_MAX_COMPANY_ID = 32767
/** RFC 3339 timestamp with offset, like the proto `pattern`; empty = no bound. */
const TS_RE = /^(|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))$/

function timestamp(sp: URLSearchParams, key: "from" | "to") {
  // A literal "+" in an offset arrives as a space when the caller did not encode it: restore it.
  const value = qStr(sp, key).trim().replace(/ (\d{2}:\d{2})$/, "+$1")
  return TS_RE.test(value) ? { value, error: null } : { value, error: `${key} must be an RFC 3339 timestamp` }
}

/** Validated ListAuditLogs query (company_id required), or the first error message. */
export function parseAuditLogsQuery(sp: URLSearchParams) {
  const company = intInRange(sp, "companyId", "company_id", 1, AUDIT_MAX_COMPANY_ID)
  const division = maxLen(sp, "division", undefined, 30)
  const entity = maxLen(sp, "entity", undefined, 40)
  const entityKey = maxLen(sp, "entityKey", "entity_key", 200)
  const action = maxLen(sp, "action", undefined, 40)
  const actor = maxLen(sp, "actor", undefined, 64)
  const from = timestamp(sp, "from")
  const to = timestamp(sp, "to")
  const page = pageParams(sp)
  return {
    error: firstError(company.error, division.error, entity.error, entityKey.error, action.error, actor.error, from.error, to.error, page.error),
    request: {
      companyId: company.value,
      division: division.value.trim(),
      entity: entity.value.trim(),
      entityKey: entityKey.value.trim(),
      action: action.value.trim(),
      actor: actor.value.trim(),
      from: from.value,
      to: to.value,
      limit: page.limit,
      cursor: page.cursor,
    },
  }
}
