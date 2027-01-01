// T210: tab "Export layout" on /hr/payroll/gl (D-116 (5)): read-only without payroll.gl.setup.update; with it, reorder +
// edit header + save (whole layout in one PUT), client validation like the backend, backend error shown as sent.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
const apiPut = vi.fn()
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { userId: "u-me" } }) }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a), put: (...a: unknown[]) => apiPut(...a) } }
})
const toastError = vi.fn()
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }))

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))
const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) => useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import GLPageClient from "@/app/(dashboard)/hr/payroll/gl/gl-page-client"
import { GL_LAYOUT_FIELD_KEYS, glLayoutHeaderError, moveGLLayoutColumn } from "@/components/payroll"

const WRITE = "payroll.gl.setup.update"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const HEADERS = ["No.", "Processing Month", "Dept", "Status", "Level Status", "MGT MB Contract", "Main Account", "Sub Account", "Dr / Cr", "Description", "FC Amount", "Exchange Rate", "LC Amount"]
const layout = GL_LAYOUT_FIELD_KEYS.map((k, i) => ({ position: i + 1, fieldKey: k, header: HEADERS[i] }))

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const bodyRows = () => screen.getAllByRole("row").slice(1)

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = [WRITE]
  urlState.initial = { tab: "layout" }
  apiGet.mockImplementation(async (url: string) => {
    if (url.includes("/gl/layout")) return { base: OK, data: layout }
    return { base: OK, data: [], nextCursor: "" }
  })
  apiPut.mockResolvedValue({ base: OK, data: layout })
})

describe("pure layout helpers", () => {
  it("validates headers like the backend", () => {
    expect(glLayoutHeaderError("No.")).toBe("")
    expect(glLayoutHeaderError("é".repeat(60))).toBe("")
    expect(glLayoutHeaderError("a-b")).toBe("")
    for (const h of ["", "   ", "x".repeat(61), "a\tb", "=1", "+1", "-1", "@a", "  =1"]) expect(glLayoutHeaderError(h)).not.toBe("")
  })
  it("moves a column and ignores moves past the ends", () => {
    expect(moveGLLayoutColumn([1, 2, 3], 1, -1)).toEqual([2, 1, 3])
    expect(moveGLLayoutColumn([1, 2, 3], 1, 1)).toEqual([1, 3, 2])
    expect(moveGLLayoutColumn([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
    expect(moveGLLayoutColumn([1, 2, 3], 2, 1)).toEqual([1, 2, 3])
  })
})

describe("Export layout tab", () => {
  it("lists the 13 columns read-only without payroll.gl.setup.update", async () => {
    perms.list = []
    wrap(<GLPageClient />)
    await screen.findByText("Processing Month")
    expect(bodyRows()).toHaveLength(13)
    expect(screen.queryByRole("button", { name: "Save layout" })).toBeNull()
    expect(screen.queryByRole("button", { name: /Move .* up/ })).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(apiGet.mock.calls.some((c) => /^\/api\/v1\/payroll\/gl\/layout\?journal_?[tT]ype=GAJI$/.test(String(c[0])))).toBe(true)
  })

  it("moves a column down and saves the whole layout in the new order with the edited header", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByDisplayValue("Processing Month")
    const save = screen.getByRole("button", { name: "Save layout" })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole("button", { name: "Move no down" }))
    expect(within(bodyRows()[0]).getByText("yymm")).toBeTruthy()
    expect(within(bodyRows()[1]).getByText("no")).toBeTruthy()
    const input = screen.getByLabelText("Header of dept")
    await user.clear(input)
    await user.type(input, "Departemen")
    await user.click(save)
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    const [url, body] = apiPut.mock.calls[0] as [string, { journalType: string; columns: { fieldKey: string; header: string }[] }]
    expect(url).toBe("/api/v1/payroll/gl/layout")
    expect(body.journalType).toBe("GAJI")
    expect(body.columns.map((c) => c.fieldKey)).toEqual(["yymm", "no", ...GL_LAYOUT_FIELD_KEYS.slice(2)])
    expect(body.columns[2]).toEqual({ fieldKey: "dept", header: "Departemen" })
    expect(body.columns).toHaveLength(13)
  })

  it("moving up/down is disabled at the ends", async () => {
    wrap(<GLPageClient />)
    await screen.findByDisplayValue("Processing Month")
    expect((screen.getByRole("button", { name: "Move no up" }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "Move lc down" }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("refuses an invalid header on the client (no PUT) and shows the reason", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByDisplayValue("Processing Month")
    const input = screen.getByLabelText("Header of yymm")
    await user.clear(input)
    await user.type(input, "=SUM(A1)")
    await user.click(screen.getByRole("button", { name: "Save layout" }))
    expect((await screen.findByRole("alert")).textContent).toContain("must not start with")
    expect(apiPut).not.toHaveBeenCalled()
    await user.clear(input)
    await user.click(screen.getByRole("button", { name: "Save layout" }))
    expect((await screen.findByRole("alert")).textContent).toContain("1 to 60")
    expect(apiPut).not.toHaveBeenCalled()
  })

  it("shows the backend error as sent and keeps the draft", async () => {
    const user = userEvent.setup()
    apiPut.mockRejectedValue(new ApiError("kolom 2: header harus 1..60 karakter", 400))
    wrap(<GLPageClient />)
    await screen.findByDisplayValue("Processing Month")
    await user.click(screen.getByRole("button", { name: "Move no down" }))
    await user.click(screen.getByRole("button", { name: "Save layout" }))
    expect((await screen.findByText("kolom 2: header harus 1..60 karakter", { selector: "p" })).textContent).toBeTruthy()
    expect(within(bodyRows()[1]).getByText("no")).toBeTruthy()
  })

  it("discards the draft", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByDisplayValue("Processing Month")
    await user.click(screen.getByRole("button", { name: "Move no down" }))
    await user.click(screen.getByRole("button", { name: "Discard changes" }))
    expect(within(bodyRows()[0]).getByText("no")).toBeTruthy()
  })

  it("shows an access message on 403", async () => {
    apiGet.mockImplementation(async (url: string) => {
      if (url.includes("/gl/layout")) throw new ApiError("forbidden", 403)
      return { base: OK, data: [], nextCursor: "" }
    })
    wrap(<GLPageClient />)
    expect((await screen.findByRole("alert")).textContent).toContain("do not have access")
  })

  it("is reachable as a tab", async () => {
    urlState.initial = {}
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await user.click(await screen.findByRole("tab", { name: "Export layout" }))
    expect(await screen.findByDisplayValue("Processing Month")).toBeTruthy()
  })
})
