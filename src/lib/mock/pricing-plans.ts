/**
 * Seed for Custom Pricing. Kenya only, KES per kWh, all times EAT.
 *
 * Today's flat swap rate works out to ~90 KES/kWh (total_points / total_kWh on
 * the swap sample), so Default's rate stays at 90. One rate per window: no slabs.
 *
 * Every pricing screen reads a version's `windows`: the rest-of-day hours
 * (`b`, isBase) and the custom windows (`w`), and so does billing. The
 * Standard / Custom fields beside them are legacy and equal
 * `legacyFromWindows(windows)`.
 */

import { SWAP_STATIONS, type SwapStation } from "@/lib/mock/kpi-infra";
import { versionSummary } from "@/lib/pricing/windows";
import type { CountryCode } from "@/lib/pricing/country";
import type { PlanChange, PricingPlan, RateWindow, StationAssignment } from "@/lib/pricing/types";

// ── Stations ─────────────────────────────────────────────────────────────────

/** Street-level address per station. The short address is the station's name. */
export const STATION_LONG_ADDRESS: Record<string, string> = {
  BS0002: "Peak Place, Kenyatta Ave, Nanyuki Town, Laikipia County",
  BS0003: "Dormans Coffee, Lumumba Rd, Nanyuki Town, Laikipia County",
  BS0005: "Nan Matt Petrol Station 1, Nanyuki–Meru Rd, Laikipia County",
  BS0006: "Zeno Hub, Kimathi Way, Nyeri Town, Nyeri County",
  BS0007: "Zeno Hub, King'ara Rd, Kiambu Rd, Kiambu County",
  BS0008: "Zeno Hub, Rungiri, Waiyaki Way, Kiambu County",
  BS0009: "Zeno Hub, Eastern Bypass, Ruai, Nairobi",
  BS0010: "Zeno Hub, Garissa Rd, Thika Town, Kiambu County",
  BS0014: "Jubilee House, Airport North Rd, Imara Daima, Nairobi",
  BS0016: "Peak Place 2, Laikipia Rd, Nanyuki Town, Laikipia County",
  BS0017: "Extra Miles, 1st Ave, Eastleigh, Nairobi",
  BS0018: "Be Energy, Kangundo Rd, Kayole, Nairobi",
  BS0019: "District Mall, Mombasa Rd, South B, Nairobi",
  BS0021: "M Square Mall, Ngong Rd, Kilimani, Nairobi",
  BS0022: "Pop Up Mall, Limuru Rd, Parklands, Nairobi",
  BS0024: "Mavuno Garage, Hospital Rd, Upperhill, Nairobi",
  BS0025: "Kasarani Hub, Thika Rd, Kasarani, Nairobi",
  BS0027: "Zeno Hub, Waiyaki Way, Westlands, Nairobi",
  BS0029: "Cumulus Suppliers, Gakere Rd, Nyeri Town, Nyeri County",
  BS0030: "Headquarters Inn, Langata Rd, Langata, Nairobi",
  BS0031: "Wabi Energy, Jogoo Rd, Makadara, Nairobi",
  BS0032: "Jam Rescue, Jogoo Rd, Buruburu, Nairobi",
  BS0033: "Quickmart, Argwings Kodhek Rd, Kilimani, Nairobi",
  BS0034: "Ngangarithi Market, Nyeri–Othaya Rd, Nyeri County",
  BS0037: "Quickmart, Limuru Rd, Ruaka, Kiambu County",
  BS0038: "Quickmart, Gatundu Rd, Kileleshwa, Nairobi",
  BS0040: "Kenya Continental Hotel, Rhapta Rd, Westlands, Nairobi",
  BS0043: "Zeno HQ, Baba Dogo Rd, Ruaraka, Nairobi",
  BS0045: "KFA Store, Naromoru Town, Nyeri County",
  BS0047: "Nan Matt Petrol Station 2, Nanyuki–Nyeri Rd, Laikipia County",
  BS0065: "One Stop Arcade, Karen Rd, Karen, Nairobi",
};

