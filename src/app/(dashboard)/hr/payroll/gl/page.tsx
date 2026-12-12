import { generateMetadata as genMeta } from "@/config/site"
import GLPageClient from "./gl-page-client"

export const metadata = genMeta("Payroll GL")

export default function PayrollGLPage() {
  return <GLPageClient />
}
