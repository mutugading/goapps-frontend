"use client"

// TQM sample master hooks (lookup, base color, color, supplier) + shared export/import/template.

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { createCrudHooks } from "@/lib/hooks"
import { apiClient, buildQueryString, downloadFileFromBytes } from "@/lib/api"
import {
  ListTqmSampleLookupsResponse, GetTqmSampleLookupResponse, CreateTqmSampleLookupResponse, UpdateTqmSampleLookupResponse, DeactivateTqmSampleLookupResponse,
  ListTqmSampleBaseColorsResponse, GetTqmSampleBaseColorResponse, CreateTqmSampleBaseColorResponse, UpdateTqmSampleBaseColorResponse, DeactivateTqmSampleBaseColorResponse,
  ListTqmSampleColorsResponse, GetTqmSampleColorResponse, CreateTqmSampleColorResponse, UpdateTqmSampleColorResponse, DeactivateTqmSampleColorResponse,
  ListTqmSampleSuppliersResponse, GetTqmSampleSupplierResponse, CreateTqmSampleSupplierResponse, UpdateTqmSampleSupplierResponse, DeactivateTqmSampleSupplierResponse,
  ExportTqmSampleLookupsResponse,
  ImportTqmSampleLookupsResponse,
  type TqmSampleLookup, type TqmSampleBaseColor, type TqmSampleColor, type TqmSampleSupplier,
  type CreateTqmSampleLookupRequest, type UpdateTqmSampleLookupRequest,
  type CreateTqmSampleBaseColorRequest, type UpdateTqmSampleBaseColorRequest,
  type CreateTqmSampleColorRequest, type UpdateTqmSampleColorRequest,
  type CreateTqmSampleSupplierRequest, type UpdateTqmSampleSupplierRequest,
} from "@/types/generated/finance/v1/tqm_sample_master"
import { ActiveFilter } from "@/types/generated/finance/v1/uom"
import type {
  ListTqmSampleLookupsParams, ListTqmSampleBaseColorsParams, ListTqmSampleColorsParams, ListTqmSampleSuppliersParams,
} from "@/types/finance/tqm-sample-master"

const BASE = "/api/v1/finance/tqm-sample"

const {
  useList: useTqmSampleLookupsList,
  useGet: useTqmSampleLookup,
  useCreate: useCreateTqmSampleLookup,
  useUpdate: useUpdateTqmSampleLookup,
  useDelete: useDeactivateTqmSampleLookup,
  queryKeys: tqmSampleLookupKeys,
} = createCrudHooks<TqmSampleLookup, ListTqmSampleLookupsParams, CreateTqmSampleLookupRequest, UpdateTqmSampleLookupRequest>({
  serviceScope: "finance",
  resourceName: "TqmSampleLookup",
  apiBasePath: `${BASE}/lookups`,
  parsers: {
    listResponse: (d) => ListTqmSampleLookupsResponse.fromJSON(d),
    getResponse: (d) => GetTqmSampleLookupResponse.fromJSON(d),
    createResponse: (d) => CreateTqmSampleLookupResponse.fromJSON(d),
    updateResponse: (d) => UpdateTqmSampleLookupResponse.fromJSON(d),
    deleteResponse: (d) => DeactivateTqmSampleLookupResponse.fromJSON(d),
  },
  messages: {
    createSuccess: "Lookup created successfully",
    updateSuccess: "Lookup updated successfully",
    deleteSuccess: "Lookup deactivated successfully",
  },
  getEntityId: (x) => String(x.lookupId),
})

export {
  useTqmSampleLookupsList,
  useTqmSampleLookup,
  useCreateTqmSampleLookup,
  useUpdateTqmSampleLookup,
  useDeactivateTqmSampleLookup,
  tqmSampleLookupKeys,
}

