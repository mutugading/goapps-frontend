// Finance MBSpin route - Preview replace (what replacing this spin with another would repoint)

import { NextRequest, NextResponse } from "next/server"
import { getMBSpinClient, createMetadataFromRequest, isGrpcError, handleGrpcError } from "@/lib/grpc"
import { httpStatusFromBase } from "@/lib/grpc/base-status"

type RouteContext = { params: Promise<{ id: string }> }

// GET /api/v1/finance/mb-spins/[id]/replace-preview?new_mbs_id=
export async function GET(request: NextRequest, context: RouteContext) {
    try {
        const { id } = await context.params
        const newMbsId = request.nextUrl.searchParams.get("new_mbs_id") || ""
        const metadata = createMetadataFromRequest(request)
        const client = getMBSpinClient()
        const response = await client.previewReplaceMBSpin({ mbsId: id, newMbsId }, metadata)

        return NextResponse.json(
            { base: response.base, data: response.data },
            { status: httpStatusFromBase(response.base) }
        )
    } catch (error) {
        if (isGrpcError(error)) return handleGrpcError(error)
        console.error("Error previewing MB Spin replace:", error)
        return NextResponse.json(
            {
                base: {
                    isSuccess: false,
                    statusCode: "500",
                    message: "Failed to preview MB spin replace",
                    validationErrors: [],
                },
            },
            { status: 500 }
        )
    }
}
