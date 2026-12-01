/**
 * Sample orphan battery alerts (prototype: the real ones come from engineering's
 * detection). Built from the Portal's own data rather than a typed-out list:
 * every battery is one Battery Tracking knows, every station one of its stations,
 * every reviewer a seeded internal user. Times are counted back from `now`, so
 * the last-7-days cards always have something to show.
 */
import { batteriesAt, STATIONS } from "./battery-tracking";
import { SEED_USERS } from "./users";
import type { OrphanAlert, OrphanEvent, OrphanStatus } from "@/lib/orphan-batteries/types";

export const ORPHAN_SEED_COUNT = 60;
/** How many of them fall inside the last week. */
const RECENT = 22;

const MIN = 60_000;
const HOUR = 60 * MIN;

/** The people who review alerts in the sample: internal users who can act. */
const REVIEWERS = SEED_USERS.filter(
  (u) => u.status === "active" && (u.role === "zeno_super_admin" || u.role === "zeno_admin")
);

const NOTES: Record<Exclude<OrphanStatus, "pending">, string[]> = {
  approved: [
    "Station team confirmed the battery was left in the bay without a swap.",
    "No swap on record for this battery at this station. Confirmed orphan.",
    "",
    "Battery found on the floor beside the cabinet. Collected by the field team.",
  ],
  rejected: [
    "False positive: the swap was recorded 40 seconds after the alert.",
    "Battery was moved by the station technician during maintenance.",
    "Duplicate of an earlier alert for the same battery.",
    "Station was offline and synced the swap later.",
  ],
  investigating: [
    "Asked the station attendant for the CCTV clip.",
    "Checking whether the last rider's swap failed halfway.",
    "Waiting on the field team's visit tomorrow morning.",
  ],
};

/** Status by position: the newest are mostly untouched, older ones mostly decided. */
function statusFor(i: number): OrphanStatus {
  if (i < 4) return "pending";
  if (i < RECENT) return (["approved", "pending", "rejected", "investigating", "approved"] as const)[i % 5];
  return (["approved", "rejected", "approved", "investigating", "rejected", "pending"] as const)[i % 6];
}

/** The sample as seen at `now` (ms), newest first. */
export function orphanAlertsAt(now: number): OrphanAlert[] {
  const batteries = batteriesAt(now).filter((b) => b.imei);
  return Array.from({ length: ORPHAN_SEED_COUNT }, (_, i) => {
    const battery = batteries[(i * 7 + 3) % batteries.length];
    const station = STATIONS[(i * 5 + 1) % STATIONS.length];
    // The first 22 spread over about six days, the rest back to about a month.
    const ago =
      (i < RECENT ? 23 * MIN + i * 6.4 * HOUR : 7.5 * 24 * HOUR + (i - RECENT) * 14 * HOUR) +
      ((i * 2713) % 3600) * 1000;
    const detected = now - Math.round(ago);
    const status = statusFor(i);

    const history: OrphanEvent[] = [
      { at: new Date(detected).toISOString(), kind: "detected", byEmail: "", byName: "" },
    ];
    if (status !== "pending") {
      const who = REVIEWERS[i % REVIEWERS.length];
      // Reviewed a few hours after detection, never later than now.
      const reviewed = detected + Math.min((2 + (i % 9)) * HOUR, Math.floor((now - detected) / 2));
      const notes = NOTES[status];
      const note = notes[i % notes.length];
      history.push({
        at: new Date(reviewed).toISOString(),
        kind: status,
        byEmail: who.email,
        byName: who.name,
        ...(note ? { note } : {}),
      });
    }

    return {
      id: `OB-${String(ORPHAN_SEED_COUNT - i).padStart(6, "0")}`,
      batterySerial: battery.serialNo,
      imei: battery.imei,
      stationCode: station.code,
      detectedAt: new Date(detected).toISOString(),
      status,
      history,
    };
  });
}
