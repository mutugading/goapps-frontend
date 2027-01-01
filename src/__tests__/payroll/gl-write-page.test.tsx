// T136: write actions on /hr/payroll/gl (D-98 (7)): Add/Edit/Close of setup rows, Add/Edit/Delete of group map rows;
// hidden without payroll.gl.setup.update; backend errors (CONFLICT) shown as sent; tables reload after success.
// T256 (D-133 (3)): setup Add/Edit/Close submit a change with a reason; pending changes are approved/rejected in a panel.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
const apiPost = vi.fn()
const apiPut = vi.fn()
const apiDelete = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    apiClient: {
      get: (...a: unknown[]) => apiGet(...a),
      post: (...a: unknown[]) => apiPost(...a),
      put: (...a: unknown[]) => apiPut(...a),
      delete: (...a: unknown[]) => apiDelete(...a),
    },
  }
})

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { userId: "u-me" } }) }))

const toastError = vi.fn()
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }))

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

import { ApiError } from "@/lib/api"
import GLPageClient from "@/app/(dashboard)/hr/payroll/gl/gl-page-client"

const WRITE = "payroll.gl.setup.update"
const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const setupRow = {
  id: 7,
  companyId: 1,
  division: "SOLO",
  journalType: "GAJI",
  glGroup: "G1",
  costGroup: "",
  componentSysid: 0,
  lineKind: "COMPONENT",
  accountMain: "5101",
  accountSub: "",
  subFromEmployee: false,
  drcr: "D",
  description: "Gaji pokok",
  validFrom: 202601,
  validTo: 0,
}
const groupMapRow = { companyId: 1, division: "SOLO", level: "L3", glGroup: "GRP-A", deptCode: "D01" }

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const glCalls = (part: string) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => u.includes(`/gl/${part}`))

beforeEach(() => {
  vi.clearAllMocks()
  perms.list = [WRITE]
  urlState.initial = { company: "1" }
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (url.includes("/gl/setups")) return { base: OK, data: [setupRow], nextCursor: "" }
    if (url.includes("/gl/group-maps")) return { base: OK, data: [groupMapRow], nextCursor: "" }
    return { base: OK, data: [], nextCursor: "" }
  })
  apiPost.mockResolvedValue({ base: OK, data: setupRow })
  apiPut.mockResolvedValue({ base: OK, data: setupRow })
  apiDelete.mockResolvedValue({ base: OK })
})

