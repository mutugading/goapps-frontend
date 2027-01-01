// SSE bridge for PayrollService.WatchRunProgress (D-122 (4)). The RPC is server-streaming gRPC without an HTTP
// gateway route, so the BFF calls gRPC directly (pattern: app/api/v1/iam/notifications/stream/route.ts).
//
// Frames: `event: progress` (RunProgress JSON, ts-proto toJSON), `event: done` when the upstream stream ends,
// `event: fail` {code, message} on a gRPC error (NOT_FOUND = request_id unknown / not registered yet).
// The browser must close the EventSource on `done`/`fail`; the server never relies on EventSource auto-reconnect.

import { NextRequest } from "next/server"
import { createMetadataFromRequest } from "@/lib/grpc"
import { RunProgress, type WatchRunProgressResponse } from "@/types/generated/payroll/v1/run"
import { badRequest } from "../../_lib/proxy"
import { getRunProgressStreamingClient } from "../_lib/progress-stream-client"
import { isRunRequestId } from "../_lib/request-id"

export const runtime = "nodejs"
// Streaming responses must not be cached.
export const dynamic = "force-dynamic"

// GET /api/v1/payroll/runs/progress?requestId=<uuid>
export async function GET(request: NextRequest) {
  const requestId = new URL(request.url).searchParams.get("requestId")?.trim() ?? ""
  if (!isRunRequestId(requestId)) return badRequest("requestId must be a UUID")

  const metadata = createMetadataFromRequest(request)
  const client = getRunProgressStreamingClient()

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      const call = client.watchRunProgress({ requestId }, metadata)
      let closed = false

      const send = (event: string, data: unknown): boolean => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
          return true
        } catch {
          return false // controller closed by client disconnect
        }
      }
      const closeAll = () => {
        if (closed) return
        closed = true
        try {
          call.cancel()
        } catch {
          // already cancelled
        }
        try {
          controller.close()
        } catch {
          // already closed
        }
      }

      call.on("data", (msg: WatchRunProgressResponse) => {
        if (!msg.data) return
        if (!send("progress", RunProgress.toJSON(msg.data))) closeAll()
      })
      call.on("end", () => {
        send("done", {})
        closeAll()
      })
      call.on("error", (err: Error & { code?: number }) => {
        send("fail", { code: typeof err.code === "number" ? err.code : 2, message: err.message })
        closeAll()
      })
      // Tear down the upstream call when the browser disconnects.
      request.signal.addEventListener("abort", closeAll)
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
