"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { DISTRIBUTION_REASON_MAX, DISTRIBUTION_REASON_MIN, isValidDistributionReason } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"

/** The single permission behind every distribution write (seed 000102, D-123 (4)). */
export const PERM_SLIP_MAIL_SEND = "payroll.slip.mail.send"

/** Fixed text for a 403 from a distribution write; any other error shows the backend message as is. */
export const DISTRIBUTION_WRITE_ACCESS_MESSAGE = `Anda tidak punya akses untuk mengubah distribusi slip (${PERM_SLIP_MAIL_SEND}).`

export function distributionWriteErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.statusCode === 403) return DISTRIBUTION_WRITE_ACCESS_MESSAGE
  return error instanceof Error && error.message ? error.message : fallback
}

interface DistributionReasonDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  submitText: string
  isLoading?: boolean
  /** Shows a mandatory checkbox with this label (e.g. resend of an item excluded for a shared address). */
  confirmLabel?: string
  /** Rejects on failure: the dialog stays open and shows the message. */
  onConfirm: (reason: string, confirmed: boolean) => Promise<void>
}

/**
 * Reason prompt for cancel / retry-failed / resend (T226, D-123 (5)): the reason is mandatory (5..500 characters, audited).
 * Mounted only while open, so the text and the checkbox reset on every open. Queue only: nothing is sent from here.
 */
export function DistributionReasonDialog({ open, ...rest }: DistributionReasonDialogProps) {
  if (!open) return null
  return <ReasonBody {...rest} />
}

function ReasonBody({
  onOpenChange,
  title,
  description,
  submitText,
  isLoading,
  confirmLabel,
  onConfirm,
}: Omit<DistributionReasonDialogProps, "open">) {
  const [reason, setReason] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState("")
  const trimmed = reason.trim()
  const valid = isValidDistributionReason(reason)
  const canSubmit = valid && (!confirmLabel || confirmed)

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      submitText={submitText}
      isLoading={isLoading}
      submitDisabled={!canSubmit}
      onSubmit={async () => {
        if (!canSubmit) return
        setError("")
        try {
          await onConfirm(trimmed, confirmed)
          onOpenChange(false)
        } catch (e) {
          setError(distributionWriteErrorMessage(e, "Permintaan gagal"))
        }
      }}
    >
      <div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="distribution-reason">{`Alasan (${DISTRIBUTION_REASON_MIN}-${DISTRIBUTION_REASON_MAX} karakter)`}</Label>
          <Textarea
            id="distribution-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={DISTRIBUTION_REASON_MAX}
            aria-invalid={reason.length > 0 && !valid}
          />
          {reason.length > 0 && !valid && (
            <p role="alert" className="text-sm text-destructive">
              {`Alasan minimal ${DISTRIBUTION_REASON_MIN} karakter (${trimmed.length}/${DISTRIBUTION_REASON_MIN}).`}
            </p>
          )}
        </div>
        {confirmLabel && (
          <div className="flex items-center gap-2">
            <Checkbox id="distribution-confirm" checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
            <Label htmlFor="distribution-confirm" className="text-sm">
              {confirmLabel}
            </Label>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </FormDialog>
  )
}
