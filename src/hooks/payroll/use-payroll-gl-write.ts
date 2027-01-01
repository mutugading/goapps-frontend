"use client"

// Payroll GL write hooks (T135, D-98, D-100): create/update/close a GL setup, upsert/delete a group map, upsert an FX
// rate. Since T256 (D-133 (3)) create/update/close of a GL setup only propose a PENDING change; another user approves or
// rejects it (useApproveGLSetupChange / useRejectGLSetupChange, 4-eyes enforced by the backend). Every success invalidates the GL list queries (`payrollGLKeys.all`: setups, group maps, FX rates, exports and
// preview, since a mapping/kurs change alters the next journal). Rates stay decimal strings. Nothing is logged.

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  ApproveGLSetupChangeResponse,
  CloseGLSetupResponse,
  CreateGLSetupResponse,
  RejectGLSetupChangeResponse,
  DeleteGLGroupMapResponse,
  PutGLGroupMapResponse,
  UpdateGLExportLayoutResponse,
  UpdateGLSetupResponse,
  UpsertFxRateResponse,
} from "@/types/generated/payroll/v1/gl"

import { payrollGLKeys } from "./use-payroll-gl"

export interface CreateGLSetupVars {
  companyId: number
  division: string
  /** GAJI, THR, BONUS. */
  journalType: string
  glGroup: string
  costGroup?: string
  componentSysid?: number
  lineKind: string
  accountMain: string
  accountSub?: string
  subFromEmployee?: boolean
  /** D or C. */
  drcr: string
  description?: string
  /** YYYYMM: the change takes effect from this period once approved (open-ended; close it afterwards). */
  validFrom: number
  /** Required: shown to the approver and audited. */
  reason: string
}

export interface UpdateGLSetupVars {
  id: number
  accountMain: string
  accountSub?: string
  subFromEmployee?: boolean
  drcr: string
  description?: string
  /** YYYYMM from which the new account applies; 0/undefined = the row's valid_from (change in place). */
  effectiveYymm?: number
  reason: string
}

export interface CloseGLSetupVars {
  id: number
  /** YYYYMM, >= validFrom. */
  validTo: number
  reason: string
}

export interface DecideGLSetupChangeVars {
  id: number
  /** Optional for approve, required for reject. */
  note?: string
}

export interface PutGLGroupMapVars {
  companyId: number
  division: string
  level: string
  glGroup: string
  /** Empty/undefined = the all-departments row. */
  deptCode?: string
}

export interface DeleteGLGroupMapVars {
  companyId: number
  division: string
  level: string
  /** Empty/undefined = the all-departments row only (D-100). */
  deptCode?: string
}

export interface UpsertFxRateVars {
  /** YYYY-MM-DD. */
  rateDate: string
  fromCcy: string
  toCcy: string
  /** TAX, BOOK, PAY. */
  rateType: string
  /** Decimal string, never a number. */
  rate: string
  source: string
}

export interface UpdateGLExportLayoutVars {
  /** Only GAJI exists. */
  journalType?: string
  /** All 13 columns in the wanted order. */
  columns: { fieldKey: string; header: string }[]
}

export const glLayoutWritePath = "/api/v1/payroll/gl/layout"
export const glSetupsWritePath = "/api/v1/payroll/gl/setups"
export const glGroupMapsWritePath = "/api/v1/payroll/gl/group-maps"
export const glFxRatesWritePath = "/api/v1/payroll/gl/fx-rates"

export function glSetupPath(id: number): string {
  return `${glSetupsWritePath}/${id}`
}

export function glSetupClosePath(id: number): string {
  return `${glSetupsWritePath}/${id}/close`
}

export const glSetupChangesWritePath = "/api/v1/payroll/gl/setup-changes"

export function glSetupChangeDecidePath(id: number, decision: "approve" | "reject"): string {
  return `${glSetupChangesWritePath}/${id}/${decision}`
}

