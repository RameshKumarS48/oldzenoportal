"use client";

import { useMemo, useSyncExternalStore } from "react";
import { batteriesAt, type BatteryRecord } from "@/lib/mock/battery-tracking";
import { seedShipments } from "@/lib/mock/battery-provisioning";
import { applyEdits, useBatteryProvisioningStore, type Shipment } from "@/store/battery-provisioning";
import { storageDays } from "@/lib/battery-provisioning/rules";

type Loaded = { rows: BatteryRecord[]; loadedAt: number };

// Built once, the first time a browser asks, so every render (and the
// presets' "now") sees the same rows until the page reloads.
let loaded: Loaded | null = null;
const subscribe = () => () => {};
function snapshot(): Loaded {
  if (!loaded) {
    const loadedAt = Date.now();
    loaded = { rows: batteriesAt(loadedAt), loadedAt };
  }
  return loaded;
}
const serverSnapshot = () => null;

/**
 * The batteries, dated from when the page loaded, with every change made in
 * Battery Provisioning laid over the sample (and batteries created there added
 * at the top). Null in the server render, which has no "now" that matches the
 * viewer's, so the table fills in just after the page arrives.
 */
export function useBatteries(): Loaded | null {
  const base = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const changed = useBatteryProvisioningStore((s) => s.batteries);
  return useMemo(() => {
    if (!base) return null;
    const known = new Set(base.rows.map((b) => b.serialNo));
    // A stored battery's days run on from when it was saved; Charge due follows them (Screen 2.3).
    const fresh = (b: BatteryRecord): BatteryRecord => {
      const d = b.status === "storage" ? storageDays(b.storage, base.loadedAt) : null;
      return d && b.storage ? { ...b, chargeDue: d.due, storage: { ...b.storage, daysInStorage: d.inStorage, daysSinceCharge: d.sinceCharge } } : b;
    };
    const created = Object.values(changed).map(fresh).filter((b) => !known.has(b.serialNo)).sort((a, b) => (b.events[0]?.at ?? 0) - (a.events[0]?.at ?? 0));
    return { ...base, rows: [...created, ...base.rows.map((b) => (changed[b.serialNo] ? fresh(changed[b.serialNo]) : b))] };
  }, [base, changed]);
}

/** Every shipment, edits applied, newest first: the sample's plus those registered in Battery Provisioning. */
export function useShipments(): Shipment[] | null {
  const base = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const created = useBatteryProvisioningStore((s) => s.created);
  const edits = useBatteryProvisioningStore((s) => s.edits);
  return useMemo(() => {
    if (!base) return null;
    return [...created, ...seedShipments(base.loadedAt)].map((s) => applyEdits(s, edits)).sort((a, b) => b.registeredAt - a.registeredAt);
  }, [base, created, edits]);
}
