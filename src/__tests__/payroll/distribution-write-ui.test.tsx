// T226: write buttons on /hr/payroll/distribution (D-123 (4)(5)): hidden without payroll.slip.mail.send, mandatory reason
// (>= 5), stable Idempotency-Key per dialog, duplicate-email checkbox, 403 message. Queue only: nothing here sends mail.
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

const perms = vi.hoisted(() => ({ list: [] as string[] }))
vi.mock("@/lib/hooks/use-permission", () => ({
  usePermission: () => ({ hasPermission: (c: string) => perms.list.includes(c) }),
}))

const urlState = vi.hoisted(() => ({ initial: {} as Record<string, string> }))
vi.mock("@/lib/hooks", () => ({
  useUrlState: <T extends object>({ defaultValues }: { defaultValues: T }) =>
    useState<T>({ ...defaultValues, ...urlState.initial }),
}))

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { ApiError } from "@/lib/api"
import DistributionPageClient from "@/app/(dashboard)/hr/payroll/distribution/distribution-page-client"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
const MAIL = "payroll.slip.mail.send"

const batch = (id: number, extra: Record<string, unknown> = {}) => ({
  id, companyId: 1, division: "SOLO", docType: "SLIP_GAJI", yymm: 202611, status: "DONE", total: 10, sent: 8, failed: 1, blocked: 1,
  isRevision: false, supersedesBatchId: 0, thrEventId: 0, scheduledAt: "", createdBy: "hr.admin", createdAt: "2026-12-02T03:04:05Z", finishedAt: "",
  ...extra,
})
const item = (id: number, extra: Record<string, unknown> = {}) => ({
  id, nik: `N${id}`, nama: `Nama ${id}`, emailMasked: "a***@x.com", status: "SENT", attempts: 1, sentAt: "", lastError: "", resendReason: "", ...extra,
})
const precheckResult = (extra: Record<string, unknown> = {}) => ({
  base: OK, total: 3, queued: 2, noEmail: 0, noBirthDate: 0, duplicateEmail: 1,
  noEmailNiks: [], noBirthDateNiks: [], duplicateEmailNiks: ["D1"], existingBatchId: 0, ...extra,
})

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

function mockApi(o: { batchRow?: Record<string, unknown>; counts?: Record<string, number>; items?: unknown[] } = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.endsWith("/companies")) return { base: OK, data: [{ companyId: 1, code: "MGT", name: "MGT Co" }] }
    if (/\/distributions\/\d+\/items/.test(url)) return { base: OK, data: o.items ?? [item(1), item(2, { status: "FAILED_FINAL" })], nextCursor: "" }
    if (/\/distributions\/\d+$/.test(url)) return { base: OK, data: batch(7, o.batchRow), statusCounts: o.counts ?? { SENT: 1, FAILED_FINAL: 1 } }
    return { base: OK, data: [batch(7, o.batchRow)], nextCursor: "" }
  })
}

const posts = (re: RegExp) => apiPost.mock.calls.filter((c) => re.test(String(c[0])))

beforeEach(() => {
  vi.clearAllMocks()
  urlState.initial = { company: "1", batch: "7", division: "SOLO", yymm: "2026-11" }
  perms.list = [MAIL]
})

