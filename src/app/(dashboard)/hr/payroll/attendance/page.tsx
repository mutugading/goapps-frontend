import { generateMetadata as genMeta } from "@/config/site"
import AttendancePageClient from "./attendance-page-client"

export const metadata = genMeta("Payroll Attendance")

export default function PayrollAttendancePage() {
  return <AttendancePageClient />
}
