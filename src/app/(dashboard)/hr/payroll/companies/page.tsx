import { generateMetadata as genMeta } from "@/config/site"
import CompaniesPageClient from "./companies-page-client"

export const metadata = genMeta("Payroll Companies")

export default function PayrollCompaniesPage() {
  return <CompaniesPageClient />
}
