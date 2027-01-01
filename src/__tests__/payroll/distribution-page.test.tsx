// T142: /hr/payroll/distribution: batch list, filters -> query string, detail + items, cursor, 403.
import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"

const apiGet = vi.fn()
const apiPost = vi.fn()
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { get: (...a: unknown[]) => apiGet(...a), post: (...a: unknown[]) => apiPost(...a) } }
})

// URL state replaced by plain React state; `urlState.initial` stands for the query string the page is opened with.
const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"
import { ApiError } from "@/lib/api"
import DistributionPageClient from "@/app/(dashboard)/hr/payroll/distribution/distribution-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

const batch = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  companyId: 1,
  division: "SOLO",
  docType: "SLIP_GAJI",
  yymm: 202611,
  status: "DONE",
  total: 10,
  sent: 8,
  failed: 1,
  blocked: 1,
  isRevision: false,
  supersedesBatchId: 0,
  thrEventId: 0,
  scheduledAt: "",
  createdBy: "hr.admin",
  createdAt: "2026-12-02T03:04:05Z",
  finishedAt: "",
  ...extra,
})

const item = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  nik: `N${id}`,
  nama: `Nama ${id}`,
  emailMasked: "a***@x.com",
  status: "SENT",
  attempts: 1,
  sentAt: "",
  lastError: "",
  resendReason: "",
  ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const calls = (re: RegExp) => apiGet.mock.calls.map((c) => String(c[0])).filter((u) => re.test(u))
const listCalls = () => calls(/\/distributions\?/)
const itemCalls = () => calls(/\/distributions\/\d+\/items/)

interface Mocks {
  batches?: (url: string) => unknown
  detail?: (url: string) => unknown
  items?: (url: string) => unknown
}

function mockApi(m: Mocks = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (/\/distributions\/\d+\/items/.test(url)) return (m.items ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
    if (/\/distributions\/\d+$/.test(url)) return (m.detail ?? (() => ({ base: OK, data: batch(7), statusCounts: {} })))(url)
    return (m.batches ?? (() => ({ base: OK, data: [], nextCursor: "" })))(url)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = {}
  perms.list = []
})