const {
  useList: useTqmSampleBaseColorsList,
  useGet: useTqmSampleBaseColor,
  useCreate: useCreateTqmSampleBaseColor,
  useUpdate: useUpdateTqmSampleBaseColor,
  useDelete: useDeactivateTqmSampleBaseColor,
  queryKeys: tqmSampleBaseColorKeys,
} = createCrudHooks<TqmSampleBaseColor, ListTqmSampleBaseColorsParams, CreateTqmSampleBaseColorRequest, UpdateTqmSampleBaseColorRequest>({
  serviceScope: "finance",
  resourceName: "TqmSampleBaseColor",
  apiBasePath: `${BASE}/base-colors`,
  parsers: {
    listResponse: (d) => ListTqmSampleBaseColorsResponse.fromJSON(d),
    getResponse: (d) => GetTqmSampleBaseColorResponse.fromJSON(d),
    createResponse: (d) => CreateTqmSampleBaseColorResponse.fromJSON(d),
    updateResponse: (d) => UpdateTqmSampleBaseColorResponse.fromJSON(d),
    deleteResponse: (d) => DeactivateTqmSampleBaseColorResponse.fromJSON(d),
  },
  messages: {
    createSuccess: "BaseColor created successfully",
    updateSuccess: "BaseColor updated successfully",
    deleteSuccess: "BaseColor deactivated successfully",
  },
  getEntityId: (x) => String(x.baseColorId),
})

export {
  useTqmSampleBaseColorsList,
  useTqmSampleBaseColor,
  useCreateTqmSampleBaseColor,
  useUpdateTqmSampleBaseColor,
  useDeactivateTqmSampleBaseColor,
  tqmSampleBaseColorKeys,
}

const {
  useList: useTqmSampleColorsList,
  useGet: useTqmSampleColor,
  useCreate: useCreateTqmSampleColor,
  useUpdate: useUpdateTqmSampleColor,
  useDelete: useDeactivateTqmSampleColor,
  queryKeys: tqmSampleColorKeys,
} = createCrudHooks<TqmSampleColor, ListTqmSampleColorsParams, CreateTqmSampleColorRequest, UpdateTqmSampleColorRequest>({
  serviceScope: "finance",
  resourceName: "TqmSampleColor",
  apiBasePath: `${BASE}/colors`,
  parsers: {
    listResponse: (d) => ListTqmSampleColorsResponse.fromJSON(d),
    getResponse: (d) => GetTqmSampleColorResponse.fromJSON(d),
    createResponse: (d) => CreateTqmSampleColorResponse.fromJSON(d),
    updateResponse: (d) => UpdateTqmSampleColorResponse.fromJSON(d),
    deleteResponse: (d) => DeactivateTqmSampleColorResponse.fromJSON(d),
  },
  messages: {
    createSuccess: "Color created successfully",
    updateSuccess: "Color updated successfully",
    deleteSuccess: "Color deactivated successfully",
  },
  getEntityId: (x) => String(x.colorId),
})

export {
  useTqmSampleColorsList,
  useTqmSampleColor,
  useCreateTqmSampleColor,
  useUpdateTqmSampleColor,
  useDeactivateTqmSampleColor,
  tqmSampleColorKeys,
}

const {
  useList: useTqmSampleSuppliersList,
  useGet: useTqmSampleSupplier,
  useCreate: useCreateTqmSampleSupplier,
  useUpdate: useUpdateTqmSampleSupplier,
  useDelete: useDeactivateTqmSampleSupplier,
  queryKeys: tqmSampleSupplierKeys,
} = createCrudHooks<TqmSampleSupplier, ListTqmSampleSuppliersParams, CreateTqmSampleSupplierRequest, UpdateTqmSampleSupplierRequest>({
  serviceScope: "finance",
  resourceName: "TqmSampleSupplier",
  apiBasePath: `${BASE}/suppliers`,
  parsers: {
    listResponse: (d) => ListTqmSampleSuppliersResponse.fromJSON(d),
    getResponse: (d) => GetTqmSampleSupplierResponse.fromJSON(d),
    createResponse: (d) => CreateTqmSampleSupplierResponse.fromJSON(d),
    updateResponse: (d) => UpdateTqmSampleSupplierResponse.fromJSON(d),
    deleteResponse: (d) => DeactivateTqmSampleSupplierResponse.fromJSON(d),
  },
  messages: {
    createSuccess: "Supplier created successfully",
    updateSuccess: "Supplier updated successfully",
    deleteSuccess: "Supplier deactivated successfully",
  },
  getEntityId: (x) => String(x.supplierId),
})

