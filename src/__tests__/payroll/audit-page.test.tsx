// T159: /hr/payroll/audit: filters -> query string, before/after + changed keys, cursor, 403, read-only.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a) } }
})

const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import AuditPageClient from "@/app/(dashboard)/hr/payroll/audit/audit-page-client"
import { diffAuditJson } from "@/components/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const log = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  at: "2026-12-10T03:04:05Z",
  actor: `user${id}`,
  action: "period.close",
  entity: "period",
  entityKey: `202611-${id}`,
  division: "SOLO",
  beforeJson: "",
  afterJson: "",
  ip: "10.0.0.1",
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const auditCalls = () => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => /\/audit-logs\?/.test(u))

function mockApi(audit?: (url: string) => unknown) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    return (audit ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
})

describe("AuditPageClient", () => {
  it("asks for a company before listing and has no write buttons", async () => {
    mockApi()
    wrap(<AuditPageClient />)
    expect(await screen.findByText("Select a company to list its audit log.")).toBeTruthy()
    expect(auditCalls()).toHaveLength(0)
    for (const name of [/create/i, /save/i, /delete/i]) expect(screen.queryByRole("button", { name })).toBeNull()
  })

  it("turns the filters in the URL into the query string", async () => {
    urlState.initial = {
      company: "1",
      division: "SOLO",
      entity: "period",
      entityKey: "202611",
      action: "period.close",
      actor: "hr.admin",
      from: "2026-12-01",
      to: "2026-12-10",
    }
    mockApi(() => ({ base: OK, data: [log(9)], nextCursor: "" }))
    wrap(<AuditPageClient />)
    expect(await screen.findByText("user9")).toBeTruthy()
    const url = auditCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("division=SOLO")
    expect(url).toContain("entity=period")
    expect(url).toContain("entity_key=202611")
    expect(url).toContain("action=period.close")
    expect(url).toContain("actor=hr.admin")
    expect(url).toContain("from=2026-12-01T00%3A00%3A00%2B07%3A00")
    expect(url).toContain("to=2026-12-10T23%3A59%3A59%2B07%3A00")
    expect(url).toContain("limit=50")
  })

  it("typing in the actor filter refetches with the new value", async () => {
    urlState.initial = { company: "1" }
    mockApi(() => ({ base: OK, data: [log(9)], nextCursor: "" }))
    const user = userEvent.setup()
    wrap(<AuditPageClient />)
    await screen.findByText("user9")
    expect(auditCalls()[0]).not.toContain("actor=")
    await user.type(screen.getByLabelText("Actor"), "bob")
    await waitFor(() => expect(auditCalls().some((u) => u.includes("actor=bob"))).toBe(true))
  })

  it("opens a row: formatted before/after JSON and the changed keys", async () => {
    urlState.initial = { company: "1" }
    mockApi(() => ({
      base: OK,
      data: [log(9, { beforeJson: '{"status":"OPEN","note":"x","same":1}', afterJson: '{"status":"CLOSED","same":1,"closed_by":"u1"}' })],
      nextCursor: "",
    }))
    const user = userEvent.setup()
    wrap(<AuditPageClient />)
    await user.click(await screen.findByRole("button", { name: "Detail audit 9" }))
    expect(await screen.findByText("Audit #9")).toBeTruthy()
    expect(screen.getByLabelText("Before JSON").textContent).toContain('"status": "OPEN"')
    expect(screen.getByLabelText("After JSON").textContent).toContain('"status": "CLOSED"')
    expect(screen.getByText("Changed keys")).toBeTruthy()
    expect(screen.getByText("status")).toBeTruthy()
    expect(screen.getByText("note")).toBeTruthy()
    expect(screen.getByText("closed_by")).toBeTruthy()
    expect(screen.queryByText("same")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Close detail" }))
    await waitFor(() => expect(screen.queryByText("Audit #9")).toBeNull())
  })

  it("loads the next page with the cursor and appends rows", async () => {
    urlState.initial = { company: "1" }
    mockApi((url) =>
      url.includes("cursor=c1") ? { base: OK, data: [log(5)], nextCursor: "" } : { base: OK, data: [log(9)], nextCursor: "c1" }
    )
    const user = userEvent.setup()
    wrap(<AuditPageClient />)
    await screen.findByText("user9")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("user5")
    expect(screen.getByText("user9")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("shows an access message on 403", async () => {
    urlState.initial = { company: "1" }
    mockApi(() => {
      throw new ApiError("forbidden", 403)
    })
    wrap(<AuditPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
    expect(alert.textContent).toContain("payroll.audit.log.view")
  })
})

describe("diffAuditJson", () => {
  it("treats empty as an empty object and reports added/removed/changed keys sorted", () => {
    expect(diffAuditJson("", '{"b":1,"a":2}')).toEqual([
      { key: "a", kind: "added", before: "", after: "2" },
      { key: "b", kind: "added", before: "", after: "1" },
    ])
    expect(diffAuditJson('{"a":1,"b":2}', '{"a":3}')).toEqual([
      { key: "a", kind: "changed", before: "1", after: "3" },
      { key: "b", kind: "removed", before: "2", after: "" },
    ])
  })

  it("returns null for invalid JSON or non-object values", () => {
    expect(diffAuditJson("not json", "{}")).toBeNull()
    expect(diffAuditJson("[1]", "[2]")).toBeNull()
  })
})
