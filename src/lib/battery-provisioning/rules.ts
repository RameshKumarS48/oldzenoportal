/**
 * Battery Provisioning's rules and actions, from the PRD "Battery Inventory
 * Tracking App for Kenya Operations" (Confluence SW/704610305). The ops app
 * scans a battery's QR; the Portal has no camera, so every "Battery QR" is the
 * serial number typed in. Everything else follows the PRD: which action is
 * allowed for which battery, the exact blocked messages, the checklists and
 * the status each action leads to.
 *
 * Pure functions only, so the screens and scripts/check-battery-provisioning-rules.ts
 * agree. An action returns the battery's new record (with its log entry on top)
 * and never edits the one it was given.
 */

import {
  CHARGE_DUE_DAYS, STATUS_LABELS, returnsTo,
  type BatteryEvent, type MaintenanceType, type Provisioning,
  type QuarantineReason, type RetiredType, type Warehouse,
} from "@/lib/mock/battery-provisioning";
import type { BatteryRecord } from "@/lib/mock/battery-tracking";

export const DAY_MS = 86_400_000;
export const NOTES_MAX = 500;
export const NOT_FOUND = "Battery not found. Check the serial number — a battery is created at its first Bring-up 1/2.";

export type Check<T> = { ok: true; value: T } | { ok: false; message: string; shortcut?: "storage" | "retest" };
const allow = <T,>(value: T): Check<T> => ({ ok: true, value });
const block = (message: string, shortcut?: "storage" | "retest"): Check<never> => ({ ok: false, message, shortcut });

/** "2me9ybsp1c002378 " → "2ME9YBSP1C002378": serials are matched without case or spaces. */
export const normSerial = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");

export function checkSerial(raw: string): string | null {
  const s = normSerial(raw);
  if (!s) return "Enter the battery serial number.";
  if (!/^[A-Z0-9-]{6,30}$/.test(s)) return "Use letters, numbers and - only, 6 to 30 characters.";
  return null;
}

// ── Which action is allowed when ─────────────────────────────────────────────

/** Screen 2.1: the bring-up step is decided by the battery's record. */
export function bringUpCheck(b: Provisioning | undefined): Check<1 | 2> {
  if (!b) return allow(1); // a serial the system has never seen: created on Complete / Quarantine
  if (b.openRepair) return block("Battery has an open repair. Complete it in Repair & Retest first.", "retest");
  switch (b.status) {
    case "pre_bringup": return allow(1);
    case "storage": return allow(2);
    case "ready_1": return block("Bring-up 1/2 already complete. Register this battery for storage first.", "storage");
    case "ready_2": return block("Battery is already ready for deployment.");
    case "active": return block("Battery is active in the network.");
    case "quarantine": return block("Battery is in quarantine. Use Repair & Retest.", "retest");
    case "retired": return block("Battery is retired.");
  }
}

/** Screen 2.2: first registration from Deployment-ready 1/2, a recharge while in storage. */
export function storageCheck(b: Provisioning | undefined): Check<"first" | "recharge"> {
  if (!b) return block(NOT_FOUND);
  if (b.status === "ready_1") return allow("first");
  if (b.status === "storage") return allow("recharge");
  return block(`Only batteries that finished Bring-up 1/2 can be registered for storage. Current status: ${STATUS_LABELS[b.status]}.`);
}

/** Screen 4.1. */
export function repairCheck(b: Provisioning | undefined): Check<true> {
  if (!b || b.status === "pre_bringup") return block("Battery hasn't been brought up yet.");
  if (b.status === "quarantine") return block("Battery is in quarantine.");
  if (b.status === "retired") return block("Battery is retired.");
  if (b.openRepair) return block("Battery already has an open repair.", "retest");
  return allow(true);
}

/** Screen 4.2. */
export function quarantineCheck(b: Provisioning | undefined, serial: string): Check<true> {
  if (!b) return block(NOT_FOUND);
  if (b.status === "quarantine") return block(`Battery ${serial} is already in quarantine.`);
  if (b.status === "retired") return block("Battery is retired.");
  return allow(true);
}

/** Screen 4.3: Path A for an open repair, Path B for quarantine. */
export function retestCheck(b: Provisioning | undefined): Check<"repair" | "quarantine"> {
  if (!b) return block(NOT_FOUND);
  if (b.status === "retired") return block("Battery is retired.");
  if (b.status === "quarantine") return allow("quarantine");
  if (b.openRepair) return allow("repair");
  return block("This battery is neither in repair & maintenance nor in quarantine. Repair & Retest is not valid here.");
}

