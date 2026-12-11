import { generateMetadata as genMeta } from "@/config/site"
import EmployeesPageClient from "./employees-page-client"

export const metadata = genMeta("Payroll Employees")

export default function PayrollEmployeesPage() {
  return <EmployeesPageClient />
}
