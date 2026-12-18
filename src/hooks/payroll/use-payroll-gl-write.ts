"use client"

// Payroll GL write hooks (T135, D-98, D-100): create/update/close a GL setup, upsert/delete a group map, upsert an FX
// rate. Every success invalidates the GL list queries (`payrollGLKeys.all`: setups, group maps, FX rates, exports and
// preview, since a mapping/kurs change alters the next journal). Rates stay decimal strings. Nothing is logged.

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { apiClient, buildQueryString } from "@/lib/api"
import {
  CloseGLSetupResponse,
  CreateGLSetupResponse,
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
  /** YYYYMM. */
  validFrom: number
  /** YYYYMM, 0/undefined = open-ended. */
  validTo?: number
}

export interface UpdateGLSetupVars {
  id: number
  accountMain: string
  accountSub?: string
  subFromEmployee?: boolean
  drcr: string
  description?: string
}

export interface CloseGLSetupVars {
  id: number
  /** YYYYMM, >= validFrom. */
  validTo: number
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
    "GL setup created",
    "Failed to create GL setup"
  )

export const useUpdateGLSetup = () =>
  useGLMutation(
    async ({ id, ...body }: UpdateGLSetupVars) =>
      UpdateGLSetupResponse.fromJSON(await apiClient.put<unknown>(glSetupPath(id), body)),
    "GL setup updated",
    "Failed to update GL setup"
  )

export const useCloseGLSetup = () =>
  useGLMutation(
    async ({ id, validTo }: CloseGLSetupVars) =>
      CloseGLSetupResponse.fromJSON(await apiClient.post<unknown>(glSetupClosePath(id), { validTo })),
    "GL setup closed",
    "Failed to close GL setup"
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
