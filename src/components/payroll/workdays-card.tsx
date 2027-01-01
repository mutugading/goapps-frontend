"use client"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { Workdays } from "@/types/generated/payroll/v1/calendar"

import { formatYymm } from "./payroll-format"

/** Plain-language source of the work days a run uses (D-116 (3)). */
export function workdaysSourceLabel(source: string): string {
  switch (source) {
    case "ATTD_DAYS":
      return "Attendance days row (wins over the calendar)"
    case "CALENDAR":
      return "System count from the calendar"
    case "NULL":
      return "No work days (rule v1 outside JAKARTA without a row)"
    default:
      return source || "-"
  }
}

/** Work days one division would use for a period (T208, D-116 (2)), with the source and the holidays inside the period. */
export function WorkdaysCard({ division, data, isLoading, error }: { division: string; data?: Workdays; isLoading?: boolean; error?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{division}</CardTitle>
        <CardDescription>{data ? `Period ${formatYymm(data.yymm)}: ${data.dateFrom} to ${data.dateTo}` : "Work days of the period"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {error ? (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        ) : isLoading || !data ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : (
          <>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums" aria-label={`${division} work days`}>
                {data.hasWorkdays ? data.workdays : "-"}
              </span>
              <span className="text-muted-foreground">work days used by a run</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{data.source}</Badge>
              <span className="text-muted-foreground">{workdaysSourceLabel(data.source)}</span>
            </div>
            <p className="text-muted-foreground">
              System count: <span className="tabular-nums">{data.systemWorkdays}</span>
              {data.attdDays > 0 && (
                <>
                  {" "}
                  - attendance days row: <span className="tabular-nums">{data.attdDays}</span>
                </>
              )}
            </p>
            {data.holidayDates.length > 0 && <p className="text-muted-foreground">Holidays in the period: {data.holidayDates.join(", ")}</p>}
          </>
        )}
      </CardContent>
    </Card>
  )
}
