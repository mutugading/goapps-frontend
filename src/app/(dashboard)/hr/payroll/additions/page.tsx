import { generateMetadata as genMeta } from "@/config/site"
import AdditionsPageClient from "./additions-page-client"

export const metadata = genMeta("Payroll Additions")

export default function PayrollAdditionsPage() {
  return <AdditionsPageClient />
}