/** Toast after a setup proposal (T256): nothing changes until another user approves. */
export const GL_SETUP_PROPOSED_MESSAGE = "GL setup change submitted, waiting for approval by another user"

/** DELETE carries the key in the query (snake_case, empty values skipped: an empty dept_code = the all-departments row). */
export function glGroupMapDeletePath(v: DeleteGLGroupMapVars): string {
  return `${glGroupMapsWritePath}${buildQueryString({ companyId: v.companyId, division: v.division, level: v.level, deptCode: v.deptCode })}`
}

function useGLMutation<V, R>(run: (vars: V) => Promise<R>, okMessage: string, failMessage: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payrollGLKeys.all })
      toast.success(okMessage)
    },
    onError: (error: Error) => {
      toast.error(error.message || failMessage)
    },
  })
}

export const useCreateGLSetup = () =>
  useGLMutation(
    async (vars: CreateGLSetupVars) => CreateGLSetupResponse.fromJSON(await apiClient.post<unknown>(glSetupsWritePath, vars)),
    GL_SETUP_PROPOSED_MESSAGE,
    "Failed to create GL setup"
  )

export const useUpdateGLSetup = () =>
  useGLMutation(
    async ({ id, ...body }: UpdateGLSetupVars) =>
      UpdateGLSetupResponse.fromJSON(await apiClient.put<unknown>(glSetupPath(id), body)),
    GL_SETUP_PROPOSED_MESSAGE,
    "Failed to update GL setup"
  )

export const useCloseGLSetup = () =>
  useGLMutation(
    async ({ id, validTo, reason }: CloseGLSetupVars) =>
      CloseGLSetupResponse.fromJSON(await apiClient.post<unknown>(glSetupClosePath(id), { validTo, reason })),
    GL_SETUP_PROPOSED_MESSAGE,
    "Failed to close GL setup"
  )

export const useApproveGLSetupChange = () =>
  useGLMutation(
    async ({ id, note }: DecideGLSetupChangeVars) =>
      ApproveGLSetupChangeResponse.fromJSON(await apiClient.post<unknown>(glSetupChangeDecidePath(id, "approve"), { note: note ?? "" })),
    "GL setup change approved and applied",
    "Failed to approve GL setup change"
  )

export const useRejectGLSetupChange = () =>
  useGLMutation(
    async ({ id, note }: DecideGLSetupChangeVars) =>
      RejectGLSetupChangeResponse.fromJSON(await apiClient.post<unknown>(glSetupChangeDecidePath(id, "reject"), { note: note ?? "" })),
    "GL setup change rejected",
    "Failed to reject GL setup change"
  )

export const usePutGLGroupMap = () =>
  useGLMutation(
    async (vars: PutGLGroupMapVars) => PutGLGroupMapResponse.fromJSON(await apiClient.put<unknown>(glGroupMapsWritePath, vars)),
    "GL group map saved",
    "Failed to save GL group map"
  )

export const useDeleteGLGroupMap = () =>
  useGLMutation(
    async (vars: DeleteGLGroupMapVars) =>
      DeleteGLGroupMapResponse.fromJSON(await apiClient.delete<unknown>(glGroupMapDeletePath(vars))),
    "GL group map deleted",
    "Failed to delete GL group map"
  )

export const useUpsertFxRate = () =>
  useGLMutation(
    async (vars: UpsertFxRateVars) => UpsertFxRateResponse.fromJSON(await apiClient.put<unknown>(glFxRatesWritePath, vars)),
    "FX rate saved",
    "Failed to save FX rate"
  )

/** Replaces the whole export layout (D-116 (5)); the toast shows the backend message as sent on failure. */
export const useUpdateGLExportLayout = () =>
  useGLMutation(
    async (vars: UpdateGLExportLayoutVars) =>
      UpdateGLExportLayoutResponse.fromJSON(await apiClient.put<unknown>(glLayoutWritePath, { journalType: "GAJI", ...vars })),
    "GL export layout saved",
    "Failed to save GL export layout"
  )
