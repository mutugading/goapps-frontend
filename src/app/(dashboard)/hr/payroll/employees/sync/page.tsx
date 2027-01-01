import { generateMetadata as genMeta } from "@/config/site"
import SyncPageClient from "./sync-page-client"

export const metadata = genMeta("Payroll Employee Sync")

export default function PayrollEmployeeSyncPage() {
  return <SyncPageClient />
}
