/**
 * Seed for Fast Charging pricing: the same plans, rules and history as swap
 * stations (pricing-plans.ts), over the network's fast chargers. One rate per
 * kWh per time slot, all times EAT.
 *
 * The chargers come from the Zeno Charging Network seed: every commissioned
 * fast charger with an asset ID. The rates here are sample figures.
 */

import CHARGING_SEED from "@/lib/mock/charging-seed.json";
import { versionSummary } from "@/lib/pricing/windows";
import type { PlanChange, PricingPlan, RateWindow, StationAssignment } from "@/lib/pricing/types";
import { b, linked, w, type PricingAsset } from "@/lib/mock/pricing-plans";

interface ChargingRow {
  assetType: string;
  assetId: string | null;
  siteId: string;
  siteName: string;
  landmark: string | null;
  town: string | null;
  country: string | null;
  commissionStatus: string | null;
  archivedAt: string | null;
}

export const FC_CHARGERS: PricingAsset[] = (CHARGING_SEED as ChargingRow[])
  .filter((r) => r.assetType === "Fast Charger" && r.assetId && !r.archivedAt && r.commissionStatus === "Commissioned")
  .map((r) => ({
    id: r.assetId!.trim().toUpperCase(),
    shortAddress: r.landmark ?? r.siteName,
    longAddress: `${r.siteId} · ${r.siteName}`,
    regionLabel: r.town ?? "–",
    country: r.country === "Uganda" ? ("UG" as const) : ("KE" as const),
  }))
  // One row per asset ID, in case the sheet repeats one.
  .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
  .sort((x, y) => x.shortAddress.localeCompare(y.shortAddress) || x.id.localeCompare(y.id));

const RAMESH = "Ramesh Kumar";
const WILLIE = "Willie Omondi";

const FC_DEFAULT_RATE = 60;
const l = (start: string, end: string) => linked(start, end, FC_DEFAULT_RATE);

const DEFAULT_WINDOWS: RateWindow[] = [b("00:00:00", "23:59:59", FC_DEFAULT_RATE)];
const NAIROBI_WINDOWS: RateWindow[] = [l("06:00:00", "16:59:59"), w("17:00:00", "20:59:59", 70), w("21:00:00", "05:59:59", 45)];
const UPCOUNTRY_WINDOWS: RateWindow[] = [b("06:00:00", "21:59:59", 55), w("22:00:00", "05:59:59", 40)];

/** The persist version of the Fast Charging pricing store: bump it whenever this seed changes. */
export const FC_SEED_REVISION = 1;

const version = (id: string, at: string, windows: RateWindow[], by: string) => {
  const base = windows.find((x) => x.isBase) ?? windows[0];
  return {
    id, effectiveFrom: at, windows, baseRate: base.rate,
    // Legacy single-rate fields; billing reads `windows`.
    standardRate: base.rate, customWindowStart: "00:00", customWindowEnd: "00:00", customRate: base.rate,
    createdBy: by, createdAt: at,
  };
};

export const FC_SEED_PLANS: PricingPlan[] = [
  { id: "fp-default", name: "Default", isDefault: true, createdAt: "2026-01-01T00:00:00+03:00",
    versions: [version("fv-default-1", "2026-01-01T00:00:00+03:00", DEFAULT_WINDOWS, RAMESH)] },
  { id: "fp-nairobi", name: "Nairobi Evening", isDefault: false, createdAt: "2026-10-05T10:00:00+03:00",
    versions: [version("fv-nairobi-1", "2026-10-05T10:00:00+03:00", NAIROBI_WINDOWS, WILLIE)] },
  { id: "fp-upcountry", name: "Upcountry Saver", isDefault: false, createdAt: "2026-10-12T09:30:00+03:00",
    versions: [version("fv-upcountry-1", "2026-10-12T09:30:00+03:00", UPCOUNTRY_WINDOWS, RAMESH)] },
];

const assign = (planId: string, ids: string[], at: string, by: string): StationAssignment[] =>
  ids.map((stationId) => ({
    id: `fa-${planId}-${stationId}`, stationId, planId, effectiveFrom: at, assignedBy: by, assignedAt: at, reason: "plan_created" as const,
  }));

const NAIROBI = FC_CHARGERS.filter((c) => c.regionLabel === "Nairobi").slice(0, 12).map((c) => c.id);
const UPCOUNTRY = FC_CHARGERS.filter((c) => c.regionLabel === "Nyeri" || c.regionLabel === "Nanyuki").map((c) => c.id);

export const FC_SEED_ASSIGNMENTS: StationAssignment[] = [
  ...assign("fp-nairobi", NAIROBI, "2026-10-05T10:00:00+03:00", WILLIE),
  ...assign("fp-upcountry", UPCOUNTRY, "2026-10-12T09:30:00+03:00", RAMESH),
];

export const FC_SEED_CHANGES: PlanChange[] = [
  { id: "fc-01", planId: "fp-default", at: "2026-01-01T00:00:00+03:00", by: RAMESH, kind: "created",
    summary: `Created Default: ${versionSummary({ windows: DEFAULT_WINDOWS })}`, effectiveFrom: "2026-01-01T00:00:00+03:00" },
  { id: "fc-02", planId: "fp-nairobi", at: "2026-10-05T10:00:00+03:00", by: WILLIE, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: NAIROBI_WINDOWS })}`, effectiveFrom: "2026-10-05T10:00:00+03:00" },
  { id: "fc-03", planId: "fp-nairobi", at: "2026-10-05T10:00:00+03:00", by: WILLIE, kind: "stations_assigned",
    summary: `Moved ${NAIROBI.length} chargers here`, effectiveFrom: "2026-10-05T10:00:00+03:00" },
  { id: "fc-04", planId: "fp-upcountry", at: "2026-10-12T09:30:00+03:00", by: RAMESH, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: UPCOUNTRY_WINDOWS })}`, effectiveFrom: "2026-10-12T09:30:00+03:00" },
  { id: "fc-05", planId: "fp-upcountry", at: "2026-10-12T09:30:00+03:00", by: RAMESH, kind: "stations_assigned",
    summary: `Moved all Nyeri and Nanyuki chargers here (${UPCOUNTRY.length})`, effectiveFrom: "2026-10-12T09:30:00+03:00" },
];
