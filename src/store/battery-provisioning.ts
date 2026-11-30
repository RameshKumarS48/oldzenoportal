"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Warehouse } from "@/lib/mock/battery-provisioning";
import type { BatteryRecord } from "@/lib/mock/battery-tracking";

/**
 * What Battery Provisioning has changed, kept in the browser (prototype: no
 * backend). Battery Tracking's sample stays as it is; `useBatteries` lays these
 * records over it, so a battery changed here shows its new status and log
 * everywhere, and a battery first seen at Bring-up 1/2 joins the list.
 */

export interface Shipment {
  /** Read-only once created. */
  id: string;
  number: string;
  warehouse: Warehouse;
  batteries: number;
  notes: string;
  registeredAt: number;
  by: string;
}

/** One edit to a shipment: who, when, old → new (Screen 1.4). */
export interface ShipmentEdit {
  shipmentId: string;
  at: number;
  by: string;
  changes: { field: string; from: string; to: string }[];
}

interface State {
  /** Shipments registered here. */
  created: Shipment[];
  /** Edits to any shipment (seed or created), applied in order. */
  edits: ShipmentEdit[];
  /** Latest full record of every battery changed or created here, by serial. */
  batteries: Record<string, BatteryRecord>;
  addShipment: (s: Shipment) => void;
  editShipment: (e: ShipmentEdit) => void;
  saveBattery: (b: BatteryRecord) => void;
}

export const useBatteryProvisioningStore = create<State>()(
  persist(
    (set) => ({
      created: [],
      edits: [],
      batteries: {},
      addShipment: (s) => set((st) => ({ created: [s, ...st.created] })),
      editShipment: (e) => set((st) => ({ edits: [...st.edits, e] })),
      saveBattery: (b) => set((st) => ({ batteries: { ...st.batteries, [b.serialNo]: b } })),
    }),
    { name: "zeno-battery-provisioning", version: 1 }
  )
);

/** Next shipment id: SHIP-0001, SHIP-0002, … */
export function nextShipmentId(existing: { id: string }[]): string {
  const n = existing.map((s) => Number(/^SHIP-(\d+)$/.exec(s.id)?.[1] ?? 0)).reduce((a, b) => Math.max(a, b), 0);
  return `SHIP-${String(n + 1).padStart(4, "0")}`;
}

/** Apply the edits to a shipment, oldest first. */
export function applyEdits(s: Shipment, edits: ShipmentEdit[]): Shipment {
  return edits.filter((e) => e.shipmentId === s.id).reduce((acc, e) => {
    const next = { ...acc };
    for (const c of e.changes) {
      if (c.field === "Shipment Number") next.number = c.to;
      if (c.field === "Warehouse") next.warehouse = c.to as Warehouse;
      if (c.field === "Number of Batteries") next.batteries = Number(c.to);
      if (c.field === "Notes") next.notes = c.to;
    }
    return next;
  }, s);
}