export const PRICING_REGIONS: { key: SwapStation["region"]; label: string }[] = [
  { key: "nbo", label: "Nairobi" },
  { key: "nanyuki", label: "Nanyuki" },
  { key: "nyeri", label: "Nyeri" },
];

/** Something a pricing plan prices: a swap station, or a fast charger (fc-pricing-plans.ts). */
export interface PricingAsset {
  /** Upper-case code: a station's "BS0021", a charger's asset ID. */
  id: string;
  shortAddress: string;
  longAddress: string;
  regionLabel: string;
  country: CountryCode;
}

export interface PricingStation extends PricingAsset {
  region: SwapStation["region"];
}

export const PRICING_STATIONS: PricingStation[] = SWAP_STATIONS.map((s) => ({
  id: s.id,
  shortAddress: s.name,
  longAddress: STATION_LONG_ADDRESS[s.id] ?? s.location,
  region: s.region,
  regionLabel: PRICING_REGIONS.find((r) => r.key === s.region)?.label ?? s.location,
  country: "KE" as const,
})).sort((a, b) => a.id.localeCompare(b.id));

export const ALL_STATION_IDS = PRICING_STATIONS.map((s) => s.id);

// ── Plans ────────────────────────────────────────────────────────────────────

const RAMESH = "Ramesh Kumar";
const WILLIE = "Willie Omondi";
const VIJAY = "Vijayanand P";

/** Shorthand for a custom window: start, end (both "HH:mm:ss", inclusive) and its rate. */
export const w = (start: string, end: string, rate: number): RateWindow => ({ start, end, rate, isBase: false });
/** The same for rest-of-day hours. */
export const b = (start: string, end: string, rate: number): RateWindow => ({ start, end, rate, isBase: true });
/** Hours linked to the Default Rate ("Fill with Default Rate"): a copy of Default's rate. */
export const linked = (start: string, end: string, rate: number): RateWindow => ({ start, end, rate, isBase: true, linkedToDefault: true });
const l = (start: string, end: string) => linked(start, end, 90);

/** Default is one rate for the whole day: the Default Rate. */
const DEFAULT_WINDOWS = [b("00:00:00", "23:59:59", 90)];
const CBD_WINDOWS = [b("06:00:00", "16:59:59", 100), w("17:00:00", "21:59:59", 110), w("22:00:00", "05:59:59", 70)];
const UPCOUNTRY_WINDOWS = [b("06:00:00", "21:59:59", 80), w("22:00:00", "05:59:59", 60)];
const NIGHT_RIDER_WINDOWS = [l("05:00:00", "16:59:59"), w("17:00:00", "22:59:59", 95), w("23:00:00", "04:59:59", 55)];
const NOV_REVISION_WINDOWS = [
  w("06:00:00", "07:59:59", 100),
  b("08:00:00", "16:59:59", 95),
  w("17:00:00", "21:59:59", 105),
  w("22:00:00", "05:59:59", 65),
];
/** Five slots at five different rates, around hours linked to the Default Rate: the day bar's full teal scale. */
const COMMUTER_PILOT_WINDOWS = [
  w("00:00:00", "04:59:59", 60),
  w("05:00:00", "06:59:59", 80),
  w("07:00:00", "09:59:59", 115),
  l("10:00:00", "15:59:59"),
  w("16:00:00", "18:59:59", 105),
  w("19:00:00", "21:59:59", 95),
  l("22:00:00", "23:59:59"),
];

/**
 * The seed's revision, which is the pricing store's persist version: bump it
 * whenever the seed changes, so browsers drop their saved copy for the new
 * seed. It lives here, beside the seed, so the seed and its version always
 * change in the same edit (a hot reload between the two would save the old
 * seed under the new version).
 */
