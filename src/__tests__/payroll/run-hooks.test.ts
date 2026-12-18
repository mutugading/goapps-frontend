// Payroll run/period hook keys and request paths (T030a).
import { describe, it, expect, vi, beforeEach } from "vitest"
import { act, renderHook } from "@testing-library/react"
import { ApiError } from "@/lib/api"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { payrollRunKeys, payrollPeriodKeys, periodActionPath, shouldRetryRunQuery, useExportPayrollReport, exportSuccessMessage, useDryRunPayroll, DRY_RUN_TIMEOUT_MS } from "@/hooks/payroll/use-payroll-run"

describe("payroll query keys", () => {
  it("are scoped under 'payroll'", () => {
    expect(payrollRunKeys.all).toEqual(["payroll", "run"])
    expect(payrollPeriodKeys.all).toEqual(["payroll", "period"])
  })

  it("list/detail/lines extend the base", () => {
    expect(payrollRunKeys.lists()).toEqual(["payroll", "run", "list"])
    expect(payrollRunKeys.list({ yymm: 202701 })).toEqual([
      "payroll", "run", "list", JSON.stringify({ yymm: 202701 }),
    ])
    expect(payrollRunKeys.detail(3)).toEqual(["payroll", "run", "detail", 3])
    expect(payrollRunKeys.lines(3, { page: 2 })[2]).toBe("lines")
    expect(payrollPeriodKeys.list("SOLO")).toEqual(["payroll", "period", "list", "SOLO"])
  })
})

describe("periodActionPath", () => {
  it("builds the BFF path and encodes the division", () => {
    expect(periodActionPath("approve", 202701, "SOLO")).toBe("/api/v1/payroll/periods/202701/SOLO/approve")
    expect(periodActionPath("reopen", 202701, "A B")).toBe("/api/v1/payroll/periods/202701/A%20B/reopen")
  })
})

const { toastError, toastSuccess } = vi.hoisted(() => ({ toastError: vi.fn(), toastSuccess: vi.fn() }))
vi.mock("sonner", () => ({ toast: { error: toastError, success: toastSuccess } }))

// T030h2: a failed export must always surface a toast (message from base.message, generic fallback otherwise).
describe("useExportPayrollReport errors", () => {
  const run = async (res: Partial<Response> | Error) => {
    const fetchMock = vi.fn(() => (res instanceof Error ? Promise.reject(res) : Promise.resolve(res as Response)))
    vi.stubGlobal("fetch", fetchMock)
    const { result } = renderHook(() => useExportPayrollReport())
    let ok = true
    await act(async () => {
      ok = await result.current.download({ kind: "reco", yymm: 202611, division: "SOLO" })
    })
    return ok
  }

  beforeEach(() => {
    toastError.mockClear()
    toastSuccess.mockClear()
  })

  it("shows the backend message on a 4xx/5xx JSON body", async () => {
    const ok = await run({ ok: false, json: async () => ({ base: { message: "run punya baris detail untuk NIK tanpa head" } }) })
    expect(ok).toBe(false)
    expect(toastError).toHaveBeenCalledWith("run punya baris detail untuk NIK tanpa head")
    expect(toastSuccess).not.toHaveBeenCalled()
  })

  it("falls back to a generic toast on a non-JSON 500 or a network error", async () => {
    expect(await run({ ok: false, json: async () => { throw new Error("not json") } })).toBe(false)
    expect(toastError).toHaveBeenLastCalledWith("Failed to export report")
    expect(await run(new TypeError("network"))).toBe(false)
    expect(toastError).toHaveBeenLastCalledWith("network")
  })
})

describe("useExportPayrollReport success toast", () => {
  it("reads X-Skipped-No-Head-Count from the BFF headers (T030h3)", async () => {
    toastSuccess.mockClear()
    const res = {
      ok: true,
      blob: async () => new Blob(["x"]),
      headers: new Headers({
        "Content-Disposition": 'attachment; filename="bank_SOLO_2611.xlsx"',
        "X-Skipped-Count": "1",
        "X-Skipped-No-Head-Count": "9",
      }),
    }
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(res as unknown as Response)))
    URL.createObjectURL = vi.fn(() => "blob:x")
    URL.revokeObjectURL = vi.fn()
    const { result } = renderHook(() => useExportPayrollReport())
    await act(async () => {
      await result.current.download({ kind: "bank", yymm: 202611, division: "SOLO", transferDate: "2026-11-26" })
    })
    expect(toastSuccess).toHaveBeenCalledWith("Report downloaded (1 employee(s) skipped; 9 karyawan tanpa head dilewati)")
  })
})

