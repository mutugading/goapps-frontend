// T221: dry run progress + cancel (D-122 (1)(4)): request_id, progress bar, "Batal" with confirm, cancelled = message (not red),
// SSE down = fallback without progress, BFF cancel/progress routes, SSE hook and mutation hooks.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"
import { createElement, useState, type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { NextRequest } from "next/server"
import * as grpc from "@grpc/grpc-js"

import { ApiError } from "@/lib/api"
import { RunProgressState } from "@/types/generated/payroll/v1/run"

const UUID = "0b9c1f5e-3c52-4a4e-9a57-2f1d6d8f7a10"

// ---------------------------------------------------------------- dialog
const mutateAsync = vi.fn()
const cancelAsync = vi.fn()
let progressValue: unknown = null
const toastError = vi.fn()
const progressIds: Array<string | null> = []

vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }))
vi.mock("@/hooks/payroll", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/payroll")>()
  return {
    ...actual,
    // Stateful stand-in: isPending is true while the (mocked) mutateAsync promise is unsettled, like react-query.
    useDryRunPayroll: () => {
      const [isPending, setPending] = useState(false)
      return {
        isPending,
        data: undefined,
        mutateAsync: async (vars: unknown) => {
          setPending(true)
          try {
            return await mutateAsync(vars)
          } finally {
            setPending(false)
          }
        },
      }
    },
    useCancelRun: () => ({ mutateAsync: cancelAsync, isPending: false }),
    useRunProgress: (id: string | null) => {
      progressIds.push(id)
      return progressValue
    },
  }
})

import { DryRunDialog } from "@/components/payroll"

const openDialog = () => render(<DryRunDialog open onOpenChange={() => {}} />)

