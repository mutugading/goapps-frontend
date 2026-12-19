// Server-streaming gRPC client for PayrollService.WatchRunProgress (D-122 (4)).
// The generic service-client wraps everything as a unary Promise; this single streaming RPC gets its own helper,
// following src/lib/grpc/notification-stream-client.ts.

import * as grpc from "@grpc/grpc-js"
import { PayrollServiceDefinition } from "@/types/generated/payroll/v1/payroll_service"
import type { WatchRunProgressRequest, WatchRunProgressResponse } from "@/types/generated/payroll/v1/run"

const SERVICE_ADDRESS = `${process.env.PAYROLL_GRPC_HOST || "localhost"}:${process.env.PAYROLL_GRPC_PORT || "50054"}`

const CHANNEL_OPTIONS = {
  "grpc.keepalive_time_ms": 60000,
  "grpc.keepalive_timeout_ms": 20000,
  "grpc.keepalive_permit_without_calls": 1,
}

export interface RunProgressStreamingClient {
  watchRunProgress: (
    request: WatchRunProgressRequest,
    metadata: grpc.Metadata,
    options?: grpc.CallOptions
  ) => grpc.ClientReadableStream<WatchRunProgressResponse>
}

let cachedClient: RunProgressStreamingClient | null = null

function buildClient(): RunProgressStreamingClient {
  const method = PayrollServiceDefinition.methods.watchRunProgress
  const grpcServiceDef: Record<string, grpc.MethodDefinition<unknown, unknown>> = {
    watchRunProgress: {
      path: `/${PayrollServiceDefinition.fullName}/${method.name}`,
      requestStream: method.requestStream,
      responseStream: method.responseStream,
      requestSerialize: (value: unknown) => Buffer.from(method.requestType.encode(value as WatchRunProgressRequest).finish()),
      requestDeserialize: (buffer: Buffer) => method.requestType.decode(new Uint8Array(buffer)),
      responseSerialize: (value: unknown) => Buffer.from(method.responseType.encode(value as WatchRunProgressResponse).finish()),
      responseDeserialize: (buffer: Buffer) => method.responseType.decode(new Uint8Array(buffer)),
    },
  }
  const ClientCtor = grpc.makeClientConstructor(grpcServiceDef, PayrollServiceDefinition.name)
  return new ClientCtor(SERVICE_ADDRESS, grpc.credentials.createInsecure(), CHANNEL_OPTIONS) as unknown as RunProgressStreamingClient
}

/** Singleton client for the WatchRunProgress server stream; gRPC manages the connection lifecycle. */
export function getRunProgressStreamingClient(): RunProgressStreamingClient {
  if (!cachedClient) cachedClient = buildClient()
  return cachedClient
}
