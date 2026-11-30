/**
 * Vehicle Provisioning's rules, from the Zeno Scanner App SOP (Confluence
 * SW/581238786: bring-up, customer onboarding, return, reassignment,
 * retirement) and the Scanner App v1.6 release (a deactivated phone can't be
 * onboarded again). The scanner app scans; the Portal takes everything typed.
 *
 * Pure functions, like src/lib/battery-provisioning/rules.ts, so the side panel
 * and scripts/check-vehicle-provisioning-rules.ts agree.
 */

import type { AssetVehicle } from "@/store/asset-tracking";

export type Check<T> = { ok: true; value: T } | { ok: false; message: string };
const allow = <T,>(value: T): Check<T> => ({ ok: true, value });
const block = (message: string): Check<never> => ({ ok: false, message });

export type VehicleStatus = AssetVehicle["status"];
export const STATUS_TEXT: Record<VehicleStatus, string> = {
  new: "New", active: "Active (with a customer)", used: "Used (returned, can be resold)", test: "Test", retired: "Retired",
};

export const NOT_FOUND = "Bike not found. Check the VIN — a bike is created at its Bring-Up.";
export const NOTES_MAX = 500;
export const RETIRE_WORD = "RETIRE";
export const RETIRE_TYPES = ["End of Life", "Beyond Repair", "Written Off", "Stolen"] as const;
export type RetireType = (typeof RETIRE_TYPES)[number];

/** "me92 zpsbb1j000760" → "ME92ZPSBB1J000760". */
export const normVin = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
/** "254-716 195164" → "254716195164": phones are compared as digits. */
export const normPhone = (s: string) => s.replace(/\D/g, "");

// ── Which action is allowed when ─────────────────────────────────────────────

export function bringUpCheck(v: AssetVehicle | undefined): Check<true> {
  if (v) return block(`This bike is already brought up. Current status: ${STATUS_TEXT[v.status]}.`);
  return allow(true);
}

function notWithCustomer(v: AssetVehicle | undefined, doing: string): Check<true> {
  if (!v) return block(NOT_FOUND);
  if (v.status === "retired") return block("This bike is retired.");
  if (v.status === "active") return block(`This bike is with a customer. Return it before ${doing}.`);
  return allow(true);
}
export const tenantCheck = (v: AssetVehicle | undefined) => notWithCustomer(v, "changing its tenant");
export const dispatchCheck = (v: AssetVehicle | undefined) => notWithCustomer(v, "moving it to another store");

export interface Customers {
  /** Onboarded phones (digits) → name. */
  known: Map<string, string>;
  /** Phones deactivated in the scanner or customer app (digits). */
  deactivated: Set<string>;
}

/** Onboarded customers: those onboarded here, plus everyone already on a bike. */
export function customersFrom(vehicles: AssetVehicle[], onboarded: { phone: string; name: string }[], deactivated: string[]): Customers {
  const known = new Map<string, string>();
  for (const v of vehicles) if (v.customerPhone) known.set(normPhone(v.customerPhone), v.customerName);
  for (const c of onboarded) known.set(normPhone(c.phone), c.name);
  return { known, deactivated: new Set(deactivated.map(normPhone)) };
}

const REONBOARD_BLOCKED = "This phone number was deactivated. Re-onboarding is blocked. Contact support@zeno.earth.";

export function onboardCheck(phone: string, c: Customers): Check<true> {
  const p = normPhone(phone);
  if (c.deactivated.has(p)) return block(REONBOARD_BLOCKED);
  if (c.known.has(p)) return block("This phone number is already onboarded.");
  return allow(true);
}

/** The bike side of Bike Assignment (reassignment = assigning a Used bike). */
export function assignBikeCheck(v: AssetVehicle | undefined): Check<true> {
  if (!v) return block(NOT_FOUND);
  if (v.status === "retired") return block("This bike is retired.");
  if (v.status === "active") return block("This bike already has a customer.");
  if (!v.tenant) return block("Assign a tenant first.");
  return allow(true);
}

/** The customer side of Bike Assignment. */
export function assignCustomerCheck(phone: string, c: Customers, vehicles: AssetVehicle[]): Check<string> {
  const p = normPhone(phone);
  if (c.deactivated.has(p)) return block(REONBOARD_BLOCKED);
  if (!c.known.has(p)) return block("Onboard this customer first.");
  const holding = vehicles.find((v) => v.status === "active" && normPhone(v.customerPhone) === p);
  if (holding) return block(`This customer already has bike ${holding.vin}.`);
  return allow(c.known.get(p) ?? "");
}

export function rfidCheck(v: AssetVehicle | undefined): Check<true> {
  if (!v) return block(NOT_FOUND);
  if (v.status !== "active") return block("Assign the bike to a customer first.");
  if (v.rfidTag) return block(`This bike already has RFID ${v.rfidTag}. Return or retire it first.`);
  return allow(true);
}

