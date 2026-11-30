/**
 * Checks Battery Provisioning against the PRD's tables (Confluence SW/704610305):
 * bring-up step detection, storage, "Which action is allowed when", the status
 * transitions and the field rules.
 * Run: npx tsx scripts/check-battery-provisioning-rules.ts  (exits 1 on any failure)
 */
import type { BatteryStatus } from "../src/lib/mock/battery-provisioning";
import type { BatteryRecord } from "../src/lib/mock/battery-tracking";
import {
  BRINGUP_CHECKLIST, QUARANTINE_CHECKLIST, REPAIR_CHECKLIST, bringUpCheck, checkBatteryCount, checkMaintenance, checkNotes,
  checkReasons, checkReceivedOn, checkSerial, checkShipmentNumber, checklistDone, completeBringUp, completeQuarantine, completeRepair,
  failBringUp, newBattery, quarantine, quarantineCheck, recharge, registerStorage, repairCheck, retestCheck, retire, retireCheck,
  retireConfirmed, sendForRepair, storageCheck, storageDays, wordCount, detect, withChargeDue,
} from "../src/lib/battery-provisioning/rules";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };
const now = Date.parse("2026-11-30T10:00:00Z");
const a = { who: "Tester", now };
const ship = { number: "SHP-T-1", warehouse: "Warehouse 1" as const, batteries: 10 };

const at = (status: BatteryStatus, extra: Partial<BatteryRecord> = {}): BatteryRecord => ({ ...newBattery("TESTSERIAL1", a), status, ...extra });
const repairOpen = { openRepair: { types: ["Inspection" as const], notes: "", at: now, by: "x" }, repairInProgress: true };
const msg = (c: { ok: boolean; message?: string }) => (c.ok ? "" : c.message ?? "");

// ── Screen 2.1: bring-up step detection ──
check("unknown serial → 1/2", bringUpCheck(undefined).ok && (bringUpCheck(undefined) as { value: number }).value === 1);
check("pre-bring-up → 1/2", (bringUpCheck(at("pre_bringup")) as { value?: number }).value === 1);
check("storage → 2/2", (bringUpCheck(at("storage")) as { value?: number }).value === 2);
check("ready_1 blocked + shortcut", msg(bringUpCheck(at("ready_1"))) === "Bring-up 1/2 already complete. Register this battery for storage first." && (bringUpCheck(at("ready_1")) as { shortcut?: string }).shortcut === "storage");
check("ready_2 blocked", msg(bringUpCheck(at("ready_2"))) === "Battery is already ready for deployment.");
check("active blocked", msg(bringUpCheck(at("active"))) === "Battery is active in the network.");
check("quarantine blocked", msg(bringUpCheck(at("quarantine"))) === "Battery is in quarantine. Use Repair & Retest.");
check("retired blocked", msg(bringUpCheck(at("retired"))) === "Battery is retired.");
check("open repair blocks bring-up", msg(bringUpCheck(at("storage", repairOpen))) === "Battery has an open repair. Complete it in Repair & Retest first.");

// ── Checklists ──
check("bring-up checklist has 6 items, no duplicate", BRINGUP_CHECKLIST.length === 6 && new Set(BRINGUP_CHECKLIST).size === 6);
check("repair checklist has 5 items", REPAIR_CHECKLIST.length === 5);
check("quarantine checklist = bring-up checklist", QUARANTINE_CHECKLIST.length === 6);
check("checklist incomplete → not done", !checklistDone(BRINGUP_CHECKLIST, new Set(BRINGUP_CHECKLIST.slice(0, 5))));
check("checklist complete → done", checklistDone(BRINGUP_CHECKLIST, new Set(BRINGUP_CHECKLIST)));

// ── Bring-up transitions ──
const created = newBattery("NEW0001", a);
check("new battery in pre-bring-up with a log entry", created.status === "pre_bringup" && created.events.length === 1);
const b1 = completeBringUp(created, 1, "", a);
check("pass 1/2 → ready_1", b1.status === "ready_1" && !!b1.bringUp1 && b1.events[0].to === "ready_1");
check("fail 1/2 → quarantine, remembers status", (() => { const q = failBringUp(created, 1, "pack would not power on today", a); return q.status === "quarantine" && q.quarantine?.statusBefore === "pre_bringup"; })());