describe("distribution write UI (T226)", () => {
  it("hides every write button without payroll.slip.mail.send", async () => {
    perms.list = []
    mockApi()
    apiPost.mockResolvedValue(precheckResult())
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("Nama 2")
    for (const name of [/batalkan/i, /kirim ulang/i]) expect(screen.queryByRole("button", { name })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Pre-check" }))
    await user.click(screen.getByRole("button", { name: "Run pre-check" }))
    await screen.findByText("Ready to send")
    expect(screen.queryByRole("button", { name: "Buat batch" })).toBeNull()
  })

  it("hides write buttons on a CANCELLED batch and disables retry when nothing failed", async () => {
    mockApi({ batchRow: { status: "CANCELLED" } })
    const first = wrap(<DistributionPageClient />)
    await screen.findByText("Nama 2")
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Kirim ulang" })).toBeNull()
    first.unmount()
    mockApi({ counts: { SENT: 2 } })
    wrap(<DistributionPageClient />)
    await screen.findByText("Nama 2")
    expect((screen.getByRole("button", { name: "Kirim ulang yang gagal" }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("cancel needs a reason of at least 5 characters, then posts it trimmed", async () => {
    mockApi()
    apiPost.mockResolvedValue({ base: OK, data: batch(7, { status: "CANCELLED" }) })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await user.click(await screen.findByRole("button", { name: "Batalkan" }))
    const dialog = await screen.findByRole("dialog")
    const submit = within(dialog).getByRole("button", { name: "Batalkan batch" }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    await user.type(within(dialog).getByLabelText(/Alasan/), "abc")
    expect(submit.disabled).toBe(true)
    expect(within(dialog).getByRole("alert").textContent).toContain("minimal 5")
    await user.type(within(dialog).getByLabelText(/Alasan/), "de  ")
    expect(submit.disabled).toBe(false)
    await user.click(submit)
    await waitFor(() => expect(posts(/\/distributions\/7\/cancel$/)).toHaveLength(1))
    expect(posts(/cancel/)[0][1]).toEqual({ reason: "abcde" })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  it("retry-failed explains the semantics and posts the reason", async () => {
    mockApi()
    apiPost.mockResolvedValue({ base: OK, data: batch(7), retried: 1 })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await user.click(await screen.findByRole("button", { name: "Kirim ulang yang gagal" }))
    const dialog = await screen.findByRole("dialog")
    expect(dialog.textContent).toContain("TERBARU per NIK")
    expect(dialog.textContent).toContain("bukan seketika")
    await user.type(within(dialog).getByLabelText(/Alasan/), "SMTP pulih")
    await user.click(within(dialog).getByRole("button", { name: "Antrekan ulang" }))
    await waitFor(() => expect(posts(/\/distributions\/7\/retry-failed$/)).toHaveLength(1))
    expect(posts(/retry-failed/)[0][1]).toEqual({ reason: "SMTP pulih" })
  })

  it("resends one item with a reason; the shared-address checkbox is required only for an EXCLUDED item", async () => {
    mockApi({ items: [item(1), item(2, { status: "EXCLUDED" }), item(3, { status: "QUEUED" })] })
    apiPost.mockResolvedValue({ base: OK, data: batch(7), newItemId: 99 })
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await screen.findByText("Nama 2")
    // QUEUED item (3) has no resend action: items 1 and 2 only.
    expect(screen.getAllByRole("button", { name: "Kirim ulang" })).toHaveLength(2)
    await user.click(screen.getAllByRole("button", { name: "Kirim ulang" })[0])
    let dialog = await screen.findByRole("dialog")
    expect(within(dialog).queryByLabelText(/email ganda/i)).toBeNull()
    await user.type(within(dialog).getByLabelText(/Alasan/), "alamat baru")
    await user.click(within(dialog).getByRole("button", { name: "Kirim ulang" }))
    await waitFor(() => expect(posts(/items\/1\/resend$/)).toHaveLength(1))
    expect(posts(/resend/)[0][1]).toEqual({ reason: "alamat baru", allowDuplicateEmail: false })
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

    await user.click(screen.getAllByRole("button", { name: "Kirim ulang" })[1])
    dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText(/Alasan/), "dikonfirmasi HR")
    const submit = within(dialog).getByRole("button", { name: "Kirim ulang" }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    await user.click(within(dialog).getByLabelText(/email ganda/i))
    expect(submit.disabled).toBe(false)
    await user.click(submit)
    await waitFor(() => expect(posts(/items\/2\/resend$/)).toHaveLength(1))
    expect(posts(/items\/2\/resend/)[0][1]).toEqual({ reason: "dikonfirmasi HR", allowDuplicateEmail: true })
  })

  it("shows the access message in the dialog on 403 and keeps it open", async () => {
    mockApi()
    apiPost.mockRejectedValue(new ApiError("forbidden", 403))
    const user = userEvent.setup()
    wrap(<DistributionPageClient />)
    await user.click(await screen.findByRole("button", { name: "Batalkan" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByLabelText(/Alasan/), "alasan cukup")
    await user.click(within(dialog).getByRole("button", { name: "Batalkan batch" }))
    await waitFor(() => expect(within(dialog).getAllByRole("alert").some((a) => a.textContent?.includes(MAIL))).toBe(true))
    expect(screen.getByRole("dialog")).toBeTruthy()
  })

  describe("Buat batch in the pre-check dialog", () => {
    const runPrecheck = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(await screen.findByRole("button", { name: "Pre-check" }))
      await user.click(screen.getByRole("button", { name: "Run pre-check" }))
      await screen.findByText("Ready to send")
    }

    it("is offered only after a pre-check, warns about duplicate emails and posts with a stable Idempotency-Key", async () => {
      mockApi()
      apiPost.mockImplementation(async (url: string) => {
        if (String(url).endsWith("/precheck")) return precheckResult()
        return { base: OK, data: batch(55, { status: "DRAFT" }), total: 3, queued: 2, noEmail: 0, noBirthDate: 0, duplicateEmail: 1, noEmailNiks: [], noBirthDateNiks: [], duplicateEmailNiks: ["D1"] }
      })
      const user = userEvent.setup()
      wrap(<DistributionPageClient />)
      await user.click(await screen.findByRole("button", { name: "Pre-check" }))
      expect(screen.queryByRole("button", { name: "Buat batch" })).toBeNull()
      await user.click(screen.getByRole("button", { name: "Run pre-check" }))
      await screen.findByText("Ready to send")
      expect(screen.getByText(/tidak diantrekan/)).toBeTruthy()
      expect(screen.getByText(/bukan seketika/)).toBeTruthy()
      await user.click(screen.getByRole("button", { name: "Buat batch" }))
      await screen.findByRole("status")
      const create = posts(/\/distributions$/)
      expect(create).toHaveLength(1)
      expect(create[0][1]).toMatchObject({ companyId: 1, division: "SOLO", yymm: 202611, allowDuplicateEmail: false })
      const key = (create[0][2] as { headers: Record<string, string> }).headers["Idempotency-Key"]
      expect(key).toBeTruthy()
      // The button is spent after success: no second batch from a double click.
      expect((screen.getByRole("button", { name: "Buat batch" }) as HTMLButtonElement).disabled).toBe(true)
    })

    it("keeps the same Idempotency-Key for a retry after an error and sends the schedule and the duplicate confirmation", async () => {
      mockApi()
      let n = 0
      apiPost.mockImplementation(async (url: string) => {
        if (String(url).endsWith("/precheck")) return precheckResult()
        if (n++ === 0) throw new Error("timeout")
        return { base: OK, data: batch(56, { status: "DRAFT" }), total: 3, queued: 3 }
      })
      const user = userEvent.setup()
      wrap(<DistributionPageClient />)
      await user.click(await screen.findByRole("button", { name: "Pre-check" }))
      await user.click(screen.getByLabelText("Allow duplicate email"))
      // the checkbox changed the inputs: pre-check again, then pick the schedule and create.
      await user.click(screen.getByRole("button", { name: "Run pre-check" }))
      await screen.findByText("Ready to send")
      await user.type(screen.getByLabelText(/Jadwal kirim/), "2026-12-25T08:00")
      await user.click(screen.getByRole("button", { name: "Buat batch" }))
      await screen.findByText("timeout")
      await user.click(screen.getByRole("button", { name: "Buat batch" }))
      await screen.findByRole("status")
      const create = posts(/\/distributions$/)
      expect(create).toHaveLength(2)
      const keys = create.map((c) => (c[2] as { headers: Record<string, string> }).headers["Idempotency-Key"])
      expect(keys[0]).toBeTruthy()
      expect(keys[1]).toBe(keys[0])
      expect(create[1][1]).toMatchObject({ allowDuplicateEmail: true })
      expect((create[1][1] as { scheduledAt: string }).scheduledAt).toMatch(/^2026-12-25T.*Z$/)
    })

    it("requires a new pre-check after an input changes", async () => {
      mockApi()
      apiPost.mockResolvedValue(precheckResult())
      const user = userEvent.setup()
      wrap(<DistributionPageClient />)
      await runPrecheck(user)
      expect((screen.getByRole("button", { name: "Buat batch" }) as HTMLButtonElement).disabled).toBe(false)
      await user.click(screen.getByLabelText("Allow duplicate email"))
      expect((screen.getByRole("button", { name: "Buat batch" }) as HTMLButtonElement).disabled).toBe(true)
      expect(screen.getByText(/jalankan pra-cek lagi/)).toBeTruthy()
    })

    it("shows the access message on 403", async () => {
      mockApi()
      apiPost.mockImplementation(async (url: string) => {
        if (String(url).endsWith("/precheck")) return precheckResult()
        throw new ApiError("forbidden", 403)
      })
      const user = userEvent.setup()
      wrap(<DistributionPageClient />)
      await runPrecheck(user)
      await user.click(screen.getByRole("button", { name: "Buat batch" }))
      await waitFor(() => expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes(MAIL))).toBe(true))
    })
  })
})
