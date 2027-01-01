// T235 (D-129 (3)): commit run from the UI only behind the UAT switch (PAYROLL_UAT_ALLOW_COMMIT + PAYROLL_UAT_ENV).
// BFF: switch off / production / no company → 400 without gRPC; switch on → RUN_MODE_COMMIT forwarded. Capabilities route.
// Dialog: no "Commit (UAT)" option when commitAllowed is false; with it, commit needs company + pay date and a confirmation.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { NextRequest } from "next/server"

import { RunMode } from "@/types/generated/payroll/v1/run"

const createRun = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ createRun }) }
})

// ---------------------------------------------------------------- dialog mocks
const dryAsync = vi.fn()
const commitAsync = vi.fn()
let commitAllowed = false
const toastError = vi.fn()
const toastSuccess = vi.fn()

vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) } }))
vi.mock("@/hooks/payroll", () => ({
  useDryRunPayroll: () => ({ mutateAsync: dryAsync, isPending: false, data: undefined }),
  useCancelRun: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRunProgress: () => null,
  isRunCancelledError: () => false,
}))
vi.mock("@/hooks/payroll/use-payroll-run", () => ({
  useCommitRunPayroll: () => ({ mutateAsync: commitAsync, isPending: false, data: undefined }),
  useRunCapabilities: () => ({ commitAllowed }),
}))
vi.mock("@/hooks/payroll/use-payroll-master", () => ({
  usePayrollCompanies: () => ({ data: [{ companyId: 3, code: "MGT", name: "Mutu Gading Tekstil" }] }),
}))

import { POST as createRunRoute } from "@/app/api/v1/payroll/runs/route"
import { GET as capabilitiesRoute } from "@/app/api/v1/payroll/runs/capabilities/route"
import { isUatCommitAllowed } from "@/lib/payroll/uat"
import { DryRunDialog } from "@/components/payroll/dry-run-dialog"

const BASE = "http://localhost:3000/api/v1/payroll"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const post = (body: unknown) =>
  createRunRoute(
    new NextRequest(`${BASE}/runs`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } })
  )
const COMMIT = { yymm: 202701, division: "SOLO", mode: "commit", companyId: 3, processDate: "2027-01-25" }

const setEnv = (allow?: string, env?: string) => {
  vi.stubEnv("PAYROLL_UAT_ALLOW_COMMIT", allow ?? "")
  vi.stubEnv("PAYROLL_UAT_ENV", env ?? "")
}

