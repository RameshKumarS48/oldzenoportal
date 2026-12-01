"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { OrphanAlert } from "@/lib/orphan-batteries/types";

/**
 * What reviewers have done to orphan battery alerts, kept in the browser
 * (prototype: no backend). The sample stays as it is; `useOrphanAlerts` lays
 * these records over it. A reviewed alert is saved whole, so its detection time
 * and history stay fixed from then on.
 */
interface State {
  /** Latest full record of every alert acted on here, by alert ID. */
  changed: Record<string, OrphanAlert>;
  save: (a: OrphanAlert) => void;
}

export const ORPHAN_STORE_KEY = "zeno-orphan-batteries";

export const useOrphanBatteriesStore = create<State>()(
  persist(
    (set) => ({
      changed: {},
      save: (a) => set((st) => ({ changed: { ...st.changed, [a.id]: a } })),
    }),
    { name: ORPHAN_STORE_KEY, version: 1 }
  )
);