/** Screen 4.4. */
export function retireCheck(b: Provisioning | undefined): Check<true> {
  if (!b) return block(NOT_FOUND);
  if (b.status === "retired") return block("Battery is already retired.");
  if (b.status !== "quarantine") return block("Only quarantined batteries can be retired. Move it to quarantine first.");
  return allow(true);
}

// ── Field rules ──────────────────────────────────────────────────────────────

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function checkNotes(notes: string, { required, minWords }: { required: boolean; minWords?: number }): string | null {
  const n = notes.trim();
  if (n.length > NOTES_MAX) return `Keep notes to ${NOTES_MAX} characters.`;
  if (!n) return required ? "Add notes." : null;
  if (minWords && wordCount(n) < minWords) return `Notes need at least ${minWords} words.`;
  return null;
}

export interface ShipmentLike { id: string; number: string }

export function checkShipmentNumber(raw: string, shipments: ShipmentLike[], selfId?: string): string | null {
  const n = raw.trim();
  if (!n) return "Enter the shipment number.";
  if (n.length > 40) return "Keep it to 40 characters.";
  const taken = shipments.find((s) => s.id !== selfId && s.number.trim().toLowerCase() === n.toLowerCase());
  if (taken) return `Shipment ${n} is already registered. Use Update Existing Shipment.`;
  return null;
}

export function checkBatteryCount(raw: string): string | null {
  const t = raw.trim();
  if (!t) return "Enter the number of batteries.";
  if (!/^\d+$/.test(t) || Number(t) <= 0) return "Enter a whole number greater than 0.";
  if (Number(t) > 10_000) return "That's more than one shipment can hold. Check the number.";
  return null;
}

export function checkWarehouse(w: string): string | null {
  return w ? null : "Choose the warehouse.";
}

/** Date Received (yyyy-mm-dd): required on first registration, never in the future. */
export function checkReceivedOn(iso: string, now: number): string | null {
  if (!iso) return "Choose the date received.";
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t)) return "Choose the date received.";
  if (t > now) return "Date received can't be in the future.";
  return null;
}

export function checkMaintenance(types: MaintenanceType[], notes: string): string | null {
  if (!types.length) return "Choose at least one maintenance type.";
  if (types.includes("Other") && !notes.trim()) return "Add notes for Other.";
  return null;
}

export function checkReasons(reasons: QuarantineReason[], other: string): string | null {
  if (!reasons.length) return "Choose at least one reason.";
  if (reasons.includes("Other") && !other.trim()) return "Describe the other reason.";
  if (other.trim().length > 200) return "Keep the other reason to 200 characters.";
  return null;
}

export const RETIRE_WORD = "RETIRE";
export const retireConfirmed = (typed: string) => typed === RETIRE_WORD;

// ── The checklists (same items as the PRD, fixed order) ──────────────────────

export const BRINGUP_CHECKLIST = [
  "Battery Powered On", "SCUD Connected", "Firmware Verified",
  "Firmware Updated (if required)", "Cycler Test Passed", "Visual Inspection Passed",
] as const;
export const REPAIR_CHECKLIST = [
  "Battery Powered On", "Firmware Verified", "Firmware Updated (if required)",
  "Cycler Test Passed", "Visual Inspection Passed",
] as const;
export const QUARANTINE_CHECKLIST = BRINGUP_CHECKLIST;

export const checklistDone = (items: readonly string[], ticked: Set<string>) => items.every((i) => ticked.has(i));

// ── Actions ──────────────────────────────────────────────────────────────────

export interface Actor { who: string; now: number }

function log(b: Provisioning & { location?: string }, e: Omit<BatteryEvent, "at" | "who" | "location">, a: Actor): BatteryEvent {
  return { ...e, at: a.now, who: a.who, location: b.location ?? "" };
}
const withEvents = <T extends Provisioning>(b: T, ...events: BatteryEvent[]): T => ({ ...b, events: [...events.reverse(), ...b.events] });
/** Leaving storage stops its day counts (they're shown only while stored). */
const leaveStorage = (s: Provisioning["storage"]) => (s ? { ...s, daysInStorage: null, daysSinceCharge: null } : s);

