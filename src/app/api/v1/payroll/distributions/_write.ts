// Write-body helpers of the distribution mutation routes (T225, D-123). Mirror the CreateDistribution/Cancel/Retry/
// Resend request rules (reason 5..500) so a bad request is answered with 400 before any gRPC call. The read helpers
// stay in `../_lib/distribution-query`. `_write.ts` is not a route (Next.js only serves `route.ts`).

export { bBool, bInt, bStr, firstError, readBody } from "../_lib/distribution-query"

export const DIST_REASON_MIN = 5
export const DIST_REASON_MAX = 500
export const DIST_IDEMPOTENCY_KEY_MAX = 128

/**
 * Idempotency-Key header (D-19, D-123 (4)), trimmed. `required` (CreateDistribution) turns a missing key into an
 * error; the backend interceptor replays a stored result for the same user + key within 24 hours.
 */
export function idempotencyKey(request: Request, required: boolean): { value: string; error: string | null } {
  const value = (request.headers.get("idempotency-key") ?? "").trim()
  if (value === "") return { value, error: required ? "Idempotency-Key header is required" : null }
  if (value.length > DIST_IDEMPOTENCY_KEY_MAX) return { value, error: `Idempotency-Key must be at most ${DIST_IDEMPOTENCY_KEY_MAX} characters` }
  return { value, error: null }
}