describe("DistributionPageClient", () => {
  it("asks for a company before listing and has no write buttons without payroll.slip.mail.send", async () => {
    mockApi()
    wrap(<DistributionPageClient />)
    expect(await screen.findByText("Select a company to list its batches.")).toBeTruthy()
    expect(listCalls()).toHaveLength(0)
    expect(screen.getByText(/layanan mailer/)).toBeTruthy()
    for (const name of [/buat batch/i, /kirim ulang/i, /batalkan/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull()
    }
  })

  it("lists the batches of the company in the URL with its filters in the query string", async () => {
    urlState.initial = { company: "1", division: "SOLO", docType: "SLIP_GAJI", yymm: "2026-11", status: "DONE" }
    mockApi({ batches: () => ({ base: OK, data: [batch(7), batch(6, { status: "CANCELLED", yymm: 202610 })], nextCursor: "" }) })
    wrap(<DistributionPageClient />)
    expect(await screen.findByText("#7")).toBeTruthy()
    expect(screen.getByText("#6")).toBeTruthy()
    expect(screen.getByText("2026-11")).toBeTruthy()
    expect(screen.getByText("CANCELLED")).toBeTruthy()
    expect(screen.getAllByText("8 / 10")).toHaveLength(2)
    const url = listCalls()[0]
    expect(url).toContain("company_id=1")
    expect(url).toContain("division=SOLO")
    expect(url).toContain("doc_type=SLIP_GAJI")
    expect(url).toContain("yymm=202611")
    expect(url).toContain("status=DONE")
  })

  it("turns the period filter into the query string", async () => {
    urlState.initial = { company: "1" }
    mockApi({ batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }) })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("#7")
    await user.type(screen.getByLabelText("Period (yyyymm)"), "202612")
    await waitFor(() => expect(listCalls().some((u) => u.includes("yymm=202612"))).toBe(true))
  })

  it("loads the next batch page with the cursor and appends rows", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      batches: (url) =>
        url.includes("cursor=c1")
          ? { base: OK, data: [batch(5)], nextCursor: "" }
          : { base: OK, data: [batch(7)], nextCursor: "c1" },
    })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("#7")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("#5")
    expect(screen.getByText("#7")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
  })

  it("opens a batch: progress, counts per status and masked items; clicking a count filters the items", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }),
      detail: () => ({ base: OK, data: batch(7), statusCounts: { SENT: 8, FAILED: 1, BLOCKED_NO_EMAIL: 1 } }),
      items: (url) =>
        url.includes("status=FAILED")
          ? { base: OK, data: [item(2, { status: "FAILED", lastError: "boom to ***@x.com" })], nextCursor: "" }
          : { base: OK, data: [item(1), item(2, { status: "FAILED", lastError: "boom to ***@x.com" })], nextCursor: "" },
    })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await user.click(await screen.findByRole("button", { name: "Detail batch 7" }))
    expect(await screen.findByText("Batch #7")).toBeTruthy()
    expect(await screen.findByRole("progressbar", { name: "Sent progress" })).toBeTruthy()
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("80")
    expect(screen.getByRole("button", { name: "SENT: 8" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "BLOCKED_NO_EMAIL: 1" })).toBeTruthy()
    expect((await screen.findByText("Nama 1")).textContent).toBe("Nama 1")
    expect(screen.getAllByText("a***@x.com")).toHaveLength(2)
    expect(screen.getByText("boom to ***@x.com")).toBeTruthy()
    expect(calls(/\/distributions\/7$/)).toHaveLength(1)
    expect(itemCalls()[0]).toBe("/api/v1/payroll/distributions/7/items?limit=50")

    await user.click(screen.getByRole("button", { name: "FAILED: 1" }))
    await waitFor(() => expect(itemCalls().some((u) => u.includes("status=FAILED"))).toBe(true))
    await waitFor(() => expect(screen.queryByText("Nama 1")).toBeNull())
  })

  it("loads the next items page with the cursor", async () => {
    urlState.initial = { company: "1", batch: "7" }
    mockApi({
      batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }),
      items: (url) =>
        url.includes("cursor=i1")
          ? { base: OK, data: [item(3)], nextCursor: "" }
          : { base: OK, data: [item(1)], nextCursor: "i1" },
    })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("Nama 1")
    await user.click(screen.getByRole("button", { name: "Load more" }))
    await screen.findByText("Nama 3")
    expect(screen.getByText("Nama 1")).toBeTruthy()
    expect(itemCalls().some((u) => u.includes("cursor=i1"))).toBe(true)
  })

  it("closes the detail", async () => {
    urlState.initial = { company: "1", batch: "7" }
    mockApi({ batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }) })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("Batch #7")
    await user.click(screen.getByRole("button", { name: "Close detail" }))
    expect(screen.queryByText("Batch #7")).toBeNull()
  })

  it("shows an access message on 403 in the list", async () => {
    urlState.initial = { company: "1" }
    mockApi({
      batches: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    wrap(<DistributionPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
  })

  it("shows an access message on 403 in the detail and in the items", async () => {
    urlState.initial = { company: "1", batch: "7" }
    mockApi({
      batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }),
      detail: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    const first = wrap(<DistributionPageClient />)
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toContain("do not have access")
    expect(within(alert.closest("[data-slot=card]") as HTMLElement).getByText("Batch #7")).toBeTruthy()

    first.unmount()
    apiGet.mockReset()
    mockApi({
      batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }),
      items: () => {
        throw new ApiError("forbidden", 403)
      },
    })
    const { unmount } = wrap(<DistributionPageClient />)
    await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("do not have access"))).toBe(true))
    unmount()
  })

  it("opens the pre-check dialog prefilled from the filters and jumps to the existing batch it reports (T143)", async () => {
    urlState.initial = { company: "1", division: "SOLO", yymm: "2026-11" }
    mockApi({ batches: () => ({ base: OK, data: [], nextCursor: "" }), detail: () => ({ base: OK, data: batch(42), statusCounts: {} }) })
    apiPost.mockResolvedValue({
      base: OK, total: 3, queued: 2, noEmail: 1, noBirthDate: 0, duplicateEmail: 0,
      noEmailNiks: ["N9"], noBirthDateNiks: [], duplicateEmailNiks: [], existingBatchId: 42,
    })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await user.click(await screen.findByRole("button", { name: "Pre-check" }))
    expect(apiPost).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    await screen.findByText("Ready to send")
    expect(apiPost.mock.calls[0][1]).toEqual({ companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: false })
    await user.click(screen.getByRole("button", { name: "Open batch #42" }))
    expect(await screen.findByText("Batch #42")).toBeTruthy()
    expect(screen.queryByText("Slip distribution pre-check")).toBeNull()
  })

  describe("Unduh laporan (T146)", () => {
    const openBatch = async () => {
      urlState.initial = { company: "1", batch: "7" }
      mockApi({ batches: () => ({ base: OK, data: [batch(7)], nextCursor: "" }) })
      wrap(<DistributionPageClient />)
      return screen.findByRole("button", { name: /Unduh laporan/ })
    }

    it("fetches the report URL of the open batch and saves the file, disabled while downloading", async () => {
      let release: (r: Response) => void = () => {}
      const fetchMock = vi.fn(() => new Promise<Response>((r) => (release = r)))
      vi.stubGlobal("fetch", fetchMock)
      URL.createObjectURL = vi.fn(() => "blob:x")
      URL.revokeObjectURL = vi.fn()
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
      const user = userEvent.setup()
      const btn = await openBatch()
      await user.click(btn)
      expect(fetchMock).toHaveBeenCalledWith("/api/v1/payroll/distributions/7/report")
      await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(true))
      release(new Response(new Blob(["x"]), { status: 200, headers: { "Content-Disposition": 'attachment; filename="distribusi_SOLO_2611_batch7.xlsx"' } }))
      await waitFor(() => expect(toast.success).toHaveBeenCalled())
      expect((btn as HTMLButtonElement).disabled).toBe(false)
      expect(click).toHaveBeenCalledTimes(1)
      click.mockRestore()
    })

    it("shows the backend message as is, and a fixed access message on 403", async () => {
      const user = userEvent.setup()
      const btn = await openBatch()
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ base: { message: "batch not found" } }), { status: 404 }))))
      await user.click(btn)
      await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith("batch not found"))
      vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify({ base: { message: "denied" } }), { status: 403 }))))
      await user.click(btn)
      await waitFor(() => expect(vi.mocked(toast.error).mock.calls.at(-1)?.[0]).toMatch(/tidak punya akses/))
    })
  })
})