beforeEach(() => {
  vi.clearAllMocks()
  commitAllowed = false
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => vi.unstubAllEnvs())

describe("isUatCommitAllowed", () => {
  it("needs the flag true and a non-production env", () => {
    expect(isUatCommitAllowed({})).toBe(false)
    expect(isUatCommitAllowed({ PAYROLL_UAT_ALLOW_COMMIT: "true" })).toBe(false)
    expect(isUatCommitAllowed({ PAYROLL_UAT_ALLOW_COMMIT: "true", PAYROLL_UAT_ENV: "production" })).toBe(false)
    expect(isUatCommitAllowed({ PAYROLL_UAT_ALLOW_COMMIT: "1", PAYROLL_UAT_ENV: "local" })).toBe(false)
    expect(isUatCommitAllowed({ PAYROLL_UAT_ALLOW_COMMIT: "false", PAYROLL_UAT_ENV: "local" })).toBe(false)
    for (const env of ["development", "local", "staging", " Local "]) {
      expect(isUatCommitAllowed({ PAYROLL_UAT_ALLOW_COMMIT: "true", PAYROLL_UAT_ENV: env })).toBe(true)
    }
  })
})

describe("POST /runs mode=commit (UAT switch)", () => {
  it("flag off → 400, gRPC not called", async () => {
    setEnv()
    expect((await post(COMMIT)).status).toBe(400)
    setEnv("false", "local")
    expect((await post({ ...COMMIT, mode: "RUN_MODE_COMMIT" })).status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
  })

  it("env production (or empty) → 400 even with the flag on", async () => {
    setEnv("true", "production")
    expect((await post(COMMIT)).status).toBe(400)
    setEnv("true", "")
    expect((await post(COMMIT)).status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
  })

  it("flag on without company (or bad date / NIK list) → 400", async () => {
    setEnv("true", "local")
    expect((await post({ ...COMMIT, companyId: undefined })).status).toBe(400)
    expect((await post({ ...COMMIT, companyId: 0 })).status).toBe(400)
    expect((await post({ ...COMMIT, companyId: -1 })).status).toBe(400)
    expect((await post({ ...COMMIT, processDate: "" })).status).toBe(400)
    expect((await post({ ...COMMIT, processDate: "25-01-2027" })).status).toBe(400)
    expect((await post({ ...COMMIT, nik: ["1"] })).status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
  })

  it("flag on → RUN_MODE_COMMIT forwarded with company and pay date", async () => {
    setEnv("true", "staging")
    createRun.mockResolvedValue({ base: OK, data: { runId: 41 } })
    const res = await post({ ...COMMIT, requestId: "0b9c1f5e-3c52-4a4e-9a57-2f1d6d8f7a10" })
    expect(res.status).toBe(200)
    expect(createRun.mock.calls[0][0]).toEqual({
      yymm: 202701, division: "SOLO", companyId: 3, processDate: "2027-01-25", mode: RunMode.RUN_MODE_COMMIT, nik: [],
      requestId: "0b9c1f5e-3c52-4a4e-9a57-2f1d6d8f7a10",
    })
  })

  it("dry stays the default and still forces companyId 0 with the flag on", async () => {
    setEnv("true", "local")
    createRun.mockResolvedValue({ base: OK })
    await post({ yymm: 202701, division: "SOLO", companyId: 3, processDate: "2027-01-25" })
    expect(createRun.mock.calls[0][0]).toMatchObject({ mode: RunMode.RUN_MODE_DRY, companyId: 0, processDate: "" })
  })

  it("an unknown mode is 400", async () => {
    setEnv("true", "local")
    expect((await post({ ...COMMIT, mode: "force" })).status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
  })
})

describe("GET /runs/capabilities", () => {
  it("reports commitAllowed from the switch", async () => {
    setEnv()
    expect(await (await capabilitiesRoute()).json()).toEqual({ commitAllowed: false })
    setEnv("true", "production")
    expect(await (await capabilitiesRoute()).json()).toEqual({ commitAllowed: false })
    setEnv("true", "local")
    expect(await (await capabilitiesRoute()).json()).toEqual({ commitAllowed: true })
  })
})

describe("DryRunDialog commit option", () => {
  const open = () => render(<DryRunDialog open onOpenChange={() => {}} />)

  it("has no commit option when commitAllowed is false", () => {
    open()
    expect(screen.queryByLabelText("Mode")).toBeNull()
    expect(screen.queryByText("Commit (UAT)")).toBeNull()
    expect(screen.getByRole("button", { name: "Run Dry Run" })).toBeTruthy()
  })

  it("commits after confirmation with company and pay date", async () => {
    commitAllowed = true
    commitAsync.mockResolvedValue({})
    open()
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "commit" } })
    fireEvent.change(screen.getByLabelText(/Period/), { target: { value: "202701" } })
    expect(screen.queryByLabelText(/NIK list/)).toBeNull()
    const submit = screen.getByRole("button", { name: "Commit Run" }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "3" } })
    fireEvent.change(screen.getByLabelText("Pay date"), { target: { value: "2027-01-25" } })
    fireEvent.click(screen.getByRole("button", { name: "Commit Run" }))
    expect(commitAsync).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole("button", { name: "Yes, commit" }))
    await waitFor(() =>
      expect(commitAsync).toHaveBeenCalledWith({
        yymm: 202701, division: "SOLO", companyId: 3, processDate: "2027-01-25", requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      })
    )
    expect(dryAsync).not.toHaveBeenCalled()
  })

  it("keeps the dry run as the default mode when commit is allowed", async () => {
    commitAllowed = true
    dryAsync.mockResolvedValue({})
    open()
    fireEvent.change(screen.getByLabelText(/Period/), { target: { value: "202701" } })
    fireEvent.click(screen.getByRole("button", { name: "Run Dry Run" }))
    await waitFor(() => expect(dryAsync).toHaveBeenCalled())
    expect(commitAsync).not.toHaveBeenCalled()
  })
})