/** A serial seen for the first time: its record, in Pre-bring-up, with the log entry that created it. */
export function newBattery(serial: string, a: Actor): BatteryRecord {
  const base: BatteryRecord = {
    serialNo: serial, imei: "", lastSeen: "", location: "", region: null, soc: null, asset: null,
    status: "pre_bringup", repairInProgress: false, chargeDue: false, shipment: null, bringUp1: null, bringUp2: null,
    storage: null, firstDeployedAt: null, openRepair: null, quarantine: null, retired: null, events: [],
  };
  return withEvents(base, log(base, { type: "bringup_1", to: "pre_bringup", text: "Battery created at its first Bring-up 1/2 scan." }, a));
}

const CHECKS_TEXT = "Powered on, SCUD connected, firmware verified, cycler and visual checks passed.";

export function completeBringUp<T extends Provisioning>(b: T, step: 1 | 2, notes: string, a: Actor): T {
  const stamp = { at: a.now, by: a.who };
  const extra = notes.trim() ? ` Notes: ${notes.trim()}` : "";
  if (step === 1) {
    return withEvents({ ...b, status: "ready_1", bringUp1: stamp },
      log(b, { type: "bringup_1", from: b.status, to: "ready_1", text: `Completed Bring-up 1/2. ${CHECKS_TEXT}${extra}` }, a));
  }
  return withEvents({ ...b, status: "ready_2", bringUp2: stamp, chargeDue: false, storage: leaveStorage(b.storage) },
    log(b, { type: "bringup_2", from: b.status, to: "ready_2", text: `Completed Bring-up 2/2. Battery ready for deployment.${extra}` }, a));
}

/** Failed bring-up: straight to Quarantine, with the notes as the reason. */
export function failBringUp<T extends Provisioning>(b: T, step: 1 | 2, notes: string, a: Actor): T {
  const statusBefore = b.status;
  return withEvents(
    { ...b, status: "quarantine", chargeDue: false, storage: leaveStorage(b.storage), quarantine: { reasons: [], notes: notes.trim(), at: a.now, by: a.who, statusBefore } },
    log(b, { type: "quarantine", from: statusBefore, to: "quarantine", text: `Moved this to quarantine from Bring-up ${step}/2. Notes: ${notes.trim()}` }, a),
  );
}

export interface StorageInput { shipment: { number: string; warehouse: Warehouse; batteries: number }; warehouse: Warehouse; receivedOn: number; charged: boolean }

export function registerStorage<T extends Provisioning>(b: T, input: StorageInput, a: Actor): T {
  const fmt = new Date(input.receivedOn).toISOString().slice(0, 10);
  const reg = log(b, {
    type: "storage", from: "ready_1", to: "storage",
    text: `Registered this for storage · ${input.shipment.number} · ${input.warehouse} · received ${fmt}`,
  }, a);
  const next: T = {
    ...b,
    status: "storage",
    chargeDue: false,
    shipment: { number: input.shipment.number, warehouse: input.warehouse, batteries: input.shipment.batteries, receivedOn: input.receivedOn },
    storage: { registeredAt: a.now, lastChargeAt: input.charged ? a.now : null, charges: input.charged ? 1 : 0, daysInStorage: 0, daysSinceCharge: 0 },
  };
  return input.charged
    ? withEvents(next, reg, log(b, { type: "storage", text: "Logged a storage charge. Charged to 100%." }, a))
    : withEvents(next, reg);
}

/** A rescan with "Charging for Storage" ticked: logs the charge, resets the clock, clears Charge due. No status change. */
export function recharge<T extends Provisioning>(b: T, a: Actor): T {
  const s = b.storage ?? { registeredAt: a.now, lastChargeAt: null, charges: 0, daysInStorage: 0, daysSinceCharge: 0 };
  const events = [log(b, { type: "storage", text: "Logged a storage charge. Charged to 100%." }, a)];
  if (b.chargeDue) events.push(log(b, { type: "storage", text: "Charge due cleared by the storage charge." }, a));
  return withEvents({ ...b, chargeDue: false, storage: { ...s, lastChargeAt: a.now, charges: s.charges + 1, daysSinceCharge: 0 } }, ...events);
}

