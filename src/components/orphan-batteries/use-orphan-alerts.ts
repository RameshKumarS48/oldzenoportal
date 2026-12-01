"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { orphanAlertsAt } from "@/lib/mock/orphan-batteries";
import { ORPHAN_STORE_KEY, useOrphanBatteriesStore } from "@/store/orphan-batteries";
import type { OrphanAlert } from "@/lib/orphan-batteries/types";

type Loaded = { rows: OrphanAlert[]; loadedAt: number };

// Built once, the first time a browser asks, so every render sees the same
// rows until the page reloads (as Battery Tracking's sample does).
let loaded: Loaded | null = null;
const subscribe = () => () => {};
function snapshot(): Loaded {
  if (!loaded) {
    const loadedAt = Date.now();
    loaded = { rows: orphanAlertsAt(loadedAt), loadedAt };
  }
  return loaded;
}
const serverSnapshot = () => null;

/**
 * The alerts, newest first, with every review made in this browser laid over
 * the sample. Null in the server render, which has no "now" that matches the
 * viewer's.
 */
export function useOrphanAlerts(): Loaded | null {
  const base = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const changed = useOrphanBatteriesStore((s) => s.changed);

  // A review saved in another tab shows here too, so nobody acts on a stale status.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === ORPHAN_STORE_KEY) void useOrphanBatteriesStore.persist.rehydrate();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return useMemo(() => {
    if (!base) return null;
    const rows = base.rows
      .map((a) => changed[a.id] ?? a)
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
    return { rows, loadedAt: base.loadedAt };
  }, [base, changed]);
}
