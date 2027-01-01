"use client"

// Live progress of an in-flight run (D-122 (4)): EventSource on the BFF SSE `GET /api/v1/payroll/runs/progress`.
// Progress is best-effort: if the stream cannot be opened or drops, `progress` stays as it was and the run itself is
// unaffected (the dialog falls back to an indeterminate "calculating" state; cancel still works).

import { useEffect, useState } from "react"

import { RunProgress, RunProgressState } from "@/types/generated/payroll/v1/run"

/** gRPC NOT_FOUND: the run is not registered yet (the stream can open before CreateRun reaches the registry). */
const GRPC_NOT_FOUND = 5
const NOT_FOUND_RETRY_MS = 500
const NOT_FOUND_MAX_RETRIES = 6

export function runProgressPath(requestId: string): string {
  return `/api/v1/payroll/runs/progress?requestId=${encodeURIComponent(requestId)}`
}

function isTerminal(state: RunProgressState): boolean {
  return (
    state === RunProgressState.RUN_PROGRESS_STATE_DONE ||
    state === RunProgressState.RUN_PROGRESS_STATE_CANCELLED ||
    state === RunProgressState.RUN_PROGRESS_STATE_FAILED
  )
}

/**
 * Subscribes while `requestId` is non-null and returns the latest RunProgress (null before the first event or
 * when SSE is unavailable). Pass null to stop and close the stream.
 */
export function useRunProgress(requestId: string | null): RunProgress | null {
  const [state, setState] = useState<{ id: string; value: RunProgress } | null>(null)

  useEffect(() => {
    if (!requestId || typeof EventSource === "undefined") return
    let stopped = false
    let source: EventSource | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    const close = () => {
      source?.close()
      source = null
    }
    const connect = (attempt: number) => {
      if (stopped) return
      const es = new EventSource(runProgressPath(requestId))
      source = es
      es.addEventListener("progress", (ev) => {
        try {
          const value = RunProgress.fromJSON(JSON.parse((ev as MessageEvent).data))
          setState({ id: requestId, value })
          if (isTerminal(value.state)) close()
        } catch {
          // malformed frame: ignore, progress is best-effort
        }
      })
      es.addEventListener("done", close)
      es.addEventListener("fail", (ev) => {
        close()
        let code = -1
        try {
          code = Number(JSON.parse((ev as MessageEvent).data)?.code)
        } catch {
          // fall through: no retry
        }
        if (code === GRPC_NOT_FOUND && attempt < NOT_FOUND_MAX_RETRIES) {
          timer = setTimeout(() => connect(attempt + 1), NOT_FOUND_RETRY_MS)
        }
      })
      // Connection error (no named event): give up instead of letting EventSource reconnect forever.
      es.onerror = close
    }
    connect(0)

    return () => {
      stopped = true
      if (timer) clearTimeout(timer)
      close()
    }
  }, [requestId])

  return state && state.id === requestId ? state.value : null
}