export function sendForRepair<T extends Provisioning>(b: T, types: MaintenanceType[], notes: string, a: Actor): T {
  const extra = notes.trim() ? ` Notes: ${notes.trim()}` : "";
  return withEvents({ ...b, repairInProgress: true, openRepair: { types, notes: notes.trim(), at: a.now, by: a.who } },
    log(b, { type: "repair", text: `Sent this for repair · ${types.join(", ")}.${extra}` }, a));
}

export function quarantine<T extends Provisioning>(b: T, reasons: QuarantineReason[], other: string, notes: string, a: Actor): T {
  const statusBefore = b.status;
  const named = reasons.map((r) => (r === "Other" && other.trim() ? `Other: ${other.trim()}` : r));
  const events: BatteryEvent[] = [];
  if (b.openRepair) events.push(log(b, { type: "repair", text: "Open repair closed automatically: the battery was moved to quarantine." }, a));
  events.push(log(b, { type: "quarantine", from: statusBefore, to: "quarantine", text: `Quarantined this. Issue was ${named.join(", ")}. Notes: ${notes.trim()}` }, a));
  return withEvents({
    ...b, status: "quarantine", repairInProgress: false, openRepair: null, chargeDue: false, storage: leaveStorage(b.storage),
    quarantine: { reasons, notes: notes.trim(), at: a.now, by: a.who, statusBefore },
  }, ...events);
}

export interface RepairDone { performed: string; parts: string; notes: string }
const doneText = (d: RepairDone) => [d.performed.trim() && `Repair performed: ${d.performed.trim()}`, d.parts.trim() && `Parts replaced: ${d.parts.trim()}`, d.notes.trim() && `Notes: ${d.notes.trim()}`].filter(Boolean).join(" · ");

/** Path A: closes the open repair, clears the flag, keeps the status. Extra types/notes added on the first screen are kept. */
export function completeRepair<T extends Provisioning>(b: T, addTypes: MaintenanceType[], addNotes: string, done: RepairDone, a: Actor): T {
  const types = [...new Set([...(b.openRepair?.types ?? []), ...addTypes])];
  const text = `Completed the repair (${types.join(", ")}). ${doneText(done)}`.trim();
  const added = addNotes.trim() ? [log(b, { type: "repair", text: `Added to the repair: ${addNotes.trim()}` }, a)] : [];
  return withEvents({ ...b, repairInProgress: false, openRepair: null }, ...added, log(b, { type: "retest", text }, a));
}

/** Path B pass: back to Active if it was Active before quarantine, otherwise Deployment-ready 2/2. */
export function completeQuarantine<T extends Provisioning>(b: T, done: RepairDone, a: Actor): T {
  const to = returnsTo(b.quarantine?.statusBefore ?? "ready_2");
  return withEvents({ ...b, status: to, quarantine: null },
    log(b, { type: "retest", from: "quarantine", to, text: `Quarantine repair completed. ${doneText(done)}`.trim() }, a));
}

export function retire<T extends Provisioning>(b: T, type: RetiredType, notes: string, a: Actor): T {
  const extra = notes.trim() ? ` Notes: ${notes.trim()}` : "";
  return withEvents({ ...b, status: "retired", retired: { type, notes: notes.trim(), at: a.now, by: a.who } },
    log(b, { type: "retired", from: b.status, to: "retired", text: `Retired this · ${type}.${extra}` }, a));
}

/** Days in storage / since the last charge, as of `now`, and whether Charge due applies (Screen 2.3: more than CHARGE_DUE_DAYS, fixed at 30). */
export function storageDays(s: Provisioning["storage"], now: number) {
  if (!s) return null;
  const inStorage = Math.floor((now - s.registeredAt) / DAY_MS);
  const sinceCharge = Math.floor((now - (s.lastChargeAt ?? s.registeredAt)) / DAY_MS);
  return { inStorage, sinceCharge, due: sinceCharge > CHARGE_DUE_DAYS };
}

// ── Deployment (automatic) ───────────────────────────────────────────────────

/**
 * Swap stations used only for bring-up. A battery reported in one of these is
 * logged but never made Active (PRD: "Swap stations used only for bring-up are
 * excluded from auto-Active detection"). The real list is still an open
 * question in the PRD; these two stand in for it.
 */
export const BRINGUP_ONLY_STATIONS = [
  { code: "BU-W1", name: "Bring-up bench · Warehouse 1" },
  { code: "BU-W2", name: "Bring-up bench · Warehouse 2" },
] as const;
export const isBringUpOnly = (code: string) => BRINGUP_ONLY_STATIONS.some((s) => s.code === code);

