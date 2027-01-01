import ComponentDetailClient from "./component-detail-client"

export default async function PayrollComponentDetailPage({ params }: { params: Promise<{ sysid: string }> }) {
  const { sysid } = await params
  return <ComponentDetailClient sysid={Number(sysid)} />
}