export const SEED_REVISION = 14;

export const SEED_PLANS: PricingPlan[] = [
  {
    id: "pp-default",
    name: "Default",
    isDefault: true,
    createdAt: "2026-01-01T00:00:00+03:00",
    versions: [
      {
        id: "pv-default-1",
        effectiveFrom: "2026-01-01T00:00:00+03:00",
        windows: DEFAULT_WINDOWS,
        baseRate: 90,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 90,
        customWindowStart: "00:00",
        customWindowEnd: "00:00",
        customRate: 90,
        createdBy: RAMESH,
        createdAt: "2025-12-20T10:00:00+03:00",
      },
    ],
  },
  {
    id: "pp-nbo-cbd",
    name: "Nairobi CBD",
    isDefault: false,
    createdAt: "2026-08-25T11:20:00+03:00",
    versions: [
      {
        id: "pv-nbo-cbd-1",
        effectiveFrom: "2026-09-01T00:00:00+03:00",
        windows: CBD_WINDOWS,
        baseRate: 100,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 100,
        customWindowStart: "22:00",
        customWindowEnd: "06:00",
        customRate: 70,
        createdBy: WILLIE,
        createdAt: "2026-08-25T11:20:00+03:00",
      },
    ],
  },
  {
    id: "pp-upcountry",
    name: "Upcountry Saver",
    isDefault: false,
    createdAt: "2026-09-08T14:00:00+03:00",
    versions: [
      {
        id: "pv-upcountry-1",
        effectiveFrom: "2026-09-15T00:00:00+03:00",
        windows: UPCOUNTRY_WINDOWS,
        baseRate: 80,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 80,
        customWindowStart: "22:00",
        customWindowEnd: "06:00",
        customRate: 60,
        createdBy: VIJAY,
        createdAt: "2026-09-08T14:00:00+03:00",
      },
    ],
  },
  {
    id: "pp-night-rider",
    name: "Night Rider Promo",
    isDefault: false,
    createdAt: "2026-09-05T16:45:00+03:00",
    versions: [
      {
        id: "pv-night-rider-1",
        effectiveFrom: "2026-09-10T00:00:00+03:00",
        windows: NIGHT_RIDER_WINDOWS,
        baseRate: 90,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 90,
        customWindowStart: "23:00",
        customWindowEnd: "05:00",
        customRate: 55,
        createdBy: RAMESH,
        createdAt: "2026-09-05T16:45:00+03:00",
      },
    ],
  },
  {
    id: "pp-nov-revision",
    name: "Nov 2026 Revision",
    isDefault: false,
    createdAt: "2026-10-21T15:30:00+03:00",
    versions: [
      {
        id: "pv-nov-revision-1",
        effectiveFrom: "2026-10-21T15:30:00+03:00",
        windows: NOV_REVISION_WINDOWS,
        baseRate: 95,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 95,
        customWindowStart: "22:00",
        customWindowEnd: "06:00",
        customRate: 65,
        createdBy: WILLIE,
        createdAt: "2026-10-21T15:30:00+03:00",
      },
    ],
  },
  {
    id: "pp-peak-pilot",
    name: "Commuter Hours Pilot",
    isDefault: false,
    createdAt: "2026-10-26T09:00:00+03:00",
    versions: [
      {
        id: "pv-peak-pilot-1",
        effectiveFrom: "2026-10-26T09:00:00+03:00",
        windows: COMMUTER_PILOT_WINDOWS,
        baseRate: 90,
        // Legacy single-rate fields; billing reads `windows`.
        standardRate: 90,
        customWindowStart: "07:00",
        customWindowEnd: "10:00",
        customRate: 115,
        createdBy: RAMESH,
        createdAt: "2026-10-26T09:00:00+03:00",
      },
    ],
  },
];

// ── Assignments ──────────────────────────────────────────────────────────────

