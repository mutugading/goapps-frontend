// GET /api/v1/payroll/distributions/{id}/report (T146, D-102 (1)(5)): relays the bytes of ExportDistributionReport as an
// xlsx download; Content-Disposition comes from the backend file_name. Read-only. Permissions (report.data.view +
// slip.mail.send) and scope (outside = NOT_FOUND) are enforced by the backend. The content is never logged.

import { NextRequest, NextResponse } from "next/server"
import { getPayrollClient, createMetadataFromRequest, isGrpcError, handleGrpcError } from "@/lib/grpc"
import { badRequest, baseHttpStatus, pathInt } from "../../../_lib/proxy"

type RouteContext = { params: Promise<{ id: string }> }

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

export async function GET(request: NextRequest, context: RouteContext) {
  const id = pathInt((await context.params).id)
  if (!id) return badRequest("Invalid distribution batch id")
  try {
    const res = await getPayrollClient().exportDistributionReport({ id }, createMetadataFromRequest(request))
    // Relay the backend status (e.g. 404 batch outside scope), not a blanket 400.
    if (!res.base?.isSuccess) return NextResponse.json({ base: res.base }, { status: baseHttpStatus(res) })
    const fileName = (res.fileName || `distribusi_batch${id}.xlsx`).replace(/["\r\n\\]/g, "_")
    return new NextResponse(Buffer.from(res.fileContent), {
      headers: {
        "Content-Type": XLSX,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Row-Count": String(res.rowCount),
      },
    })
  } catch (error) {
    if (isGrpcError(error)) return handleGrpcError(error)
    console.error("Failed to export distribution report", error)
    return NextResponse.json(
      { base: { isSuccess: false, statusCode: "500", message: "Failed to export distribution report", validationErrors: [] } },
      { status: 500 }
    )
  }
}
