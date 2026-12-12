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
