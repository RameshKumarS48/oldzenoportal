"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { WAREHOUSES, type Warehouse } from "@/lib/mock/battery-provisioning";
import { checkBatteryCount, checkNotes, checkShipmentNumber, checkWarehouse } from "@/lib/battery-provisioning/rules";
import { nextShipmentId, useBatteryProvisioningStore, type Shipment } from "@/store/battery-provisioning";
import { useShipments } from "@/components/battery-tracking/use-batteries";
import { ReadOnlyNote, Section, SuccessModal, errCls, fmtDateTime, hintCls, inputCls, labelCls, useActor, useCanAct } from "./shared";

/** Screen 1.1 to 1.4: register a shipment, find one, correct one. Batteries aren't entered here. */
export function ReceiveShipment() {
  const canAct = useCanAct();
  const shipments = useShipments() ?? [];
  const searchRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<Shipment | null>(null);

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        {!canAct && <ReadOnlyNote />}
        <RegisterShipment shipments={shipments} canAct={canAct} onUpdateExisting={() => searchRef.current?.scrollIntoView({ behavior: "smooth" })} />
      </div>
      <div ref={searchRef}>
        <FindShipments shipments={shipments} onOpen={setEditing} />
      </div>
      {editing && <UpdateShipment shipment={editing} shipments={shipments} canAct={canAct} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ShipmentFields({ v, set, errors, shown }: {
  v: { number: string; warehouse: Warehouse | ""; batteries: string; notes: string };
  set: (k: "number" | "warehouse" | "batteries" | "notes", val: string) => void;
  errors: Record<string, string | null>;
  shown: (k: string) => string | null;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor="sh-number" className={labelCls}>Shipment Number</label>
        <input id="sh-number" value={v.number} onChange={(e) => set("number", e.target.value)} placeholder="e.g. SHP-KE-2026-060" className={cn(inputCls, "font-mono", shown("number") && "border-red-300")} />
        {shown("number") ? <p className={errCls}>{shown("number")}</p> : <p className={hintCls}>Typed in: the Portal has no scanner.</p>}
      </div>
      <div>
        <label htmlFor="sh-wh" className={labelCls}>Warehouse</label>
        <select id="sh-wh" value={v.warehouse} onChange={(e) => set("warehouse", e.target.value)} className={cn(inputCls, shown("warehouse") && "border-red-300")}>
          <option value="">Select your warehouse</option>
          {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
        {shown("warehouse") && <p className={errCls}>{shown("warehouse")}</p>}
      </div>
      <div>
        <label htmlFor="sh-count" className={labelCls}>Number of Batteries</label>
        <input id="sh-count" inputMode="numeric" value={v.batteries} onChange={(e) => set("batteries", e.target.value)} className={cn(inputCls, shown("batteries") && "border-red-300")} />
        {shown("batteries") && <p className={errCls}>{shown("batteries")}</p>}
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="sh-notes" className={labelCls}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
        <textarea id="sh-notes" rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} className={inputCls} />
        {errors.notes && <p className={errCls}>{errors.notes}</p>}
      </div>
    </div>
  );
}

function RegisterShipment({ shipments, canAct, onUpdateExisting }: { shipments: Shipment[]; canAct: boolean; onUpdateExisting: () => void }) {
  const actor = useActor();
  const add = useBatteryProvisioningStore((s) => s.addShipment);
  const empty = { number: "", warehouse: "" as Warehouse | "", batteries: "", notes: "" };
  const [v, setV] = useState(empty);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<Shipment | null>(null);

  const errors = {
    number: checkShipmentNumber(v.number, shipments),
    warehouse: checkWarehouse(v.warehouse),
    batteries: checkBatteryCount(v.batteries),
    notes: checkNotes(v.notes, { required: false }),
  };
  const bad = Object.values(errors).some(Boolean);
  const shown = (k: string) => (tried ? errors[k as keyof typeof errors] : null);

  const save = () => {
    setTried(true);
    if (bad || !canAct) return;
    const a = actor();
    const s: Shipment = { id: nextShipmentId(shipments), number: v.number.trim(), warehouse: v.warehouse as Warehouse, batteries: Number(v.batteries), notes: v.notes.trim(), registeredAt: a.now, by: a.who };
    add(s);
    setDone(s);
    setV(empty);
    setTried(false);
  };

  return (
    <Section title="Receive Shipment" hint="Register an incoming shipment. Batteries get their own record at their first Bring-up 1/2.">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <fieldset disabled={!canAct} className="space-y-4">
          <ShipmentFields v={v} set={(k, val) => setV((s) => ({ ...s, [k]: val }))} errors={errors} shown={shown} />
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onUpdateExisting}>Update Existing Shipment</Button>
          <Button type="submit" variant="primary" disabled={!canAct}>Register As New Shipment</Button>
        </div>
      </form>
      <SuccessModal open={!!done} title="Shipment Registered Successfully" onClose={() => setDone(null)}>
        {done && (
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1">
            <dt className="text-slate-400">Shipment ID</dt><dd className="font-mono text-slate-800">{done.id}</dd>
            <dt className="text-slate-400">Shipment Number</dt><dd className="font-mono text-slate-800">{done.number}</dd>
            <dt className="text-slate-400">Date & Time</dt><dd className="text-slate-800">{fmtDateTime(done.registeredAt)}</dd>
            <dt className="text-slate-400">Received By</dt><dd className="text-slate-800">{done.by}</dd>
          </dl>
        )}
      </SuccessModal>
    </Section>
  );
}

function FindShipments({ shipments, onOpen }: { shipments: Shipment[]; onOpen: (s: Shipment) => void }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [number, setNumber] = useState("");
  const [applied, setApplied] = useState({ from: "", to: "", warehouse: "", number: "" });
  const rangeBad = from && to && from > to;

  const list = useMemo(() => shipments.filter((s) => {
    const day = new Date(s.registeredAt).toISOString().slice(0, 10);
    if (applied.from && day < applied.from) return false;
    if (applied.to && day > applied.to) return false;
    if (applied.warehouse && s.warehouse !== applied.warehouse) return false;
    if (applied.number && !s.number.toLowerCase().includes(applied.number.trim().toLowerCase())) return false;
    return true;
  }), [shipments, applied]);

  return (
    <Section title="Find a shipment" hint="All filters are optional. Newest first. Open one to update it.">
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (!rangeBad) setApplied({ from, to, warehouse, number }); }} className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="f-from" className={labelCls}>From</label>
          <input id="f-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-to" className={labelCls}>To</label>
          <input id="f-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          {rangeBad && <p className={errCls}>The end date is before the start date.</p>}
        </div>
        <div>
          <label htmlFor="f-wh" className={labelCls}>Warehouse</label>
          <select id="f-wh" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className={inputCls}>
            <option value="">All warehouses</option>
            {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-num" className={labelCls}>Shipment Number</label>
          <input id="f-num" value={number} onChange={(e) => setNumber(e.target.value)} className={cn(inputCls, "font-mono")} />
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => { setFrom(""); setTo(""); setWarehouse(""); setNumber(""); setApplied({ from: "", to: "", warehouse: "", number: "" }); }}>Clear</Button>
          <Button type="submit" variant="teal" disabled={!!rangeBad}>Search with Filter</Button>
        </div>
      </form>
      <ul className="max-h-[420px] divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
        {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-400">No shipments match these filters.</li>}
        {list.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onOpen(s)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <span>
                <span className="block font-mono text-sm font-semibold text-slate-800">{s.number}</span>
                <span className="block text-xs text-slate-500">{s.warehouse} · {s.batteries} batteries</span>
              </span>
              <span className="text-xs text-slate-400">{fmtDateTime(s.registeredAt)}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function UpdateShipment({ shipment, shipments, canAct, onClose }: { shipment: Shipment; shipments: Shipment[]; canAct: boolean; onClose: () => void }) {
  const actor = useActor();
  const editShipment = useBatteryProvisioningStore((s) => s.editShipment);
  const history = useBatteryProvisioningStore((s) => s.edits).filter((e) => e.shipmentId === shipment.id).slice().reverse();
  const [v, setV] = useState({ number: shipment.number, warehouse: shipment.warehouse as Warehouse | "", batteries: String(shipment.batteries), notes: shipment.notes });
  const [tried, setTried] = useState(false);
  const errors = {
    number: checkShipmentNumber(v.number, shipments, shipment.id),
    warehouse: checkWarehouse(v.warehouse),
    batteries: checkBatteryCount(v.batteries),
    notes: checkNotes(v.notes, { required: false }),
  };
  const bad = Object.values(errors).some(Boolean);
  const shown = (k: string) => (tried ? errors[k as keyof typeof errors] : null);

  const save = () => {
    setTried(true);
    if (bad || !canAct) return;
    const changes = [
      ["Shipment Number", shipment.number, v.number.trim()],
      ["Warehouse", shipment.warehouse, v.warehouse],
      ["Number of Batteries", String(shipment.batteries), String(Number(v.batteries))],
      ["Notes", shipment.notes, v.notes.trim()],
    ].filter(([, a, b]) => a !== b).map(([field, from, to]) => ({ field, from, to }));
    if (!changes.length) { onClose(); return; }
    const a = actor();
    editShipment({ shipmentId: shipment.id, at: a.now, by: a.who, changes });
    toast.success("Shipment updated", `${changes.length} ${changes.length === 1 ? "change" : "changes"} logged.`);
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="Update Shipment" className="max-w-lg">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div>
          <p className={labelCls}>Shipment Id</p>
          <p className="font-mono text-sm text-slate-700">{shipment.id}</p>
        </div>
        <fieldset disabled={!canAct}>
          <ShipmentFields v={v} set={(k, val) => setV((s) => ({ ...s, [k]: val }))} errors={errors} shown={shown} />
        </fieldset>
        {history.length > 0 && (
          <div>
            <p className={labelCls}>Edits</p>
            <ul className="space-y-1 text-xs text-slate-500">
              {history.map((h, i) => (
                <li key={i}>{fmtDateTime(h.at)} · {h.by}: {h.changes.map((c) => `${c.field} ${c.from || "–"} → ${c.to || "–"}`).join("; ")}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          {canAct && <Button type="submit" variant="primary">Update shipment</Button>}
        </div>
      </form>
    </Modal>
  );
}
