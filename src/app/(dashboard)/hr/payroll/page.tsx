import Link from "next/link"
import { BookOpen, Building2, CalendarClock, CalendarDays, CalendarOff, Coins, History, RefreshCw, Layers, ListChecks, Mail, Percent, Play, Scale, Users } from "lucide-react"

import { PageHeader } from "@/components/common/page-header"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { generateMetadata as genMeta } from "@/config/site"

export const metadata = genMeta("Payroll")

// Hub of payroll screens (T114, D-94 (3)): links only, no data is loaded here.
const LINKS = [
  { href: "/hr/payroll/runs", title: "Runs", description: "Run history per period and division", icon: Play },
  { href: "/hr/payroll/periods", title: "Periods", description: "Payroll periods and their status", icon: CalendarDays },
  { href: "/hr/payroll/employees", title: "Employees", description: "Employee master and attached components", icon: Users },
  { href: "/hr/payroll/components", title: "Components", description: "Earning and deduction components", icon: ListChecks },
  { href: "/hr/payroll/templates", title: "Templates", description: "Component template per level", icon: Layers },
  { href: "/hr/payroll/companies", title: "Companies", description: "Companies and their divisions", icon: Building2 },
  { href: "/hr/payroll/gl", title: "GL", description: "GL setup, group map, FX rates and export history", icon: BookOpen },
  { href: "/hr/payroll/distribution", title: "Slip distribution", description: "Payslip email batches, progress and items", icon: Mail },
  { href: "/hr/payroll/rule-sets", title: "Rule sets", description: "Rule sets, constants and components (read-only)", icon: Scale },
  { href: "/hr/payroll/attendance", title: "Attendance", description: "Attendance snapshots and the HRIS compare (read-only)", icon: CalendarClock },
  { href: "/hr/payroll/audit", title: "Audit log", description: "Payroll audit entries with before/after (read-only)", icon: History },
  { href: "/hr/payroll/subsidy", title: "PPh subsidy", description: "PPh subsidy rules and per-period overrides (read-only)", icon: Percent },
  { href: "/hr/payroll/additions", title: "Additions", description: "Allowances and deductions per period and division (read-only)", icon: Coins },
  { href: "/hr/payroll/calendar", title: "Calendar", description: "Company holidays and the work days a run uses", icon: CalendarOff },
  { href: "/hr/payroll/employees/sync", title: "Employee sync report", description: "History of the HRIS employee sync runs and their findings (read-only)", icon: RefreshCw },
] as const

export default function PayrollHubPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Payroll" subtitle="Payroll runs, periods and master data" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LINKS.map(({ href, title, description, icon: Icon }) => (
          <Link key={href} href={href} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  {title}
                </CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