export {
  useTqmSampleSuppliersList,
  useTqmSampleSupplier,
  useCreateTqmSampleSupplier,
  useUpdateTqmSampleSupplier,
  useDeactivateTqmSampleSupplier,
  tqmSampleSupplierKeys,
}

// ---------------------------------------------------------------------------
// Q015 contract: useTqmSampleLookups({ category, activeOnly }) -> TqmSampleLookup[]
// ---------------------------------------------------------------------------

export function useTqmSampleLookups({ category, activeOnly = true }: { category: string; activeOnly?: boolean }) {
  const q = useTqmSampleLookupsList({
    page: 1,
    pageSize: 100, // backend max; categories hold well under 100 values
    category,
    activeFilter: activeOnly ? ActiveFilter.ACTIVE_FILTER_ACTIVE : ActiveFilter.ACTIVE_FILTER_UNSPECIFIED,
    sortBy: "sort_order",
    sortOrder: "asc",
  })
  return { ...q, data: (q.data?.data ?? []) as TqmSampleLookup[] }
}

// ---------------------------------------------------------------------------
// Export / import / template (shared across entities; `entity` is the URL segment)
// ---------------------------------------------------------------------------

export type TqmSampleEntityPath = "lookups" | "base-colors" | "colors" | "suppliers"

const KEYS: Record<TqmSampleEntityPath, readonly unknown[]> = {
  lookups: tqmSampleLookupKeys.all,
  "base-colors": tqmSampleBaseColorKeys.all,
  colors: tqmSampleColorKeys.all,
  suppliers: tqmSampleSupplierKeys.all,
}

function saveFile(r: ExportTqmSampleLookupsResponse, fallback: string, okMsg: string) {
  if (r.base?.isSuccess && r.fileContent.length > 0) {
    downloadFileFromBytes(r.fileContent, r.fileName || fallback)
    toast.success(okMsg)
  } else {
    toast.error(r.base?.message || "Download failed")
  }
}

export function useExportTqmSample(entity: TqmSampleEntityPath) {
  return useMutation({
    mutationFn: async (params: { activeFilter?: ActiveFilter; category?: string; baseColorId?: number } = {}) => {
      const raw = await apiClient.get<unknown>(`${BASE}/${entity}/export${buildQueryString(params as Record<string, unknown>)}`)
      return ExportTqmSampleLookupsResponse.fromJSON(raw)
    },
    onSuccess: (r) => saveFile(r, `tqm-${entity}.xlsx`, "Export completed successfully"),
    onError: (e: Error) => toast.error(e.message || "Failed to export"),
  })
}

export function useDownloadTqmSampleTemplate(entity: TqmSampleEntityPath) {
  return useMutation({
    mutationFn: async () => ExportTqmSampleLookupsResponse.fromJSON(await apiClient.get<unknown>(`${BASE}/${entity}/template`)),
    onSuccess: (r) => saveFile(r, `tqm-${entity}-template.xlsx`, "Template downloaded successfully"),
    onError: (e: Error) => toast.error(e.message || "Failed to download template"),
  })
}

export function useImportTqmSample(entity: TqmSampleEntityPath) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (d: { fileContent: Uint8Array; fileName: string; duplicateAction: string }) => {
      const raw = await apiClient.post<unknown>(`${BASE}/${entity}/import`, {
        fileContent: Array.from(d.fileContent),
        fileName: d.fileName,
        duplicateAction: d.duplicateAction,
      })
      return ImportTqmSampleLookupsResponse.fromJSON(raw)
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: KEYS[entity] })
      if (r.base?.isSuccess) {
        toast.success(`Import completed: ${r.successCount} created, ${r.updatedCount} updated, ${r.skippedCount} skipped, ${r.failedCount} failed`)
      } else {
        toast.error(r.base?.message || "Failed to import")
      }
    },
    onError: (e: Error) => toast.error(e.message || "Failed to import"),
  })
}