// ── Screen 2.2: storage ──
check("storage first from ready_1", (storageCheck(b1) as { value?: string }).value === "first");
check("storage blocked for active", msg(storageCheck(at("active"))) === "Only batteries that finished Bring-up 1/2 can be registered for storage. Current status: Active.");
check("storage blocked for unknown", !storageCheck(undefined).ok);
const stored = registerStorage(b1, { shipment: ship, warehouse: "Warehouse 1", receivedOn: now - 86_400_000, charged: false }, a);
check("register → storage", stored.status === "storage" && stored.shipment?.number === "SHP-T-1" && stored.storage?.charges === 0);
check("register with charge logs 2 entries", registerStorage(b1, { shipment: ship, warehouse: "Warehouse 1", receivedOn: now, charged: true }, a).events.length === b1.events.length + 2);
check("stored → recharge mode", (storageCheck(stored) as { value?: string }).value === "recharge");
const due = { ...stored, chargeDue: true, storage: { ...stored.storage!, lastChargeAt: now - 40 * 86_400_000 } };
const charged = recharge(due, a);
check("recharge keeps status, clears Charge due, resets clock", charged.status === "storage" && !charged.chargeDue && charged.storage?.lastChargeAt === now && charged.storage.charges === 1);
check("recharge logs the clear when it was due", charged.events[0].text.includes("Charge due cleared"));
check("charge due after 30 days", storageDays({ registeredAt: now - 40 * 86_400_000, lastChargeAt: now - 31 * 86_400_000, charges: 1, daysInStorage: 0, daysSinceCharge: 0 }, now)!.due);
check("not due at 30 days", !storageDays({ registeredAt: now - 40 * 86_400_000, lastChargeAt: now - 30 * 86_400_000, charges: 1, daysInStorage: 0, daysSinceCharge: 0 }, now)!.due);
const b2 = completeBringUp(stored, 2, "", a);
check("pass 2/2 → ready_2, storage days stop", b2.status === "ready_2" && b2.storage?.daysInStorage === null && !!b2.bringUp2);

// ── Which action is allowed when (Screen 4) ──
check("repair: pre-bring-up blocked", msg(repairCheck(at("pre_bringup"))) === "Battery hasn't been brought up yet.");
check("repair: unknown blocked", msg(repairCheck(undefined)) === "Battery hasn't been brought up yet.");
for (const s of ["ready_1", "storage", "ready_2", "active"] as BatteryStatus[]) {
  check(`repair allowed: ${s}`, repairCheck(at(s)).ok);
  check(`repair blocked with open repair: ${s}`, msg(repairCheck(at(s, repairOpen))) === "Battery already has an open repair.");
  check(`quarantine allowed: ${s}`, quarantineCheck(at(s), "X").ok);
  check(`quarantine allowed with open repair: ${s}`, quarantineCheck(at(s, repairOpen), "X").ok);
  check(`retest blocked: ${s}`, msg(retestCheck(at(s))) === "This battery is neither in repair & maintenance nor in quarantine. Repair & Retest is not valid here.");
  check(`retest repair path: ${s}`, (retestCheck(at(s, repairOpen)) as { value?: string }).value === "repair");
  check(`retire blocked: ${s}`, msg(retireCheck(at(s))) === "Only quarantined batteries can be retired. Move it to quarantine first.");
}
check("repair: quarantine blocked", msg(repairCheck(at("quarantine"))) === "Battery is in quarantine.");
check("quarantine: pre-bring-up allowed", quarantineCheck(at("pre_bringup"), "X").ok);
check("quarantine: unknown blocked", !quarantineCheck(undefined, "X").ok);
check("quarantine: double quarantine alert", msg(quarantineCheck(at("quarantine"), "ABC123")) === "Battery ABC123 is already in quarantine.");
check("retest: quarantine path", (retestCheck(at("quarantine")) as { value?: string }).value === "quarantine");
check("retire: quarantine allowed", retireCheck(at("quarantine")).ok);
check("retire: retired blocked", msg(retireCheck(at("retired"))) === "Battery is already retired.");
for (const fn of [repairCheck, retestCheck] as const) check(`retired blocks ${fn.name}`, !fn(at("retired")).ok);
check("retired blocks quarantine", !quarantineCheck(at("retired"), "X").ok);

// ── Repair & quarantine transitions ──
const act = at("active");
const inRepair = sendForRepair(act, ["Inspection"], "", a);
check("send for repair: flag on, status unchanged", inRepair.status === "active" && inRepair.repairInProgress && !!inRepair.openRepair);
const fixed = completeRepair(inRepair, ["Cleaning"], "extra", { performed: "Cleaned", parts: "", notes: "" }, a);
check("repair complete: flag off, status unchanged", fixed.status === "active" && !fixed.repairInProgress && !fixed.openRepair);
const q = quarantine(inRepair, ["Physical Damage"], "", "casing cracked near the connector", a);
check("quarantine closes the open repair and logs both", q.status === "quarantine" && !q.openRepair && !q.repairInProgress && q.events[0].type === "quarantine" && q.events[1].type === "repair");
check("quarantine remembers Active", q.quarantine?.statusBefore === "active");
check("quarantine pass → back to Active", completeQuarantine(q, { performed: "x", parts: "", notes: "" }, a).status === "active");
const qStored = quarantine(stored, ["Capacity Failure"], "", "cells drift under load badly", a);
check("quarantine pass (not deployed before) → ready_2", completeQuarantine(qStored, { performed: "x", parts: "", notes: "" }, a).status === "ready_2");
check("retire → retired", retire(q, "Beyond Repair", "", a).status === "retired");

