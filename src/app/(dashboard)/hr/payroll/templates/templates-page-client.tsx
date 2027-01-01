"use client"

// Component template per level (T116, D-94 (5)): the level is typed by the user (no list RPC) and submitted explicitly.
// Empty level = initial state; a level without template = empty message.

import { useState } from "react"
import { Search } from "lucide-react"

import { PageHeader } from "@/components/common/page-header"
import { TemplateTable } from "@/components/payroll"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { usePayrollComponentTemplate } from "@/hooks/payroll"
import { ApiError } from "@/lib/api"

export default function TemplatesPageClient() {
  const [input, setInput] = useState("")
  const [level, setLevel] = useState("")
  const query = usePayrollComponentTemplate(level)
  const items = query.data?.items ?? []
  const forbidden = query.error instanceof ApiError && query.error.statusCode === 403
  const notFound = query.error instanceof ApiError && query.error.statusCode === 404

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setLevel(input.trim())
  }

  return (
    <div>
      <PageHeader title="Payroll Templates" subtitle="Components a level receives on create or level change (read-only)" />
      <Card>
        <CardHeader>
          <CardTitle>Template per level</CardTitle>
          <CardDescription>Type a level and search.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={submit} className="flex items-center gap-2">
            <Input
              aria-label="Level"
              placeholder="Level"
              className="w-[200px]"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={input.trim() === ""}>
              <Search className="mr-2 h-4 w-4" />
              Show template
            </Button>
          </form>
          {level === "" && <p className="text-sm text-muted-foreground">Enter a level to see its template.</p>}
          {level !== "" && query.isLoading && <div className="h-24 animate-pulse rounded-md bg-muted" />}
          {query.isError && !notFound && (
            <p role="alert" className="text-sm text-destructive">
              {forbidden
                ? "You do not have access to component templates (payroll.master.template.view)."
                : query.error instanceof Error
                  ? query.error.message
                  : "Failed to load template"}
            </p>
          )}
          {level !== "" && !query.isLoading && (notFound || (!query.isError && items.length === 0)) && (
            <p className="text-sm text-muted-foreground">No template found for level {level}.</p>
          )}
          {items.length > 0 && <TemplateTable items={items} />}
        </CardContent>
      </Card>
    </div>
  )
}
