import { generateMetadata as genMeta } from "@/config/site"
import CalendarPageClient from "./calendar-page-client"

export const metadata = genMeta("Payroll Calendar")

export default function PayrollCalendarPage() {
  return <CalendarPageClient />
}
