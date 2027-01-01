// Client-generated run request_id (D-122 (2)): a UUID, validated before any gRPC call.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isRunRequestId(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v)
}