describe("useExportPayrollReport.downloadBank (T215, D-120)", () => {
  const setup = (body: unknown, ok = true) => {
    const fetchMock = vi.fn(() => Promise.resolve({ ok, status: ok ? 200 : 404, json: async () => body } as unknown as Response))
    vi.stubGlobal("fetch", fetchMock)
    URL.createObjectURL = vi.fn(() => "blob:x")
    URL.revokeObjectURL = vi.fn()
    toastSuccess.mockClear()
    toastError.mockClear()
    return { fetchMock, hook: renderHook(() => useExportPayrollReport()) }
  }

  it("requests format=json, saves the file from base64 and returns the rejected list", async () => {
    const { fetchMock, hook } = setup({
      fileName: "bank_SOLO_202611.xlsx", contentType: "application/x", fileBase64: btoa("PK"), skippedCount: 1, skippedNoHead: 0,
      rejected: [{ nik: "A1", name: "Ani", reason: "rekening kosong" }],
    })
    let out: unknown
    await act(async () => {
      out = await hook.result.current.downloadBank({ yymm: 202611, division: "SOLO", transferDate: "2026-11-26" })
    })
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain("format=json")
    expect(out).toEqual([{ nik: "A1", name: "Ani", reason: "rekening kosong" }])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(toastSuccess).toHaveBeenCalledWith("Report downloaded (1 employee(s) skipped)")
  })

  it("returns null and a toast when the BFF fails", async () => {
    const { hook } = setup({ base: { message: "tidak ada run" } }, false)
    let out: unknown
    await act(async () => {
      out = await hook.result.current.downloadBank({ yymm: 202611, division: "SOLO", transferDate: "2026-11-26" })
    })
    expect(out).toBeNull()
    expect(toastError).toHaveBeenCalledWith("tidak ada run")
  })
})

// T030h: 4xx answers are definitive; only 5xx/network errors get (at most 2) retries.
describe("exportSuccessMessage", () => {
  it("stays plain without skips", () => {
    expect(exportSuccessMessage("bank", 0, 0)).toBe("Report downloaded")
  })

  it("keeps the existing skipped wording per kind", () => {
    expect(exportSuccessMessage("bank", 2, 0)).toBe("Report downloaded (2 employee(s) skipped)")
    expect(exportSuccessMessage("reco", 3, 0)).toBe("Report downloaded (3 component(s) without GL setup)")
  })

  it("adds the no-head count, alone or merged with skipped (D-70)", () => {
    expect(exportSuccessMessage("reco", 0, 9)).toBe("Report downloaded (9 karyawan tanpa head dilewati)")
    expect(exportSuccessMessage("bank", 1, 9)).toBe("Report downloaded (1 employee(s) skipped; 9 karyawan tanpa head dilewati)")
  })
})

describe("shouldRetryRunQuery", () => {
  it("never retries a 4xx", () => {
    expect(shouldRetryRunQuery(0, new ApiError("bad", 400))).toBe(false)
    expect(shouldRetryRunQuery(0, new ApiError("nf", 404))).toBe(false)
  })

  it("retries 5xx and unknown errors up to 2 times", () => {
    expect(shouldRetryRunQuery(0, new ApiError("boom", 500))).toBe(true)
    expect(shouldRetryRunQuery(1, new Error("network"))).toBe(true)
    expect(shouldRetryRunQuery(2, new ApiError("boom", 503))).toBe(false)
  })
})

// T031b: dry-run mutation posts to the BFF, does not invalidate run queries, leaves errors to the caller.
describe("useDryRunPayroll", () => {
  const setup = () => {
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const invalidate = vi.spyOn(qc, "invalidateQueries")
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
    return { invalidate, ...renderHook(() => useDryRunPayroll(), { wrapper }) }
  }

  it("posts yymm/division/nik, parses the response and invalidates nothing", async () => {
    const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ base: OK, data: { runId: 0, employeeCount: 2 }, employees: [{ nik: "1" }] }), { status: 200, headers: { "Content-Type": "application/json" } }))
    )
    vi.stubGlobal("fetch", fetchMock)
    const { result, invalidate } = setup()
    let res: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      res = await result.current.mutateAsync({ yymm: 202611, division: "SOLO", nik: ["1"] })
    })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain("/api/v1/payroll/runs")
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body as string)).toEqual({ yymm: 202611, division: "SOLO", nik: ["1"] })
    expect(res?.employees).toHaveLength(1)
    expect(invalidate).not.toHaveBeenCalled()
    expect(DRY_RUN_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000)
  })

  it("omits nik when empty and rejects with the backend message without a toast", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ base: { isSuccess: false, statusCode: "409", message: "PERIOD_CLOSED" } }), { status: 409, headers: { "Content-Type": "application/json" } }))
    )
    vi.stubGlobal("fetch", fetchMock)
    toastError.mockClear()
    const { result } = setup()
    await act(async () => {
      await expect(result.current.mutateAsync({ yymm: 202611, division: "SOLO", nik: [] })).rejects.toThrow()
    })
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(JSON.parse(init.body as string)).toEqual({ yymm: 202611, division: "SOLO" })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(toastError).not.toHaveBeenCalled()
  })
})
