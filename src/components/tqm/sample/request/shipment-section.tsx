"use client"

import { useState } from "react"
import { Loader2, Truck } from "lucide-react"

import { StatusBadge } from "@/components/common"
import { FormDialog } from "@/components/shared"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useTqmSampleLabTrialsByRequest } from "@/hooks/finance/use-tqm-sample-lab"
import { useCreateShipment, useTqmSampleShipmentByRequest } from "@/hooks/finance/use-tqm-sample-shipment"
import { availableActions } from "@/lib/tqm/request-actions"
import { usePermission } from "@/lib/hooks/use-permission"
import { useAuth } from "@/providers/auth-provider"
import { resultCode, trialStatusCode } from "@/types/finance/tqm-sample-lab"
import { statusCode, typeCode, type TqmSampleRequest } from "@/types/finance/tqm-sample-request"
import { shipmentStatusCode } from "@/types/finance/tqm-sample-shipment"
import { DespatchDialog } from "./despatch-dialog"
import { LookupSelect } from "./lookup-select"

/** Shipment of a request: create it (officer, ships OK variants or advice items), then despatch it (DESPATCH/OFFICER). */
export function ShipmentSection({ request }: { request: TqmSampleRequest }) {
  const { roles, permissions } = usePermission()
  const { user } = useAuth()
  const me = { userId: user?.userId ?? "", roles, permissions: Array.from(permissions) }
  const type = typeCode(request.type)
  const shipment = useTqmSampleShipmentByRequest(request.requestId)
  const trials = useTqmSampleLabTrialsByRequest(request.requestId, type === "COLOR")
  const create = useCreateShipment()
  const [shipOpen, setShipOpen] = useState(false)
  const [despatchOpen, setDespatchOpen] = useState(false)
  const [subject, setSubject] = useState("")
  const [notes, setNotes] = useState("")

  const acts = availableActions({ status: statusCode(request.status), requester: request.requester, type }, me)
  const s = shipment.data
  const adviceAddress = request.advice?.shipAddress ?? ""

  // COLOR ships the OK variants of the latest DONE trial; SAMPLE ships its advice items.
  const done = (trials.data ?? []).filter((t) => trialStatusCode(t.status) === "DONE")
  const latest = done.length ? done.reduce((a, b) => (b.trialId > a.trialId ? b : a)) : undefined
  const okVariants = (latest?.variants ?? []).filter((v) => resultCode(v.result) === "OK")
  const adviceItems = request.advice?.items ?? []
  const itemCount = type === "COLOR" ? okVariants.length : adviceItems.length

  if (!s && !acts.includes("ship")) return null

  const submitShip = () =>
    create.mutate(
      {
        requestId: request.requestId, subject, notes: notes.trim(), expectedStatus: request.status, recipientUserId: request.requester,
        variantIds: type === "COLOR" ? okVariants.map((v) => v.variantId) : [],
        adviceItemIds: type === "SAMPLE" ? adviceItems.map((i) => i.itemId) : [],
      },
      { onSuccess: () => setShipOpen(false) }
    )

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-semibold">Pengiriman</CardTitle>
        <div className="flex flex-wrap gap-2">
          {!s && acts.includes("ship") && <Button size="sm" variant="outline" onClick={() => setShipOpen(true)}><Truck className="mr-1 h-4 w-4" />Siapkan pengiriman</Button>}
          {s && (
            <Button asChild size="sm" variant="outline">
              <a href={`/tqm/sample/print/label/${request.requestId}`} target="_blank" rel="noreferrer">Cetak label</a>
            </Button>
          )}
          {s && acts.includes("despatch") && shipmentStatusCode(s.status) === "READY" && <Button size="sm" onClick={() => setDespatchOpen(true)}><Truck className="mr-1 h-4 w-4" />Despatch</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {shipment.isLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Memuat...</div>}
        {shipment.isError && <p role="alert" className="text-sm text-destructive">{shipment.error instanceof Error ? shipment.error.message : "Gagal memuat pengiriman"}</p>}
        {!shipment.isLoading && !s && <p className="text-sm text-muted-foreground">Belum ada pengiriman.</p>}
        {s && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-medium">{s.shipmentNo || "Tanpa nomor (SAMPLE)"}</span>
              <StatusBadge status={shipmentStatusCode(s.status)} size="sm" />
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
              <Info label="Subject" value={s.subject} />
              <Info label="Penerima" value={s.recipientName} />
              <Info label="Kurir" value={s.courier} />
              <Info label="Tanggal despatch" value={s.despatchDate} />
              <Info label="Berat kotor (kg)" value={s.grossWeightKg} />
              <Info label="Tarif per kg" value={s.ratePerKg ? `${s.currencyCode} ${s.ratePerKg}` : ""} />
              <Info label="Jumlah paket" value={s.packageCount ? String(s.packageCount) : ""} />
              <Info label="Alamat" value={s.shipAddress} />
            </dl>
            <ul className="list-disc pl-5 text-sm">
              {s.items.map((it) => <li key={it.itemId}>{it.description || (it.variantId ? `Varian #${it.variantId}` : `Item #${it.adviceItemId}`)}</li>)}
            </ul>
          </>
        )}
      </CardContent>
      <FormDialog open={shipOpen} onOpenChange={setShipOpen} title="Siapkan pengiriman" isLoading={create.isPending} submitText="Buat pengiriman"
        description={type === "COLOR" ? `${itemCount} varian OK dari trial terakhir akan dikirim.` : `${itemCount} item advice akan dikirim.`}
        onSubmit={() => { if (itemCount > 0) submitShip() }}>
        <div className="space-y-3">
          <p className="text-sm">Penerima: {request.requesterName || "-"}</p>
          <LookupSelect id="ship-subject" label="Subject" category="SEND_SUBJECT" value={subject} onChange={setSubject} />
          <div className="space-y-1">
            <Label htmlFor="ship-notes">Catatan</Label>
            <Textarea id="ship-notes" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {itemCount === 0 && <p role="alert" className="text-sm text-destructive">Minimal 1 item untuk dikirim.</p>}
        </div>
      </FormDialog>
      {s && <DespatchDialog shipment={s} defaultAddress={adviceAddress} open={despatchOpen} onOpenChange={setDespatchOpen} />}
    </Card>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="space-y-0.5"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{value || "-"}</dd></div>
}
