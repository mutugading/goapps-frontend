import { NextResponse } from "next/server"
import { isUatCommitAllowed } from "@/lib/payroll/uat"

// The answer depends on runtime env vars: never prerender or cache it.
export const dynamic = "force-dynamic"

/**
 * GET /api/v1/payroll/runs/capabilities → { commitAllowed } (T235, D-129 (3)).
 * Tells the dry run dialog whether to offer "Commit (UAT)". Only a UI hint: POST runs checks the same switch again and the
 * backend still requires payroll.run.salary.commit.
 */
export async function GET() {
  return NextResponse.json({ commitAllowed: isUatCommitAllowed() }, { headers: { "Cache-Control": "no-store" } })
}
