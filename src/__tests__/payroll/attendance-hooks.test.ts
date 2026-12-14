// Payroll attendance hooks (T151, D-103): query keys, request paths, enabled rules, decoding, retry rules, compare
// triggered only by mutate (never automatically).
import { describe, it, expect, vi, beforeEach } from "vitest"
import { renderHook, waitFor, act } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"
import { ApiError } from "@/lib/api"

const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, apiClient: { ...actual.apiClient, get: (...a: unknown[]) => get(...a) } }
})

import {
  payrollAttendanceKeys,
  attSnapshotsPath,
  attSnapshotPath,
  attSnapshotRowsPath,
  attendanceCompareUrl,
  attendanceComparePath,
  usePayrollAttSnapshots,
  usePayrollAttSnapshot,
  usePayrollAttSnapshotRows,
  usePayrollAttendanceCompare,
} from "@/hooks/payroll/use-payroll-attendance"
import { AttCompareCategory } from "@/types/generated/payroll/v1/attendance"
import * as hooks from "@/hooks/payroll"

const OK = { isSuccess: true, statusCode: "200", message: "OK", validationErrors: [] }

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 }, mutations: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: qc }, children)
  }
}

beforeEach(() => get.mockReset())

describe("attendance keys and paths", () => {
  it("keys are scoped under payroll/attendance", () => {
    expect(payrollAttendanceKeys.all).toEqual(["payroll", "attendance"])
    expect(payrollAttendanceKeys.snapshots({ companyId: 1 })[2]).toBe("snapshots")
    expect(payrollAttendanceKeys.snapshot(5)).toEqual(["payroll", "attendance", "snapshot", 5])
    expect(payrollAttendanceKeys.rows({ id: 5, kind: "REKAP" }).slice(2, 4)).toEqual(["rows", 5])
  })

  it("paths use snake_case and skip empty values", () => {
    expect(attSnapshotsPath({ companyId: 1, division: "SOLO", yymm: 202611, cursor: "9" })).toBe(
      "/api/v1/payroll/attendance/snapshots?company_id=1&division=SOLO&yymm=202611&cursor=9"
    )
    expect(attSnapshotsPath({ companyId: 1, division: "", yymm: 0 })).toBe("/api/v1/payroll/attendance/snapshots?company_id=1&yymm=0")
    expect(attSnapshotPath(5)).toBe("/api/v1/payroll/attendance/snapshots/5")
    expect(attSnapshotRowsPath({ id: 5, kind: "ADD", nik: "T0001", limit: 20 })).toBe("/api/v1/payroll/attendance/snapshots/5/rows?kind=ADD&nik=T0001&limit=20")
    expect(attSnapshotRowsPath({ id: 5 })).toBe("/api/v1/payroll/attendance/snapshots/5/rows")
    expect(attendanceComparePath).toBe("/api/v1/payroll/attendance/compare")
    expect(attendanceCompareUrl({ companyId: 1, yymm: 202611, division: "SOLO" })).toBe(
      "/api/v1/payroll/attendance/compare?company_id=1&yymm=202611&division=SOLO"
    )
  })

  it("is exported from the hooks barrel", () => {
    expect(hooks.usePayrollAttSnapshots).toBe(usePayrollAttSnapshots)
    expect(hooks.usePayrollAttendanceCompare).toBe(usePayrollAttendanceCompare)
  })
})