export type Detection = { type: "vehicle"; vin: string } | { type: "station"; code: string; slot: number };
const assetText = (d: Detection) => (d.type === "vehicle" ? `vehicle ${d.vin}` : `battery station ${d.code} · slot ${d.slot}`);

export type DetectResult = { record: BatteryRecord; outcome: "activated" | "logged" | "review" };

/**
 * What the system does when the Zeno backend reports a battery inside a bike or
 * a swap station. Deployment-ready 2/2 + a bike or a network station = Active,
 * with the first deployment date. Anything else is logged and keeps its state;
 * a battery that hasn't finished Bring-up 2/2 is flagged in its log for review
 * (an open question in the PRD).
 */
export function detect(b: BatteryRecord, d: Detection, now: number): DetectResult {
  const sys: Actor = { who: "System", now };
  const type = d.type === "vehicle" ? "vehicle" : "station";
  const events: BatteryEvent[] = [];
  if (b.asset) {
    const prev: Detection = b.asset.type === "vehicle" ? { type: "vehicle", vin: b.asset.vin } : { type: "station", code: b.asset.code, slot: b.asset.slot };
    events.push(log(b, { type: prev.type === "vehicle" ? "vehicle" : "station", text: `Taken out of ${assetText(prev)}.` }, sys));
  }
  const asset = d.type === "vehicle" ? { type: "vehicle" as const, vin: d.vin } : { type: "station" as const, code: d.code, slot: d.slot };
  const counts = b.status === "ready_2" && !(d.type === "station" && isBringUpOnly(d.code));

  if (counts) {
    events.push(log(b, { type, from: "ready_2", to: "active", text: `Put into ${assetText(d)}. First deployment: the battery is now Active.` }, sys));
    return { record: withEvents({ ...b, asset, status: "active", firstDeployedAt: b.firstDeployedAt ?? now, lastSeen: fmtSeen(now) }, ...events), outcome: "activated" };
  }
  const early = ["pre_bringup", "ready_1", "storage"].includes(b.status) && !(d.type === "station" && isBringUpOnly(d.code));
  const note = d.type === "station" && isBringUpOnly(d.code)
    ? " Bring-up station: doesn't count as deployment."
    : early ? ` Detected before Bring-up 2/2 (status ${STATUS_LABELS[b.status]}): check this battery.`
    : b.status === "quarantine" || b.status === "retired" ? ` Detected while ${STATUS_LABELS[b.status]}: check this battery.` : "";
  events.push(log(b, { type, text: `Put into ${assetText(d)}.${note}` }, sys));
  return { record: withEvents({ ...b, asset, lastSeen: fmtSeen(now) }, ...events), outcome: early || b.status === "quarantine" || b.status === "retired" ? "review" : "logged" };
}

/** Last Seen in Battery Tracking's format: "30 Nov 2026 10:05", UTC. */
function fmtSeen(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  const m = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${p(d.getUTCDate())} ${m} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

// ── Charge due (Screen 2.3), fixed at CHARGE_DUE_DAYS for now ─────────────────

/**
 * A stored battery as of `now`: its day counts, the Charge due flag, and the
 * System log entry that raised it (added once per gap, dated the day the limit
 * was passed). A battery that isn't in storage is returned as it is.
 */
export function withChargeDue<T extends Provisioning>(b: T, now: number): T {
  if (b.status !== "storage" || !b.storage) return b;
  const d = storageDays(b.storage, now)!;
  const next: T = { ...b, chargeDue: d.due, storage: { ...b.storage, daysInStorage: d.inStorage, daysSinceCharge: d.sinceCharge } };
  if (!d.due) return next;
  const since = b.storage.lastChargeAt ?? b.storage.registeredAt;
  const raisedAt = since + (CHARGE_DUE_DAYS + 1) * DAY_MS;
  const already = b.events.some((e) => e.who === "System" && e.text.startsWith("Charge due:") && e.at >= since);
  if (already) return next;
  const raised: BatteryEvent = { at: raisedAt, type: "storage", who: "System", location: "", text: `Charge due: more than ${CHARGE_DUE_DAYS} days since the last storage charge.` };
  return { ...next, events: [...b.events, raised].sort((x, y) => y.at - x.at) };
}
