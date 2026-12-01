/**
 * Orphan Battery's rules. Pure functions only, so the screen and
 * scripts/check-orphan-battery-rules.ts agree.
 */
import type { OrphanAction, OrphanAlert, OrphanEvent, OrphanEventKind, OrphanStatus } from "./types";

export type Check<T> = { ok: true; value: T } | { ok: false; message: string };
const allow = <T,>(value: T): Check<T> => ({ ok: true, value });
const block = <T,>(message: string): Check<T> => ({ ok: false, message });

// ── Messages ─────────────────────────────────────────────────────────────────

export const NOTE_MAX = 500;
export const MSG = {
  noteRequired: "Add a note.",
  noteTooLong: `Keep the note to ${NOTE_MAX} characters or fewer.`,
  viewOnly: "You have view-only access to Orphan Battery.",
  noUser: "Sign in again to record this action.",
  stale: "This alert was already updated. Check its latest status and try again.",
  notAllowed: "This action isn't available for the alert's current status.",
} as const;

// ── Labels ───────────────────────────────────────────────────────────────────

export const STATUS_LABELS: Record<OrphanStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  investigating: "Investigating",
};

export const EVENT_LABELS: Record<OrphanEventKind, string> = {
  detected: "Detected",
  approved: "Approved",
  rejected: "Rejected",
  investigating: "Investigation started",
  note: "Note added",
  reopened: "Reopened",
};

// ── Notes ────────────────────────────────────────────────────────────────────

/** Only Approve can go without a note. */
export const noteRequired = (action: OrphanAction) => action !== "approve";

/** The note as it will be saved (trimmed), or why it can't be. */
export function checkNote(raw: string, action: OrphanAction): Check<string> {
  const note = raw.trim();
  if (!note && noteRequired(action)) return block(MSG.noteRequired);
  if (note.length > NOTE_MAX) return block(MSG.noteTooLong);
  return allow(note);
}

// ── Actions ──────────────────────────────────────────────────────────────────

const MOVES: Record<OrphanStatus, OrphanAction[]> = {
  pending: ["approve", "reject", "investigate"],
  investigating: ["approve", "reject", "note"],
  approved: ["reopen"],
  rejected: ["reopen"],
};

/** The actions on offer for an alert in this status; none for someone who can only view. */
export function allowedActions(status: OrphanStatus, canWrite: boolean): OrphanAction[] {
  return canWrite ? MOVES[status] : [];
}

const RESULT: Record<OrphanAction, { status: OrphanStatus | null; kind: OrphanEventKind }> = {
  approve: { status: "approved", kind: "approved" },
  reject: { status: "rejected", kind: "rejected" },
  investigate: { status: "investigating", kind: "investigating" },
  note: { status: null, kind: "note" },
  reopen: { status: "pending", kind: "reopened" },
};

/** Who is acting, taken from the signed-in account, and when. */
export interface Actor {
  email: string;
  name: string;
  canWrite: boolean;
  now: number;
}

/**
 * Applies an action and returns the new alert (the input is never changed).
 * `seenStatus` is the status the reviewer was looking at when they chose the
 * action: if the alert has moved on since (another tab, another person), the
 * action is refused instead of landing on a status they never saw.
 */
export function act(
  alert: OrphanAlert, action: OrphanAction, rawNote: string, actor: Actor, seenStatus: OrphanStatus = alert.status
): Check<OrphanAlert> {
  if (!actor.canWrite) return block(MSG.viewOnly);
  if (!actor.email.trim()) return block(MSG.noUser);
  if (alert.status !== seenStatus) return block(MSG.stale);
  if (!MOVES[alert.status].includes(action)) return block(MSG.notAllowed);
  const note = checkNote(rawNote, action);
  if (!note.ok) return note;

  const { status, kind } = RESULT[action];
  const event: OrphanEvent = {
    at: new Date(actor.now).toISOString(),
    kind,
    byEmail: actor.email.trim(),
    byName: actor.name.trim(),
    ...(note.value ? { note: note.value } : {}),
  };
  return allow({ ...alert, status: status ?? alert.status, history: [...alert.history, event] });
}

/** The latest thing a person did to the alert, or null while it is untouched. */
export function lastAction(alert: OrphanAlert): OrphanEvent | null {
  for (let i = alert.history.length - 1; i >= 0; i--) {
    if (alert.history[i].kind !== "detected") return alert.history[i];
  }
  return null;
}

// ── Days (EAT) ───────────────────────────────────────────────────────────────

/** Stations are in Nairobi, so a "day" is an EAT day (UTC+3), whatever the viewer's zone. */
const EAT_MS = 3 * 3_600_000;
const DAY_MS = 86_400_000;

/** The EAT calendar day of a moment, as YYYY-MM-DD. */
export const eatDay = (ms: number) => new Date(ms + EAT_MS).toISOString().slice(0, 10);

/** The last `days` EAT days, today included: 7 → today and the six days before it. */
export function lastDays(now: number, days: number): { from: string; to: string } {
  return { from: eatDay(now - (days - 1) * DAY_MS), to: eatDay(now) };
}

/** Whether a time falls on an EAT day from `from` to `to`, both included. */
export function inDays(iso: string, range: { from: string; to: string }): boolean {
  const day = eatDay(new Date(iso).getTime());
  return day >= range.from && day <= range.to;
}

// ── KPI cards ────────────────────────────────────────────────────────────────

export const KPI_DAYS = 7;

export interface WeekKpis {
  detected: number;
  approved: number;
  rejected: number;
  investigating: number;
}

/**
 * The cards: alerts detected in the last 7 EAT days, and how many of those are
 * now Approved, Rejected or Investigating. The rest of Detected is still Pending.
 */
export function weekKpis(alerts: OrphanAlert[], now: number): WeekKpis {
  const range = lastDays(now, KPI_DAYS);
  const week = alerts.filter((a) => inDays(a.detectedAt, range) && new Date(a.detectedAt).getTime() <= now);
  const count = (s: OrphanStatus) => week.filter((a) => a.status === s).length;
  return { detected: week.length, approved: count("approved"), rejected: count("rejected"), investigating: count("investigating") };
}

// ── Search ───────────────────────────────────────────────────────────────────

/** Any part of the alert ID, battery serial, IMEI or BS code; case and outer spaces ignored. */
export function matchesSearch(alert: OrphanAlert, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [alert.id, alert.batterySerial, alert.imei, alert.stationCode]
    .some((v) => v.toLowerCase().includes(q));
}