// ── Deployment (automatic) ──
const r2 = at("ready_2");
const viaBike = detect(r2, { type: "vehicle", vin: "VIN1" }, now);
check("ready_2 in a bike → Active", viaBike.outcome === "activated" && viaBike.record.status === "active" && viaBike.record.firstDeployedAt === now);
check("activation logs the change and the asset", viaBike.record.events[0].to === "active" && viaBike.record.events[0].who === "System" && viaBike.record.asset?.type === "vehicle");
check("ready_2 in a network station → Active", detect(r2, { type: "station", code: "BS0025", slot: 3 }, now).record.status === "active");
check("ready_2 at a bring-up bench → stays ready_2", detect(r2, { type: "station", code: "BU-W1", slot: 1 }, now).record.status === "ready_2");
check("storage battery detected → stays, flagged for review", (() => { const r = detect(at("storage"), { type: "vehicle", vin: "VIN1" }, now); return r.record.status === "storage" && r.outcome === "review" && r.record.events[0].text.includes("check this battery"); })());
check("active battery moved → stays active, logs out + in", (() => { const moved = detect({ ...viaBike.record }, { type: "station", code: "BS0025", slot: 2 }, now + 1000); return moved.record.status === "active" && moved.record.events[0].text.startsWith("Put into") && moved.record.events[1].text.startsWith("Taken out") && moved.record.firstDeployedAt === now; })());
check("quarantined battery detected → stays quarantined", detect(at("quarantine"), { type: "vehicle", vin: "VIN1" }, now).record.status === "quarantine");

// ── Charge due, fixed at 30 days ──
const DAY = 86_400_000;
const storedAt = (lastChargeDaysAgo: number) => ({ ...at("storage"), storage: { registeredAt: now - 90 * DAY, lastChargeAt: now - lastChargeDaysAgo * DAY, charges: 1, daysInStorage: 0, daysSinceCharge: 0 } });
const dueNow = withChargeDue(storedAt(31), now);
check("31 days → Charge due with day counts", dueNow.chargeDue && dueNow.storage?.daysSinceCharge === 31 && dueNow.storage.daysInStorage === 90);
check("Charge due raised once in the log", dueNow.events.filter((e) => e.text.startsWith("Charge due:")).length === 1 && withChargeDue(dueNow, now + DAY).events.filter((e) => e.text.startsWith("Charge due:")).length === 1);
check("30 days → not due", !withChargeDue(storedAt(30), now).chargeDue);
check("recharge clears it", !withChargeDue(recharge(dueNow, a), now).chargeDue);
check("not in storage → untouched", withChargeDue(at("active"), now).chargeDue === false);

// ── Field rules ──
check("serial required", !!checkSerial(" "));
check("serial format", !!checkSerial("ab"));
check("serial ok", !checkSerial("2me9ybsp1c002378"));
check("shipment number required", !!checkShipmentNumber("", []));
check("shipment number unique", checkShipmentNumber("shp-1", [{ id: "a", number: "SHP-1" }]) === "Shipment shp-1 is already registered. Use Update Existing Shipment.");
check("own number allowed on update", !checkShipmentNumber("SHP-1", [{ id: "a", number: "SHP-1" }], "a"));
check("batteries: 0 refused", !!checkBatteryCount("0"));
check("batteries: negative refused", !!checkBatteryCount("-3"));
check("batteries: decimal refused", !!checkBatteryCount("2.5"));
check("batteries: 40 fine", !checkBatteryCount("40"));
check("date received required", !!checkReceivedOn("", now));
check("date received not in future", checkReceivedOn("2026-12-25", now) === "Date received can't be in the future.");
check("date received today fine", !checkReceivedOn("2026-11-30", now));
check("maintenance: at least one", !!checkMaintenance([], ""));
check("maintenance: Other needs notes", !!checkMaintenance(["Other"], ""));
check("maintenance: Other with notes fine", !checkMaintenance(["Other"], "seal"));
check("reasons: at least one", !!checkReasons([], ""));
check("reasons: Other needs text", !!checkReasons(["Other"], " "));
check("notes: 4 words refused", !!checkNotes("one two three four", { required: true, minWords: 5 }));
check("notes: 5 words fine", !checkNotes("one two three four five", { required: true, minWords: 5 }));
check("notes: over 500 refused", !!checkNotes("x".repeat(501), { required: false }));
check("word count ignores extra spaces", wordCount("  a   b c ") === 3);
check("RETIRE exact", retireConfirmed("RETIRE") && !retireConfirmed("retire") && !retireConfirmed("RETIRE "));

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("✓ all battery provisioning rules pass");
