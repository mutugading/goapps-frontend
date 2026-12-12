// Finance MBSpin route - Replace (the selected spin takes over all FG products of this spin)

import { NextRequest, NextResponse } from "next/server"
import { getMBSpinClient, createMetadataFromRequest, isGrpcError, handleGrpcError } from "@/lib/grpc"
import { httpStatusFromBase } from "@/lib/grpc/base-status"

type RouteContext = { params: Promise<{ id: string }> }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// POST /api/v1/finance/mb-spins/[id]/replace   Body: { newMbsId: uuid }
export async function POST(request: NextRequest, context: RouteContext) {
    try {
        const { id } = await context.params
        const body = await request.json().catch(() => ({}))
        const newMbsId = typeof body?.newMbsId === "string" ? body.newMbsId : ""
        if (!UUID_RE.test(newMbsId)) {
            return NextResponse.json(
                {
                    base: {
                        isSuccess: false,
                        statusCode: "400",
                        message: "newMbsId must be a valid UUID",
                        validationErrors: [{ field: "newMbsId", message: "must be a valid UUID" }],
                    },
                },
                { status: 400 }
            )
        }
        const metadata = createMetadataFromRequest(request)
        const client = getMBSpinClient()
        const response = await client.replaceMBSpin({ mbsId: id, newMbsId }, metadata)

        return NextResponse.json(
            { base: response.base, data: response.data },
            { status: httpStatusFromBase(response.base) }
        )
    } catch (error) {
        if (isGrpcError(error)) return handleGrpcError(error)
        console.error("Error replacing MB Spin:", error)
        return NextResponse.json(
            {
                base: {
                    isSuccess: false,
                    statusCode: "500",
                    message: "Failed to replace MB spin",
                    validationErrors: [],
                },
            },
            { status: 500 }
        )
    }
}
