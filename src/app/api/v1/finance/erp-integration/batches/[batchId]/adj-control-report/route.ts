// BFF route /api/v1/finance/erp-integration/batches/[batchId]/adj-control-report

import { NextRequest, NextResponse } from "next/server"
import { getErpIntegrationClient, createMetadataFromRequest } from "@/lib/grpc"
import { erpHandle, erpQ } from "@/lib/grpc/erp-bff"

const FLAGS = ["NOT_COVERED", "RATE_GT_20", "POSTED"]

interface RouteParams {
    params: Promise<{ batchId: string }>
}

export async function GET(request: NextRequest, { params }: RouteParams) {
    const flag = erpQ(request, "flag")
    if (flag && !FLAGS.includes(flag)) {
        return NextResponse.json(
            { base: { isSuccess: false, statusCode: "400", message: "Invalid flag", validationErrors: [] } },
            { status: 400 }
        )
    }
    return erpHandle("list ERP ADJ control report", async () => {
        const { batchId } = await params
        const metadata = createMetadataFromRequest(request)
        const client = getErpIntegrationClient()
        return client.listErpAdjControlReport({ batchId: Number(batchId), flag }, metadata)
    })
}
