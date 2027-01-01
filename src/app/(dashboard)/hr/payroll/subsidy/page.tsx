import { generateMetadata as genMeta } from "@/config/site"
import SubsidyPageClient from "./subsidy-page-client"

export const metadata = genMeta("Payroll PPh Subsidy")

export default function PayrollSubsidyPage() {
  return <SubsidyPageClient />
}