describe("usePayrollAttSnapshots", () => {
  it("is disabled without a company", () => {
    const { result } = renderHook(() => usePayrollAttSnapshots({ companyId: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes snapshots and nextCursor", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [{ id: 7, companyId: 1, yymm: 202611, division: "SOLO", source: "SYNC", rowCounts: { REKAP: 10, ADD: 2 }, locked: true, runIds: [3, 2] }],
      nextCursor: "7",
    })
    const { result } = renderHook(() => usePayrollAttSnapshots({ companyId: 1, yymm: 202611, cursor: "9" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/attendance/snapshots?company_id=1&yymm=202611&cursor=9")
    expect(result.current.data?.nextCursor).toBe("7")
    expect(result.current.data?.data[0]).toMatchObject({ id: 7, source: "SYNC", rowCounts: { REKAP: 10, ADD: 2 }, locked: true, runIds: [3, 2] })
  })

  it("does not retry a 403", async () => {
    get.mockRejectedValueOnce(new ApiError("tidak punya akses", 403))
    const { result } = renderHook(() => usePayrollAttSnapshots({ companyId: 1 }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.status).toBe("error"))
    expect(get).toHaveBeenCalledTimes(1)
  })
})

describe("usePayrollAttSnapshot", () => {
  it("is disabled without an id", () => {
    const a = renderHook(() => usePayrollAttSnapshot(undefined), { wrapper: wrapper() })
    const b = renderHook(() => usePayrollAttSnapshot(0), { wrapper: wrapper() })
    expect(a.result.current.fetchStatus).toBe("idle")
    expect(b.result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes the snapshot header", async () => {
    get.mockResolvedValue({ base: OK, data: { id: 5, source: "LEGACY", checksum: "abc", createdAt: "2026-12-01T00:00:00Z" } })
    const { result } = renderHook(() => usePayrollAttSnapshot(5), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/attendance/snapshots/5")
    expect(result.current.data).toMatchObject({ id: 5, source: "LEGACY", checksum: "abc" })
  })
})

describe("usePayrollAttSnapshotRows", () => {
  it("is disabled without a snapshot id", () => {
    const { result } = renderHook(() => usePayrollAttSnapshotRows({ id: 0 }), { wrapper: wrapper() })
    expect(result.current.fetchStatus).toBe("idle")
    expect(get).not.toHaveBeenCalled()
  })

  it("decodes rows (optional derived flags) and paging", async () => {
    get.mockResolvedValue({
      base: OK,
      data: [
        { kind: "REKAP", nik: "T0001", nama: "Budi", data: { HADIR: "20" }, premiFail: 1 },
        { kind: "ADD", nik: "T0002", nama: "Ani", data: {} },
      ],
      nextCursor: "c2",
    })
    const { result } = renderHook(() => usePayrollAttSnapshotRows({ id: 5, kind: "REKAP", cursor: "c1" }), { wrapper: wrapper() })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/attendance/snapshots/5/rows?kind=REKAP&cursor=c1")
    expect(result.current.data?.nextCursor).toBe("c2")
    expect(result.current.data?.data[0]).toMatchObject({ nik: "T0001", data: { HADIR: "20" }, premiFail: 1 })
    expect(result.current.data?.data[1].premiFail).toBeUndefined()
  })
})

describe("usePayrollAttendanceCompare", () => {
  const vars = { companyId: 1, yymm: 202611, division: "SOLO" }

  it("does not call anything until mutate is invoked", () => {
    renderHook(() => usePayrollAttendanceCompare(), { wrapper: wrapper() })
    expect(get).not.toHaveBeenCalled()
  })

  it("requests the compare and decodes groups, categories and truncation", async () => {
    get.mockResolvedValue({
      base: OK,
      snapshotId: 12,
      groups: [
        {
          category: "ATT_COMPARE_CATEGORY_CHANGED",
          count: 300,
          truncated: true,
          items: [{ nik: "T0001", nama: "Budi", diffs: [{ column: "HADIR", oldValue: "20", newValue: "21" }], otherDivision: "" }],
        },
        { category: 4, count: 1, truncated: false, items: [{ nik: "T0002", nama: "Ani", diffs: [], otherDivision: "SMG" }] },
      ],
    })
    const { result } = renderHook(() => usePayrollAttendanceCompare(), { wrapper: wrapper() })
    let out: Awaited<ReturnType<typeof result.current.mutateAsync>> | undefined
    await act(async () => {
      out = await result.current.mutateAsync(vars)
    })
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith("/api/v1/payroll/attendance/compare?company_id=1&yymm=202611&division=SOLO")
    expect(out?.snapshotId).toBe(12)
    expect(out?.groups[0]).toMatchObject({ category: AttCompareCategory.ATT_COMPARE_CATEGORY_CHANGED, count: 300, truncated: true })
    expect(out?.groups[0].items[0].diffs[0]).toEqual({ column: "HADIR", oldValue: "20", newValue: "21" })
    expect(out?.groups[1]).toMatchObject({ category: AttCompareCategory.ATT_COMPARE_CATEGORY_DIVISION_MISMATCH })
    expect(out?.groups[1].items[0].otherDivision).toBe("SMG")
  })

  it("surfaces a backend error as the mutation error (no retry, no auto refetch)", async () => {
    get.mockRejectedValueOnce(new ApiError("no SYNC snapshot for 202611", 422))
    const { result } = renderHook(() => usePayrollAttendanceCompare(), { wrapper: wrapper() })
    await act(async () => {
      await result.current.mutateAsync(vars).catch(() => {})
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error?.message).toBe("no SYNC snapshot for 202611")
    expect(get).toHaveBeenCalledTimes(1)
  })
})
