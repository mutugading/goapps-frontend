// Shared BFF helper for the TQM sample request routes: auth passthrough, JSON -> proto defaults, error mapping.
// FAILED_PRECONDITION (status changed underneath, expected_status mismatch) is returned as HTTP 412 so the UI can say "reload".

import { NextRequest, NextResponse } from "next/server"
import { status as grpcStatus } from "@grpc/grpc-js"
import { getTqmSampleRequestClient, createMetadataFromRequest, isGrpcError, handleGrpcError, grpcErrorToResponse } from "@/lib/grpc"

type Rpc = (req: unknown, md: unknown) => Promise<Record<string, unknown>>
export type IdCtx = { params: Promise<{ requestId?: string }> }

/**
 * Builds a route handler for one RPC. `build` turns (body, requestId, searchParams) into the proto request;
 * pass the generated `fromJSON` inside it so missing fields get proto defaults.
 */
export function handle(
  rpcName: string,
  build: (a: { body: Record<string, unknown>; requestId: number; sp: URLSearchParams }) => unknown,
  opts: { body?: boolean } = {}
) {
  return async (request: NextRequest, ctx?: IdCtx) => {
    try {
      const body = opts.body ? await request.json().catch(() => ({})) : {}
      const requestId = ctx ? Number((await ctx.params).requestId ?? 0) : 0
      const client = getTqmSampleRequestClient() as unknown as Record<string, Rpc>
      const r = await client[rpcName](
        build({ body, requestId, sp: new URL(request.url).searchParams }),
        createMetadataFromRequest(request)
      )
      return NextResponse.json(r)
    } catch (error) {
      if (isGrpcError(error)) {
        if (error.code === grpcStatus.FAILED_PRECONDITION) return NextResponse.json(grpcErrorToResponse(error), { status: 412 })
        return handleGrpcError(error)
      }
      console.error(`Error ${rpcName}:`, error)
      return NextResponse.json(
        { base: { isSuccess: false, statusCode: "500", message: `Failed ${rpcName}`, validationErrors: [] } },
        { status: 500 }
      )
    }
  }
}
