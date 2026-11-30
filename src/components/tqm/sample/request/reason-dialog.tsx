"use client"

import { useState } from "react"

import { FormDialog } from "@/components/shared"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

/** Collects a reason (required) or an optional note, then calls onConfirm. */
export function ReasonDialog({ open, onOpenChange, title, description, label, required, isLoading, submitText, onConfirm }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; label: string
  required?: boolean; isLoading?: boolean; submitText: string; onConfirm: (reason: string) => void
}) {
  const [text, setText] = useState("")
  const trimmed = text.trim()
  return (
    <FormDialog open={open} onOpenChange={(o) => { if (!o) setText(""); onOpenChange(o) }} title={title} description={description}
      isLoading={isLoading} submitText={submitText} onSubmit={() => { if (!required || trimmed) onConfirm(trimmed) }}>
      <div className="space-y-2">
        <Label htmlFor="reason-text">{label}{required && " (required)"}</Label>
        <Textarea id="reason-text" value={text} maxLength={2000} required={required} aria-invalid={required && !trimmed} onChange={(e) => setText(e.target.value)} />
      </div>
    </FormDialog>
  )
}