describe("GL setup write actions", () => {
  it("hides every write action without payroll.gl.setup.update", async () => {
    perms.list = []
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    expect(screen.queryByRole("button", { name: "Add setup" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull()
    await userEvent.click(screen.getByRole("tab", { name: "Group map" }))
    await screen.findByText("GRP-A")
    expect(screen.queryByRole("button", { name: "Add mapping" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull()
  })

  it("does not offer Add before a company is selected", async () => {
    urlState.initial = {}
    wrap(<GLPageClient />)
    await screen.findByText("Select a company to list its rows.")
    expect(screen.queryByRole("button", { name: "Add setup" })).toBeNull()
  })

  it("adds a setup row and reloads the table", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    const before = glCalls("setups").length
    await user.click(screen.getByRole("button", { name: "Add setup" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText("GL group"), "G2")
    await user.type(within(dialog).getByLabelText("Account (main)"), "6101")
    await user.type(within(dialog).getByLabelText("Valid from (YYYYMM, open-ended; close it later)"), "202701")
    await user.type(within(dialog).getByLabelText("Reason (for the approver)"), "akun baru")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
    const [url, body] = apiPost.mock.calls[0] as [string, Record<string, unknown>]
    expect(url).toBe("/api/v1/payroll/gl/setups")
    expect(body).toMatchObject({
      companyId: 1,
      division: "SOLO",
      journalType: "GAJI",
      glGroup: "G2",
      lineKind: "PAYABLE",
      accountMain: "6101",
      drcr: "D",
      validFrom: 202701,
      reason: "akun baru",
    })
    expect(body).not.toHaveProperty("validTo")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(glCalls("setups").length).toBeGreaterThan(before))
  })

  it("validates the add form before calling the backend", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Add setup" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    expect(await within(dialog).findByText("GL group is required")).toBeTruthy()
    expect(within(dialog).getByText("Reason is required")).toBeTruthy()
    expect(within(dialog).getByText("Account is required")).toBeTruthy()
    expect(within(dialog).getByText("Valid from must be YYYYMM")).toBeTruthy()
    expect(apiPost).not.toHaveBeenCalled()
  })

  it("shows a CONFLICT from the backend as sent and keeps the dialog open", async () => {
    apiPost.mockRejectedValueOnce(new ApiError("GL setup overlaps an existing row", 409))
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Add setup" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText("GL group"), "G1")
    await user.type(within(dialog).getByLabelText("Account (main)"), "5101")
    await user.type(within(dialog).getByLabelText("Valid from (YYYYMM, open-ended; close it later)"), "202601")
    await user.type(within(dialog).getByLabelText("Reason (for the approver)"), "r")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    expect(await within(dialog).findByText("GL setup overlaps an existing row")).toBeTruthy()
    expect(toastError).toHaveBeenCalledWith("GL setup overlaps an existing row")
    expect(screen.getByRole("dialog")).toBeTruthy()
  })

  it("edits only the mutable fields of a setup row (PUT by id)", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).queryByLabelText("GL group")).toBeNull()
    const main = within(dialog).getByLabelText("Account (main)")
    expect((main as HTMLInputElement).value).toBe("5101")
    await user.clear(main)
    await user.type(main, "5102")
    await user.type(within(dialog).getByLabelText("Reason (for the approver)"), "ganti")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    const [url, body] = apiPut.mock.calls[0] as [string, Record<string, unknown>]
    expect(url).toBe("/api/v1/payroll/gl/setups/7")
    expect(body).toMatchObject({ accountMain: "5102", drcr: "D", description: "Gaji pokok", subFromEmployee: false, reason: "ganti" })
    expect(body).not.toHaveProperty("id")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("closes a setup row with valid_to and rejects a month before valid_from", async () => {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Close" }))
    const dialog = await screen.findByRole("dialog")
    const input = within(dialog).getByLabelText("Valid to (YYYYMM)")
    await user.type(input, "202512")
    await user.type(within(dialog).getByLabelText("Reason (for the approver)"), "tutup")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    expect(await within(dialog).findByText(/on or after 2026-01/)).toBeTruthy()
    expect(apiPost).not.toHaveBeenCalled()
    await user.clear(input)
    await user.type(input, "202612")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/v1/payroll/gl/setups/7/close", { validTo: 202612, reason: "tutup" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("lists pending changes and approves / rejects (note required) with the write permission", async () => {
    const change = { id: 31, companyId: 1, division: "SOLO", action: "UPSERT", journalType: "GAJI", glGroup: "G9", lineKind: "PAYABLE",
      accountMain: "7101", drcr: "C", effectiveYymm: 202702, reason: "akun baru Z", status: "PENDING", requestedBy: "u1" }
    apiGet.mockImplementation(async (url: string) => {
      if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
      if (url.includes("/gl/setup-changes")) return { base: OK, data: [change] }
      if (url.includes("/gl/setups")) return { base: OK, data: [setupRow], nextCursor: "" }
      return { base: OK, data: [], nextCursor: "" }
    })
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    expect(await screen.findByText("akun baru Z")).toBeTruthy()
    expect(glCalls("setup-changes")[0]).toContain("division=SOLO")
    await user.click(screen.getByRole("button", { name: "Approve" }))
    const confirm = await screen.findByRole("alertdialog")
    expect(apiPost).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole("button", { name: "Approve" }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/v1/payroll/gl/setup-changes/31/approve", { note: "" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await user.click(screen.getByRole("button", { name: "Reject" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Reject" }))
    expect(await within(dialog).findByText("A note is required")).toBeTruthy()
    await user.type(within(dialog).getByLabelText("Note"), "salah akun")
    await user.click(within(dialog).getByRole("button", { name: "Reject" }))
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith("/api/v1/payroll/gl/setup-changes/31/reject", { note: "salah akun" }))
  })

  it("suggests the month after the last APPROVED/CLOSED period as the effective period of an edit", async () => {
    apiGet.mockImplementation(async (url: string) => {
      if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
      if (url.includes("/payroll/periods")) return { base: OK, data: [{ yymm: 202612, division: "SOLO", status: "CLOSED" }, { yymm: 202701, division: "SOLO", status: "OPEN" }] }
      if (url.includes("/gl/setups")) return { base: OK, data: [setupRow], nextCursor: "" }
      return { base: OK, data: [], nextCursor: "" }
    })
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await screen.findByText("Gaji pokok")
    await user.click(screen.getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog")
    const eff = within(dialog).getByLabelText(/Effective from/) as HTMLInputElement
    await waitFor(() => expect(eff.value).toBe("202701"))
    await user.type(within(dialog).getByLabelText("Reason (for the approver)"), "ganti")
    await user.click(within(dialog).getByRole("button", { name: "Submit for approval" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    expect(apiPut.mock.calls[0][1]).toMatchObject({ effectiveYymm: 202701, reason: "ganti" })
  })

  it("hides Approve on the user's own change and shows decided changes with their note", async () => {
    const own = { id: 32, companyId: 1, division: "JAKARTA", action: "DISABLE", journalType: "GAJI", glGroup: "G8", lineKind: "PAYABLE",
      effectiveYymm: 202703, reason: "tutup G8", status: "PENDING", requestedBy: "U-ME " }
    const done = { ...own, id: 33, status: "REJECTED", requestedBy: "u1", decidedBy: "u2", decisionNote: "bukan sekarang" }
    apiGet.mockImplementation(async (url: string) => {
      if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
      if (url.includes("/gl/setup-changes")) return { base: OK, data: url.includes("status=REJECTED") ? [done] : [own] }
      if (url.includes("/gl/setups")) return { base: OK, data: [setupRow], nextCursor: "" }
      return { base: OK, data: [], nextCursor: "" }
    })
    urlState.initial = { company: "1", division: "JAKARTA" }
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    expect(await screen.findByText("tutup G8")).toBeTruthy()
    expect(glCalls("setup-changes")[0]).toContain("division=JAKARTA")
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull()
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy()
    await user.selectOptions(screen.getByLabelText("Status of setup changes"), "REJECTED")
    expect(await screen.findByText("bukan sekarang")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull()
  })
})

describe("GL group map write actions", () => {
  async function openGroupMapTab() {
    const user = userEvent.setup()
    wrap(<GLPageClient />)
    await user.click(await screen.findByRole("tab", { name: "Group map" }))
    await screen.findByText("GRP-A")
    return user
  }

  it("puts a new mapping with an empty department as the all-departments row", async () => {
    const user = await openGroupMapTab()
    await user.click(screen.getByRole("button", { name: "Add mapping" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText("Level"), "L4")
    await user.type(within(dialog).getByLabelText("GL group"), "GRP-B")
    await user.click(within(dialog).getByRole("button", { name: "Add" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    const [url, body] = apiPut.mock.calls[0] as [string, Record<string, unknown>]
    expect(url).toBe("/api/v1/payroll/gl/group-maps")
    expect(body).toMatchObject({ companyId: 1, division: "SOLO", level: "L4", glGroup: "GRP-B" })
    expect(body.deptCode).toBeUndefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("edits the GL group of an existing key (key fields locked)", async () => {
    const user = await openGroupMapTab()
    await user.click(screen.getByRole("button", { name: "Edit" }))
    const dialog = await screen.findByRole("dialog")
    expect((within(dialog).getByLabelText("Level") as HTMLInputElement).disabled).toBe(true)
    const group = within(dialog).getByLabelText("GL group")
    await user.clear(group)
    await user.type(group, "GRP-Z")
    await user.click(within(dialog).getByRole("button", { name: "Save" }))
    await waitFor(() => expect(apiPut).toHaveBeenCalledTimes(1))
    expect(apiPut.mock.calls[0][1]).toMatchObject({ level: "L3", deptCode: "D01", glGroup: "GRP-Z" })
  })

  it("asks for confirmation before deleting and sends the key in the query", async () => {
    const user = await openGroupMapTab()
    await user.click(screen.getByRole("button", { name: "Delete" }))
    const dialog = await screen.findByRole("alertdialog")
    expect(within(dialog).getByText(/SOLO \/ L3 \/ D01/)).toBeTruthy()
    expect(apiDelete).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(apiDelete).toHaveBeenCalledTimes(1))
    const url = String(apiDelete.mock.calls[0][0])
    expect(url).toContain("/api/v1/payroll/gl/group-maps?")
    expect(url).toContain("company_id=1")
    expect(url).toContain("level=L3")
    expect(url).toContain("dept_code=D01")
  })

  it("shows a backend error on delete as a toast", async () => {
    apiDelete.mockRejectedValueOnce(new ApiError("not allowed", 409))
    const user = await openGroupMapTab()
    await user.click(screen.getByRole("button", { name: "Delete" }))
    const dialog = await screen.findByRole("alertdialog")
    await user.click(within(dialog).getByRole("button", { name: "Delete" }))
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("not allowed"))
  })
})
