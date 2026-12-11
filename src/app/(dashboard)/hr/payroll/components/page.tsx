import { generateMetadata as genMeta } from "@/config/site"
import ComponentsPageClient from "./components-page-client"

export const metadata = genMeta("Payroll Components")

export default function PayrollComponentsPage() {
  return <ComponentsPageClient />
}
