// GL export layout rules (T210, D-116 (5)), shared by the BFF route and the editor so both refuse the same input as the
// backend (`GLLayout.ValidateEdit`, T209): exactly the 13 field keys once each, header 1..60 characters, no control
// characters, no leading = + - @ (formula injection in the first row of the CSV/xlsx). Pure module: no React, no I/O.

export const GL_LAYOUT_JOURNAL_TYPE = "GAJI"
export const GL_LAYOUT_MAX_HEADER = 60

/** The 13 fixed field keys in the default (SALARY001) order. */
export const GL_LAYOUT_FIELD_KEYS = ["no", "yymm", "dept", "status", "level", "cost", "main", "sub", "drcr", "desc", "fc", "rate", "lc"] as const

export interface GLLayoutDraftColumn {
  fieldKey: string
  header: string
}

const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/

/** Error of one header (after trimming), or "" when valid. */
export function glLayoutHeaderError(header: string): string {
  const h = header.trim()
  const n = [...h].length
  if (n < 1 || n > GL_LAYOUT_MAX_HEADER) return `Header must be 1 to ${GL_LAYOUT_MAX_HEADER} characters`
  if (CONTROL_RE.test(h)) return "Header must not contain control characters"
  if ("=+-@".includes(h[0])) return "Header must not start with = + - or @"
  return ""
}

/** Per-column header errors (same length as `columns`, "" = ok) and the first layout-level error (keys), if any. */
export function validateGLLayout(columns: readonly GLLayoutDraftColumn[]): { headerErrors: string[]; layoutError: string } {
  const headerErrors = columns.map((c) => glLayoutHeaderError(c.header))
  let layoutError = ""
  if (columns.length !== GL_LAYOUT_FIELD_KEYS.length) {
    layoutError = `Layout must have ${GL_LAYOUT_FIELD_KEYS.length} columns, got ${columns.length}`
  } else {
    const known = new Set<string>(GL_LAYOUT_FIELD_KEYS)
    const seen = new Set<string>()
    for (const [i, c] of columns.entries()) {
      if (!known.has(c.fieldKey)) {
        layoutError = `Column ${i + 1}: unknown field key "${c.fieldKey}"`
        break
      }
      if (seen.has(c.fieldKey)) {
        layoutError = `Column ${i + 1}: duplicate field key "${c.fieldKey}"`
        break
      }
      seen.add(c.fieldKey)
    }
  }
  return { headerErrors, layoutError }
}

/** Moves the column at `index` by `delta` (-1 up, +1 down); out of range returns the same array. */
export function moveGLLayoutColumn<T>(columns: readonly T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta
  const next = [...columns]
  if (index < 0 || index >= next.length || to < 0 || to >= next.length) return next
  ;[next[index], next[to]] = [next[to], next[index]]
  return next
}