export function returnCheck(v: AssetVehicle | undefined): Check<true> {
  if (!v) return block(NOT_FOUND);
  if (v.status !== "active") return block("This bike has no customer to return.");
  return allow(true);
}

export function retireCheck(v: AssetVehicle | undefined): Check<true> {
  if (!v) return block(NOT_FOUND);
  if (v.status === "retired") return block("This bike is already retired.");
  if (v.status === "active") return block("Return the bike before retiring it.");
  return allow(true);
}

// ── Field rules ──────────────────────────────────────────────────────────────

export function checkVin(raw: string): string | null {
  const v = normVin(raw);
  if (!v) return "Enter the VIN.";
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(v)) return "A VIN is 17 letters and numbers (no I, O or Q).";
  return null;
}

export function checkPhone(raw: string): string | null {
  const p = normPhone(raw);
  if (!p) return "Enter the phone number.";
  if (!/^254\d{9}$/.test(p)) return "Enter the phone as 254 followed by 9 digits.";
  return null;
}

export function checkName(raw: string): string | null {
  const n = raw.trim();
  if (!n) return "Enter the customer's name.";
  if (n.length < 2 || n.length > 60) return "Use 2 to 60 characters.";
  return null;
}

export function checkNotes(raw: string): string | null {
  return raw.trim().length > NOTES_MAX ? `Keep notes to ${NOTES_MAX} characters.` : null;
}

export type ComponentKey = "chassisId" | "imei" | "vcuIccid" | "evccId" | "motorId" | "plate";
export const COMPONENTS: { key: ComponentKey; label: string; hint: string }[] = [
  { key: "chassisId", label: "Chassis", hint: "Printed on the frame" },
  { key: "imei", label: "VCU · IMEI", hint: "15 digits" },
  { key: "vcuIccid", label: "VCU · ICCID", hint: "19 or 20 digits" },
  { key: "evccId", label: "EVCC", hint: "Charger controller ID" },
  { key: "motorId", label: "Motor", hint: "Motor serial" },
  { key: "plate", label: "Registration", hint: "e.g. KMHB704R" },
];

/** One bring-up component: its format, and not already on another bike. */
export function checkComponent(key: ComponentKey, raw: string, vehicles: AssetVehicle[]): string | null {
  const v = raw.trim().toUpperCase().replace(/\s+/g, "");
  const label = COMPONENTS.find((c) => c.key === key)!.label;
  if (!v) return `Enter the ${label}.`;
  if (key === "imei" && !/^\d{15}$/.test(v)) return "The IMEI is 15 digits.";
  if (key === "vcuIccid" && !/^\d{19,20}$/.test(v)) return "The ICCID is 19 or 20 digits.";
  if (key === "plate" && !/^[A-Z0-9]{5,10}$/.test(v)) return "Use 5 to 10 letters and numbers.";
  if (["chassisId", "evccId", "motorId"].includes(key) && !/^[A-Z0-9-]{3,40}$/.test(v)) return "Use letters, numbers and - only, 3 to 40.";
  const owner = vehicles.find((b) => String(b[key] ?? "").toUpperCase() === v);
  if (owner) return `This ${label} is already on ${owner.vin}.`;
  return null;
}

export function checkRfidTag(raw: string, vehicles: AssetVehicle[]): string | null {
  const t = raw.trim().toUpperCase();
  if (!t) return "Enter the RFID tag.";
  if (!/^[A-F0-9]{8,20}$/.test(t)) return "The RFID tag is 8 to 20 hex characters (0–9, A–F).";
  const owner = vehicles.find((v) => (v.rfidTag ?? "").toUpperCase() === t);
  if (owner) return `RFID ${t} is already on ${owner.vin}.`;
  return null;
}

export const otpMatches = (typed: string, code: string) => typed.trim() === code;
export const retireConfirmed = (typed: string) => typed === RETIRE_WORD;

/** A six-digit code (the prototype shows it; the app texts it to the customer). */
export function newOtp(seed: number): string {
  return String(100000 + (Math.abs(Math.imul(seed ^ 0x5bd1e995, 2654435761)) % 900000));
}

// ── The log ──────────────────────────────────────────────────────────────────

export type VehicleEventType = "bring_up" | "tenant" | "dispatch" | "onboard" | "assign" | "rfid" | "return" | "retire";
export interface VehicleEvent {
  at: number;
  who: string;
  type: VehicleEventType;
  text: string;
  from?: VehicleStatus;
  to?: VehicleStatus;
}
export const EVENT_LABELS: Record<VehicleEventType, string> = {
  bring_up: "Bring-Up", tenant: "Tenant", dispatch: "Dispatch", onboard: "Customer", assign: "Assignment", rfid: "RFID", return: "Return", retire: "Retired",
};
