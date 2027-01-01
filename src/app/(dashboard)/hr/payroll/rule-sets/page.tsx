import { generateMetadata as genMeta } from "@/config/site"
import RuleSetsPageClient from "./rule-sets-page-client"

export const metadata = genMeta("Payroll Rule Sets")

export default function PayrollRuleSetsPage() {
  return <RuleSetsPageClient />
}
