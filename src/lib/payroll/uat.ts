// UAT-only switch for committing a payroll run from the UI (T235, D-129 (3)). Server-only: read by BFF routes,
// never imported by client components (the env vars are not NEXT_PUBLIC_*, so the browser never sees them).
// Without the switch the BFF keeps D-71: POST /api/v1/payroll/runs is dry only.

/** Environments where the UAT commit switch may be honoured; anything else (including empty) refuses. */
export const UAT_COMMIT_ENVS: readonly string[] = ["development", "local", "staging"]

type Env = Record<string, string | undefined>

/**
 * True only when `PAYROLL_UAT_ALLOW_COMMIT=true` and `PAYROLL_UAT_ENV` is development/local/staging (guard pattern of the
 * dummy period, T028w). Infra manifests never carry these variables, so production stays dry-only.
 */
export function isUatCommitAllowed(env: Env = process.env): boolean {
  if ((env.PAYROLL_UAT_ALLOW_COMMIT ?? "").trim() !== "true") return false
  const target = (env.PAYROLL_UAT_ENV ?? "").trim().toLowerCase()
  return UAT_COMMIT_ENVS.includes(target)
}
