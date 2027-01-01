// Query validation shared by the GL read BFF routes (T128, D-97). Mirrors the gl.proto field rules so a bad
// query is answered with 400 before any gRPC call. Returns an error message, or null when valid.

import { qStr } from "./proxy"

export const GL_MAX_LIMIT = 200
export const GL_MAX_COMPANY_ID = 32767
export const GL_MAX_YYMM = 999912

const DATE_RE = /^(|\d{4}-\d{2}-\d{2})$/
const CCY_RE = /^(|[A-Z]{3})$/

/** Integer search param within [min, max]; absent/empty = 0, a non-numeric value is an error (never silently 0). */
export function intInRange(sp: URLSearchParams, camel: string, snake: string, min: number, max: number): { value: number; error: string | null } {
  const raw = sp.get(camel) || sp.get(snake) || ""
  const value = raw === "" ? 0 : Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) {
    return { value, error: `${camel} must be an integer between ${min} and ${max}` }
  }
  return { value, error: null }
}

/** String search param that must be one of `allowed` (empty string included by the caller). */
export function oneOf(sp: URLSearchParams, camel: string, snake: string | undefined, allowed: readonly string[]): { value: string; error: string | null } {
  const value = qStr(sp, camel, snake)
  return allowed.includes(value) ? { value, error: null } : { value, error: `${camel} must be one of: ${allowed.filter(Boolean).join(", ")}` }
}

export function maxLen(sp: URLSearchParams, camel: string, snake: string | undefined, max: number): { value: string; error: string | null } {
  const value = qStr(sp, camel, snake)
  return value.length > max ? { value, error: `${camel} must be at most ${max} characters` } : { value, error: null }
}

export function matches(sp: URLSearchParams, camel: string, snake: string | undefined, re: "date" | "ccy"): { value: string; error: string | null } {
  const value = qStr(sp, camel, snake)
  const ok = (re === "date" ? DATE_RE : CCY_RE).test(value)
  return ok ? { value, error: null } : { value, error: re === "date" ? `${camel} must be YYYY-MM-DD` : `${camel} must be a 3-letter uppercase currency code` }
}

/** limit (0 = default 50, max 200) and cursor (max 100 chars), common to every GL list. */
export function pageParams(sp: URLSearchParams): { limit: number; cursor: string; error: string | null } {
  const l = intInRange(sp, "limit", "limit", 0, GL_MAX_LIMIT)
  const c = maxLen(sp, "cursor", undefined, 100)
  return { limit: l.value, cursor: c.value, error: l.error ?? c.error }
}

/** First non-null error among the checks, or null. */
export function firstError(...errors: Array<string | null>): string | null {
  return errors.find((e) => e !== null) ?? null
}

// ---- Write bodies (T135, D-98): JSON body fields mirror the gl.proto write requests (camelCase). Every helper
// returns { value, error } like the query helpers above; a wrong JSON type is an error, never coerced. ----

export type Body = Record<string, unknown>

/** Parse a JSON object body; anything else (array, null, invalid JSON) becomes an empty object. */
export async function readBody(request: Request): Promise<Body> {
  const b: unknown = await request.json().catch(() => ({}))
  return b !== null && typeof b === "object" && !Array.isArray(b) ? (b as Body) : {}
}

type Checked<T> = { value: T; error: string | null }

/** Required/optional string field. Trimmed; absent = "". `min` 1 = required. */
export function bStr(b: Body, key: string, min: number, max: number, allowed?: readonly string[]): Checked<string> {
  const raw = b[key]
  if (raw !== undefined && raw !== null && typeof raw !== "string") return { value: "", error: `${key} must be a string` }
  const value = (raw ?? "").toString().trim()
  if (value.length < min) return { value, error: min === 1 ? `${key} is required` : `${key} must be at least ${min} characters` }
  if (value.length > max) return { value, error: `${key} must be at most ${max} characters` }
  if (allowed && !allowed.includes(value)) return { value, error: `${key} must be one of: ${allowed.join(", ")}` }
  return { value, error: null }
}

/** Integer field within [min, max]; absent = 0 (validated against min like any value). */
export function bInt(b: Body, key: string, min: number, max: number): Checked<number> {
  const raw = b[key]
  const value = raw === undefined || raw === null ? 0 : raw
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    return { value: 0, error: `${key} must be an integer between ${min} and ${max}` }
  }
  return { value, error: null }
}

/** Optional boolean field; absent = false. */
export function bBool(b: Body, key: string): Checked<boolean> {
  const raw = b[key]
  if (raw === undefined || raw === null) return { value: false, error: null }
  return typeof raw === "boolean" ? { value: raw, error: null } : { value: false, error: `${key} must be a boolean` }
}

/** String field that must match `re` (e.g. a date or a decimal). Numbers are rejected: money/rates stay strings. */
export function bPattern(b: Body, key: string, re: RegExp, message: string): Checked<string> {
  const raw = b[key]
  if (typeof raw !== "string") return { value: "", error: `${key} must be a string` }
  const value = raw.trim()
  return re.test(value) ? { value, error: null } : { value, error: `${key} ${message}` }
}

/** gl.proto UpsertFxRateRequest.rate: at most 12 integer and 12 fraction digits (numeric(24,12)). */
export const FX_RATE_RE = /^\d{1,12}(\.\d{1,12})?$/
export const GL_JOURNAL_TYPES = ["GAJI", "THR", "BONUS"] as const
export const GL_LINE_KINDS = ["COMPONENT", "EMPLOYEE_BALANCE", "LOAN_PRINCIPAL", "LOAN_INTEREST", "PAYABLE"] as const
/** Line kinds a GL setup change can carry (pyr_gl_setup_change, T256). */
export const GL_CHANGE_LINE_KINDS = ["COMPONENT", "PAYABLE"] as const
export const GL_CHANGE_STATUSES = ["", "PENDING", "APPLIED", "REJECTED"] as const
export const GL_REASON_MAX = 500
export const GL_DRCR = ["D", "C"] as const
export const GL_RATE_TYPES_W = ["TAX", "BOOK", "PAY"] as const
export const GL_MIN_YYMM = 200001
export const GL_MAX_WRITE_YYMM = 209912
