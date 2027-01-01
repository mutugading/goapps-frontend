import { generateMetadata as genMeta } from "@/config/site"
import DistributionPageClient from "./distribution-page-client"

export const metadata = genMeta("Payroll Slip Distribution")

export default function PayrollDistributionPage() {
  return <DistributionPageClient />
}
