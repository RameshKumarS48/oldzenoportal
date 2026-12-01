/**
 * An orphan battery alert: the detection saw a battery at a swap station with
 * no swap that accounts for it. Ops reviews each one: Approved = it really was
 * an orphan battery, Rejected = false positive (feedback for engineering),
 * Investigating = still being looked at, with notes.
 */

export type OrphanStatus = "pending" | "approved" | "rejected" | "investigating";

/** What a reviewer can do to an alert. */
export type OrphanAction = "approve" | "reject" | "investigate" | "note" | "reopen";

/** One line of an alert's history. "detected" is the system's own first entry. */
export type OrphanEventKind = "detected" | "approved" | "rejected" | "investigating" | "note" | "reopened";

export interface OrphanEvent {
  /** ISO time. */
  at: string;
  kind: OrphanEventKind;
  /** The signed-in user who did it; empty on "detected". */
  byEmail: string;
  byName: string;
  note?: string;
}

export interface OrphanAlert {
  /** "OB-000042". */
  id: string;
  /** The battery's serial number (its BIN): Battery Tracking's key. */
  batterySerial: string;
  imei: string;
  /** "BS0025". */
  stationCode: string;
  /** ISO time. */
  detectedAt: string;
  status: OrphanStatus;
  /** Oldest first, starting with "detected". Only ever added to. */
  history: OrphanEvent[];
}
