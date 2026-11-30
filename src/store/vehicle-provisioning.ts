"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { VehicleEvent } from "@/lib/vehicle-provisioning/rules";

/**
 * What Vehicle Provisioning keeps beside the bikes themselves (which live in
 * the Vehicle Tracking store): customers onboarded here, phones that were
 * deactivated (they can't be onboarded again), and each bike's log.
 * Prototype: kept in the browser.
 */

export interface OnboardedCustomer {
  phone: string;
  name: string;
  licence: string;
  at: number;
  by: string;
}

interface State {
  customers: OnboardedCustomer[];
  deactivated: string[];
  logs: Record<string, VehicleEvent[]>;
  addCustomer: (c: OnboardedCustomer) => void;
  log: (vin: string, e: VehicleEvent) => void;
}

/** Sample deactivated phones, so the re-onboarding block can be tried. */
const SEED_DEACTIVATED = ["254700111222", "254711000999"];

export const useVehicleProvisioningStore = create<State>()(
  persist(
    (set) => ({
      customers: [],
      deactivated: SEED_DEACTIVATED,
      logs: {},
      addCustomer: (c) => set((s) => ({ customers: [c, ...s.customers] })),
      log: (vin, e) => set((s) => ({ logs: { ...s.logs, [vin]: [e, ...(s.logs[vin] ?? [])] } })),
    }),
    { name: "zeno-vehicle-provisioning", version: 1 }
  )
);
