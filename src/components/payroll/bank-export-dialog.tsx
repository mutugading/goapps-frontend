"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useExportPayrollReport, type BankRejection } from "@/hooks/payroll"
import type { Period } from "@/types/generated/payroll/v1/run"

import { formatYymm } from "./payroll-format"

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

interface BankExportDialogProps {
  period: Period | null
  onOpenChange: (open: boolean) => void
}

/**
 * Asks for the transfer date (cover letter of the bank file) and downloads the bank xlsx (T030d2). When the pre-check
 * left employees out, the dialog stays open on a table of them (NIK, name, reason) so HR knows who is not transferred (T215, D-120).
 */
export function BankExportDialog({ period, onOpenChange }: BankExportDialogProps) {
  if (!period) return null
  return <BankExportForm period={period} onOpenChange={onOpenChange} />
}

function BankExportForm({ period, onOpenChange }: { period: Period; onOpenChange: (open: boolean) => void }) {
  const { downloadBank, isDownloading } = useExportPayrollReport()
  const [rejected, setRejected] = useState<BankRejection[] | null>(null)
  // Mounted only while the dialog is open, so the date resets on every open.
  const [date, setDate] = useState("")
  const valid = DATE_RE.test(date)
  if (rejected && rejected.length > 0) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Bank file downloaded</DialogTitle>
            <DialogDescription>
              {`${rejected.length} employee(s) were left out of the file by the pre-check and are not transferred.`}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 overflow-auto" data-testid="bank-rejected">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>NIK</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rejected.map((r) => (
                  <TableRow key={r.nik}>
                    <TableCell>{r.nik}</TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell>{r.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title="Download Bank File"
      description={`Bank transfer file (Mandiri) for ${formatYymm(period.yymm)} ${period.division}. The export is audited.`}
      submitText="Download"
      isLoading={isDownloading}
      onSubmit={async () => {
        if (!valid) return
        const list = await downloadBank({ yymm: period.yymm, division: period.division, transferDate: date })
        if (list === null) return
        if (list.length === 0) onOpenChange(false)
        else setRejected(list)
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="bank-transfer-date">Transfer date</Label>
        <Input
          id="bank-transfer-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          required
          aria-invalid={date.length > 0 && !valid}
        />
      </div>
    </FormDialog>
  )
}
