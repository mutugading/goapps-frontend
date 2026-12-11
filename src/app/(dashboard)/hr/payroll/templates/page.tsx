import { generateMetadata as genMeta } from "@/config/site"
import TemplatesPageClient from "./templates-page-client"

export const metadata = genMeta("Payroll Templates")

export default function PayrollTemplatesPage() {
  return <TemplatesPageClient />
}