describe("DryRunDialog progress + cancel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    progressIds.length = 0
    progressValue = null
    vi.stubGlobal("crypto", { randomUUID: () => UUID })
  })
  afterEach(() => vi.unstubAllGlobals())

  const fillAndRun = () => {
    fireEvent.change(screen.getByLabelText(/Period/), { target: { value: "202701" } })
    fireEvent.click(screen.getByRole("button", { name: "Run Dry Run" }))
  }

  it("sends a client request_id with the dry run and subscribes to its progress", async () => {
    mutateAsync.mockImplementation(() => new Promise(() => {}))
    openDialog()
    fillAndRun()
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ yymm: 202701, division: "SOLO", nik: [], requestId: UUID }))
    expect(progressIds).toContain(UUID)
  })

  it("shows no progress or cancel button while idle", () => {
    openDialog()
    expect(screen.queryByRole("button", { name: "Batal" })).toBeNull()
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("renders phase and done/total while RUNNING and an indeterminate state before the first event", async () => {
    mutateAsync.mockImplementation(() => new Promise(() => {}))
    const { unmount } = openDialog()
    fillAndRun()
    await waitFor(() => expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy())
    // SSE down / not started: fallback, no numbers
    expect(screen.getByText(/Running\.\.\./)).toBeTruthy()
    expect(screen.queryByText(/\/\d+ \(/)).toBeNull()
    unmount()

    progressValue = { requestId: UUID, phase: "CALC", done: 30, total: 120, state: RunProgressState.RUN_PROGRESS_STATE_RUNNING }
    openDialog()
    fillAndRun()
    await waitFor(() => expect(screen.getByText("30/120 (25%)")).toBeTruthy())
    expect(screen.getByText(/Calculating\.\.\./)).toBeTruthy()
  })

  it("asks for confirmation, then cancels the in-flight request_id", async () => {
    mutateAsync.mockImplementation(() => new Promise(() => {}))
    cancelAsync.mockResolvedValue({})
    openDialog()
    fillAndRun()
    fireEvent.click(await screen.findByRole("button", { name: "Batal" }))
    expect(cancelAsync).not.toHaveBeenCalled()
    expect(screen.getByText("Cancel this dry run?")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel" }))
    await waitFor(() => expect(cancelAsync).toHaveBeenCalledWith(UUID))
  })

  it("keeps running when the confirmation is dismissed", async () => {
    mutateAsync.mockImplementation(() => new Promise(() => {}))
    openDialog()
    fillAndRun()
    fireEvent.click(await screen.findByRole("button", { name: "Batal" }))
    fireEvent.click(screen.getByRole("button", { name: "Keep running" }))
    expect(cancelAsync).not.toHaveBeenCalled()
  })

  it("shows a 'dibatalkan' message, not a red error, when the run was cancelled (499)", async () => {
    mutateAsync.mockRejectedValue(new ApiError("run dibatalkan", 499))
    openDialog()
    fillAndRun()
    await waitFor(() => expect(screen.getByText(/Dry run dibatalkan/)).toBeTruthy())
    expect(toastError).not.toHaveBeenCalled()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("still toasts real errors", async () => {
    mutateAsync.mockRejectedValue(new ApiError("PERIOD_CLOSED", 409))
    openDialog()
    fillAndRun()
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("PERIOD_CLOSED"))
    expect(screen.queryByText(/Dry run dibatalkan/)).toBeNull()
  })

  it("shows the cancel error and keeps the run when CancelRun fails (e.g. PERSIST)", async () => {
    mutateAsync.mockImplementation(() => new Promise(() => {}))
    cancelAsync.mockRejectedValue(new ApiError("run is persisting", 400))
    openDialog()
    fillAndRun()
    fireEvent.click(await screen.findByRole("button", { name: "Batal" }))
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel" }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("run is persisting"))
  })
})

// ---------------------------------------------------------------- BFF routes
const createRun = vi.fn()
const cancelRun = vi.fn()
const watchRunProgress = vi.fn()

vi.mock("@/lib/grpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/grpc")>()
  return { ...actual, createMetadataFromRequest: () => ({ metadata: true }), getPayrollClient: () => ({ createRun, cancelRun }) }
})
vi.mock("@/app/api/v1/payroll/runs/_lib/progress-stream-client", () => ({
  getRunProgressStreamingClient: () => ({ watchRunProgress }),
}))

import { POST as createRoute } from "@/app/api/v1/payroll/runs/route"
import { POST as cancelRoute } from "@/app/api/v1/payroll/runs/cancel/route"
import { GET as progressRoute } from "@/app/api/v1/payroll/runs/progress/route"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const BASE = "http://localhost:3000/api/v1/payroll/runs"
const postReq = (path: string, body: unknown) =>
  new NextRequest(`${BASE}${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } })
const grpcError = (code: number, details: string) =>
  Object.assign(new Error(details), { code, details, metadata: new grpc.Metadata() }) as grpc.ServiceError

describe("BFF POST runs (requestId)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  it("forwards a valid requestId and forces DRY with companyId 0", async () => {
    createRun.mockResolvedValue({ base: OK, data: {}, employees: [] })
    const res = await createRoute(postReq("", { yymm: 202701, division: "SOLO", requestId: UUID, companyId: 9 }))
    expect(res.status).toBe(200)
    expect(createRun.mock.calls[0][0]).toMatchObject({ requestId: UUID, mode: 1, companyId: 0 })
  })

  it("refuses mode=commit with 400 when the UAT switch is off (T235), without calling gRPC", async () => {
    vi.stubEnv("PAYROLL_UAT_ALLOW_COMMIT", "")
    const res = await createRoute(postReq("", { yymm: 202701, division: "SOLO", requestId: UUID, mode: 2 }))
    expect(res.status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })

  it("sends an empty requestId when absent and rejects a malformed one without gRPC", async () => {
    createRun.mockResolvedValue({ base: OK, data: {}, employees: [] })
    await createRoute(postReq("", { yymm: 202701, division: "SOLO" }))
    expect(createRun.mock.calls[0][0].requestId).toBe("")
    createRun.mockClear()
    const bad = await createRoute(postReq("", { yymm: 202701, division: "SOLO", requestId: "nope" }))
    expect(bad.status).toBe(400)
    expect(createRun).not.toHaveBeenCalled()
  })

  it("relays a cancelled run (base 499) as HTTP 499", async () => {
    createRun.mockResolvedValue({ base: { isSuccess: false, statusCode: "499", message: "run dibatalkan", validationErrors: [] } })
    const res = await createRoute(postReq("", { yymm: 202701, division: "SOLO", requestId: UUID }))
    expect(res.status).toBe(499)
    expect((await res.json()).base.message).toBe("run dibatalkan")
  })
})

describe("BFF POST runs/cancel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  it("forwards requestId to CancelRun", async () => {
    cancelRun.mockResolvedValue({ base: OK, data: { requestId: UUID, state: 3 } })
    const res = await cancelRoute(postReq("/cancel", { requestId: ` ${UUID} ` }))
    expect(res.status).toBe(200)
    expect(cancelRun.mock.calls[0][0]).toEqual({ requestId: UUID })
  })

  it("400 on invalid JSON or non-UUID without calling gRPC", async () => {
    expect((await cancelRoute(postReq("/cancel", "{"))).status).toBe(400)
    expect((await cancelRoute(postReq("/cancel", {}))).status).toBe(400)
    expect((await cancelRoute(postReq("/cancel", { requestId: "123" }))).status).toBe(400)
    expect(cancelRun).not.toHaveBeenCalled()
  })

  it("maps gRPC errors (PERSIST precondition, not found, permission)", async () => {
    cancelRun.mockRejectedValueOnce(grpcError(grpc.status.FAILED_PRECONDITION, "persisting"))
    expect((await cancelRoute(postReq("/cancel", { requestId: UUID }))).status).toBe(400)
    cancelRun.mockRejectedValueOnce(grpcError(grpc.status.NOT_FOUND, "unknown"))
    expect((await cancelRoute(postReq("/cancel", { requestId: UUID }))).status).toBe(404)
    cancelRun.mockRejectedValueOnce(grpcError(grpc.status.PERMISSION_DENIED, "no"))
    expect((await cancelRoute(postReq("/cancel", { requestId: UUID }))).status).toBe(403)
  })
})

// A minimal stand-in for grpc.ClientReadableStream.
function fakeCall() {
  const handlers: Record<string, (arg?: unknown) => void> = {}
  return {
    on: (ev: string, fn: (arg?: unknown) => void) => {
      handlers[ev] = fn
    },
    cancel: vi.fn(),
    emit: (ev: string, arg?: unknown) => handlers[ev]?.(arg),
  }
}

async function readAll(res: Response): Promise<string> {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let out = ""
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return out
    out += dec.decode(value)
  }
}

describe("BFF GET runs/progress (SSE)", () => {
  beforeEach(() => vi.clearAllMocks())

  it("400 without a UUID requestId and no gRPC call", async () => {
    expect((await progressRoute(new NextRequest(`${BASE}/progress`))).status).toBe(400)
    expect((await progressRoute(new NextRequest(`${BASE}/progress?requestId=x`))).status).toBe(400)
    expect(watchRunProgress).not.toHaveBeenCalled()
  })

  it("streams progress frames, a done frame at the end, and passes the requestId + metadata upstream", async () => {
    const call = fakeCall()
    watchRunProgress.mockReturnValue(call)
    const res = await progressRoute(new NextRequest(`${BASE}/progress?requestId=${UUID}`))
    expect(res.headers.get("Content-Type")).toBe("text/event-stream")
    expect(watchRunProgress.mock.calls[0][0]).toEqual({ requestId: UUID })
    expect(watchRunProgress.mock.calls[0][1]).toEqual({ metadata: true })
    call.emit("data", { data: { requestId: UUID, phase: "CALC", done: 5, total: 10, state: RunProgressState.RUN_PROGRESS_STATE_RUNNING } })
    call.emit("data", { data: { requestId: UUID, phase: "CALC", done: 10, total: 10, state: RunProgressState.RUN_PROGRESS_STATE_DONE } })
    call.emit("end")
    const text = await readAll(res)
    expect(text).toContain("event: progress")
    expect(text).toContain('"done":5')
    expect(text).toContain("event: done")
    expect(call.cancel).toHaveBeenCalled()
  })

  it("emits a fail frame (with the gRPC code) on an upstream error", async () => {
    const call = fakeCall()
    watchRunProgress.mockReturnValue(call)
    const res = await progressRoute(new NextRequest(`${BASE}/progress?requestId=${UUID}`))
    call.emit("error", Object.assign(new Error("not found"), { code: grpc.status.NOT_FOUND }))
    const text = await readAll(res)
    expect(text).toContain("event: fail")
    expect(text).toContain('"code":5')
  })
})

// ---------------------------------------------------------------- hooks
describe("useRunProgress (EventSource)", () => {
  type Listener = (ev: unknown) => void
  class FakeES {
    static instances: FakeES[] = []
    listeners: Record<string, Listener> = {}
    onerror: (() => void) | null = null
    closed = false
    constructor(public url: string) {
      FakeES.instances.push(this)
    }
    addEventListener(name: string, fn: Listener) {
      this.listeners[name] = fn
    }
    close() {
      this.closed = true
    }
    fire(name: string, data: unknown) {
      this.listeners[name]?.({ data: JSON.stringify(data) })
    }
  }

  beforeEach(() => {
    FakeES.instances = []
    vi.stubGlobal("EventSource", FakeES)
  })
  afterEach(() => vi.unstubAllGlobals())

  const load = async () => (await vi.importActual<typeof import("@/hooks/payroll/use-payroll-run-progress")>("@/hooks/payroll/use-payroll-run-progress"))

  it("does not connect without a requestId; connects to the BFF path and tracks progress", async () => {
    const { useRunProgress, runProgressPath } = await load()
    const { result, rerender } = renderHook(({ id }: { id: string | null }) => useRunProgress(id), { initialProps: { id: null as string | null } })
    expect(FakeES.instances).toHaveLength(0)
    rerender({ id: UUID })
    expect(FakeES.instances[0].url).toBe(runProgressPath(UUID))
    act(() => FakeES.instances[0].fire("progress", { requestId: UUID, phase: "CALC", done: 3, total: 9, state: "RUN_PROGRESS_STATE_RUNNING" }))
    expect(result.current).toMatchObject({ phase: "CALC", done: 3, total: 9, state: RunProgressState.RUN_PROGRESS_STATE_RUNNING })
    rerender({ id: null })
    expect(FakeES.instances[0].closed).toBe(true)
    expect(result.current).toBeNull()
  })

  it("closes on a terminal state and falls back to no progress when the stream errors", async () => {
    const { useRunProgress } = await load()
    const { result } = renderHook(() => useRunProgress(UUID))
    const es = FakeES.instances[0]
    act(() => es.onerror?.())
    expect(es.closed).toBe(true)
    expect(result.current).toBeNull()

    const second = renderHook(() => useRunProgress("1b9c1f5e-3c52-4a4e-9a57-2f1d6d8f7a10"))
    const es2 = FakeES.instances[1]
    act(() => es2.fire("progress", { requestId: "x", phase: "PERSIST", done: 9, total: 9, state: "RUN_PROGRESS_STATE_DONE" }))
    expect(es2.closed).toBe(true)
    expect(second.result.current?.state).toBe(RunProgressState.RUN_PROGRESS_STATE_DONE)
  })

  it("retries once on NOT_FOUND (run not registered yet)", async () => {
    vi.useFakeTimers()
    try {
      const { useRunProgress } = await load()
      renderHook(() => useRunProgress(UUID))
      act(() => FakeES.instances[0].fire("fail", { code: 5, message: "not found" }))
      expect(FakeES.instances).toHaveLength(1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(600)
      })
      expect(FakeES.instances).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("useCancelRun / isRunCancelledError", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("posts requestId to the BFF cancel route; 499 is recognised as cancelled", async () => {
    const actual = await vi.importActual<typeof import("@/hooks/payroll/use-payroll-run")>("@/hooks/payroll/use-payroll-run")
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ base: OK, data: { requestId: UUID, state: 3 } }), { status: 200, headers: { "Content-Type": "application/json" } }))
    )
    vi.stubGlobal("fetch", fetchMock)
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
    const { result } = renderHook(() => actual.useCancelRun(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync(UUID)
    })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain("/api/v1/payroll/runs/cancel")
    expect(JSON.parse(init.body as string)).toEqual({ requestId: UUID })

    expect(actual.isRunCancelledError(new ApiError("run dibatalkan", 499))).toBe(true)
    expect(actual.isRunCancelledError(new ApiError("x", 409))).toBe(false)
    expect(actual.isRunCancelledError(new Error("x"))).toBe(false)
  })
})