function assign(planId: string, ids: string[], effectiveFrom: string, by: string, at: string): StationAssignment[] {
  return ids.map((stationId) => ({
    id: `sa-${planId}-${stationId}-${effectiveFrom.slice(0, 10)}`,
    stationId,
    planId,
    effectiveFrom,
    assignedBy: by,
    assignedAt: at,
    reason: "assigned" as const,
  }));
}

const CBD = ["BS0021", "BS0022", "BS0024", "BS0027", "BS0040"];
const UPCOUNTRY = PRICING_STATIONS.filter((s) => s.region !== "nbo").map((s) => s.id);
const NIGHT_RIDER = ["BS0009", "BS0025", "BS0043"];

export const SEED_ASSIGNMENTS: StationAssignment[] = [
  ...assign("pp-nbo-cbd", CBD, "2026-09-01T00:00:00+03:00", WILLIE, "2026-08-25T11:24:00+03:00"),
  ...assign("pp-upcountry", UPCOUNTRY, "2026-09-15T00:00:00+03:00", VIJAY, "2026-09-08T14:06:00+03:00"),
  ...assign("pp-night-rider", NIGHT_RIDER, "2026-09-10T00:00:00+03:00", RAMESH, "2026-09-05T16:50:00+03:00"),
];

// ── Change history ───────────────────────────────────────────────────────────

export const SEED_CHANGES: PlanChange[] = [
  { id: "pc-01", planId: "pp-default", at: "2025-12-20T10:00:00+03:00", by: RAMESH, kind: "created",
    summary: `Created Default: ${versionSummary({ windows: DEFAULT_WINDOWS })}`, effectiveFrom: "2026-01-01T00:00:00+03:00" },

  { id: "pc-02", planId: "pp-nbo-cbd", at: "2026-08-25T11:20:00+03:00", by: WILLIE, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: CBD_WINDOWS })}`, effectiveFrom: "2026-09-01T00:00:00+03:00" },
  { id: "pc-03", planId: "pp-nbo-cbd", at: "2026-08-25T11:24:00+03:00", by: WILLIE, kind: "stations_assigned",
    summary: `Moved ${CBD.length} stations here`, effectiveFrom: "2026-09-01T00:00:00+03:00" },

  { id: "pc-05", planId: "pp-upcountry", at: "2026-09-08T14:00:00+03:00", by: VIJAY, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: UPCOUNTRY_WINDOWS })}`, effectiveFrom: "2026-09-15T00:00:00+03:00" },
  { id: "pc-06", planId: "pp-upcountry", at: "2026-09-08T14:06:00+03:00", by: VIJAY, kind: "stations_assigned",
    summary: `Moved all Nanyuki and Nyeri stations here (${UPCOUNTRY.length})`, effectiveFrom: "2026-09-15T00:00:00+03:00" },

  { id: "pc-07", planId: "pp-night-rider", at: "2026-09-05T16:45:00+03:00", by: RAMESH, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: NIGHT_RIDER_WINDOWS })}`, effectiveFrom: "2026-09-10T00:00:00+03:00" },
  { id: "pc-08", planId: "pp-night-rider", at: "2026-09-05T16:50:00+03:00", by: RAMESH, kind: "stations_assigned",
    summary: `Moved ${NIGHT_RIDER.length} stations here`, effectiveFrom: "2026-09-10T00:00:00+03:00" },

  { id: "pc-09", planId: "pp-nov-revision", at: "2026-10-21T15:30:00+03:00", by: WILLIE, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: NOV_REVISION_WINDOWS })}`, effectiveFrom: "2026-10-21T15:30:00+03:00" },

  { id: "pc-10", planId: "pp-peak-pilot", at: "2026-10-26T09:00:00+03:00", by: RAMESH, kind: "created",
    summary: `Created plan: ${versionSummary({ windows: COMMUTER_PILOT_WINDOWS })}`, effectiveFrom: "2026-10-26T09:00:00+03:00" },
];
