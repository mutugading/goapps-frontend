import { generateMetadata as genMeta } from "@/config/site"
import AuditPageClient from "./audit-page-client"

export const metadata = genMeta("Payroll Audit Log")

export default function PayrollAuditPage() {
  return <AuditPageClient />
}
