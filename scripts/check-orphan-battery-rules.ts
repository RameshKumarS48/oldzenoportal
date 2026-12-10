/**
 * Checks Orphan Battery: who can act, which action is allowed in which status,
 * the note rules, the record of who did what, the last-7-days cards, search,
 * access, and the sample data.
 * Run: npx tsx scripts/check-orphan-battery-rules.ts  (exits 1 on any failure)
 */
import {
  act, allowedActions, checkNote, eatDay, inDays, lastAction, lastDays, matchesSearch, MSG, NOTE_MAX, weekKpis,
  type Actor,
} from "../src/lib/orphan-batteries/rules";
import type { OrphanAction, OrphanAlert, OrphanStatus } from "../src/lib/orphan-batteries/types";
import { orphanAlertsAt, ORPHAN_SEED_COUNT } from "../src/lib/mock/orphan-batteries";
import { batteriesAt, STATIONS } from "../src/lib/mock/battery-tracking";
import { SEED_USERS } from "../src/lib/mock/users";
import chargingSeed from "../src/lib/mock/charging-seed.json";
import { effectivePermissions, moduleForPath, PARTNER_FEATURES } from "../src/lib/access-model";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };
const msg = (c: { ok: boolean; message?: string }) => (c.ok ? "" : c.message ?? "");

// 13:00 EAT on 1 Dec 2026.
const now = Date.parse("2026-12-01T10:00:00Z");
const DAY = 86_400_000;
const amina: Actor = { email: "amina@zeno.earth", name: "Amina", canWrite: true, now };
const brian: Actor = { email: "brian@zeno.earth", name: "Brian", canWrite: true, now: now + 60_000 };

const alertAt = (status: OrphanStatus, detectedAt = now - 3_600_000): OrphanAlert => ({
  id: "OB-000001", batterySerial: "2ME9YBSP1C002378", imei: "864312084644982",
  stationCode: "BS0025",
  detectedAt: new Date(detectedAt).toISOString(), status,
  history: [{ at: new Date(detectedAt).toISOString(), kind: "detected", byEmail: "", byName: "" }],
});
const done = (c: ReturnType<typeof act>): OrphanAlert => {
  if (!c.ok) throw new Error(`expected ok, got: ${c.message}`);
  return c.value;
};

// ── Which action is allowed when ──
const same = (a: OrphanAction[], b: OrphanAction[]) => a.join() === b.join();
check("pending: approve, reject, investigate", same(allowedActions("pending", true), ["approve", "reject", "investigate"]));
check("investigating: approve, reject, add note", same(allowedActions("investigating", true), ["approve", "reject", "note"]));
check("approved: reopen only", same(allowedActions("approved", true), ["reopen"]));
check("rejected: reopen only", same(allowedActions("rejected", true), ["reopen"]));
for (const s of ["pending", "investigating", "approved", "rejected"] as const) {
  check(`viewer sees no actions (${s})`, allowedActions(s, false).length === 0);
}

// Every action against every status: allowed exactly where the table above says.
const ALL: OrphanAction[] = ["approve", "reject", "investigate", "note", "reopen"];
for (const s of ["pending", "investigating", "approved", "rejected"] as const) {
  for (const a of ALL) {
    const r = act(alertAt(s), a, "a note", amina);
    const expected = allowedActions(s, true).includes(a);
    check(`${a} on ${s} ${expected ? "allowed" : "refused"}`, r.ok === expected && (expected || msg(r) === MSG.notAllowed));
  }
}

// ── Status moves ──
check("approve → approved", done(act(alertAt("pending"), "approve", "", amina)).status === "approved");
check("reject → rejected", done(act(alertAt("pending"), "reject", "false positive", amina)).status === "rejected");
check("investigate → investigating", done(act(alertAt("pending"), "investigate", "looking", amina)).status === "investigating");
check("investigating → approved", done(act(alertAt("investigating"), "approve", "", amina)).status === "approved");
check("investigating → rejected", done(act(alertAt("investigating"), "reject", "no", amina)).status === "rejected");
check("add note keeps investigating", done(act(alertAt("investigating"), "note", "more", amina)).status === "investigating");
check("reopen approved → pending", done(act(alertAt("approved"), "reopen", "wrong call", amina)).status === "pending");
check("reopen rejected → pending", done(act(alertAt("rejected"), "reopen", "wrong call", amina)).status === "pending");
check("no direct approved → rejected", msg(act(alertAt("approved"), "reject", "x", amina)) === MSG.notAllowed);
check("no direct rejected → approved", msg(act(alertAt("rejected"), "approve", "", amina)) === MSG.notAllowed);

// ── Notes ──
check("approve without a note", checkNote("", "approve").ok);
check("approve with a note", done(act(alertAt("pending"), "approve", "  seen on site  ", amina)).history[1].note === "seen on site");
check("approve without a note saves no note", !("note" in done(act(alertAt("pending"), "approve", "   ", amina)).history[1]));
for (const a of ["reject", "investigate", "note", "reopen"] as const) {
  check(`${a} needs a note`, msg(checkNote("", a)) === MSG.noteRequired);
  check(`${a}: spaces only is empty`, msg(checkNote("   \n ", a)) === MSG.noteRequired);
}
check("reject refused without a note", msg(act(alertAt("pending"), "reject", " ", amina)) === MSG.noteRequired);
check("500 characters allowed", checkNote("x".repeat(NOTE_MAX), "reject").ok);
check("501 characters blocked", msg(checkNote("x".repeat(NOTE_MAX + 1), "reject")) === MSG.noteTooLong);
check("501 characters blocked on approve too", msg(checkNote("x".repeat(NOTE_MAX + 1), "approve")) === MSG.noteTooLong);
check("outer spaces don't count towards the limit", checkNote(`  ${"x".repeat(NOTE_MAX)}  `, "reject").ok);

// ── Who and when ──
const approved = done(act(alertAt("pending"), "approve", "confirmed", amina));
const ev = approved.history[1];
check("records email", ev.byEmail === "amina@zeno.earth");
check("records name", ev.byName === "Amina");
check("records time", ev.at === new Date(now).toISOString());
check("records what", ev.kind === "approved");
check("history starts with detected", approved.history[0].kind === "detected" && approved.history.length === 2);

const original = alertAt("pending");
const frozen = JSON.stringify(original);
act(original, "approve", "x", amina);
check("input never changed", JSON.stringify(original) === frozen);

// Approved by one person, reopened and rejected by another: all three entries stay.
const reopened = done(act(approved, "reopen", "station says otherwise", brian));
const rejected = done(act(reopened, "reject", "false positive after all", brian));
check("history survives reopen", rejected.history.map((h) => h.kind).join() === "detected,approved,reopened,rejected");
check("each person under their own email", rejected.history[1].byEmail === "amina@zeno.earth" && rejected.history[3].byEmail === "brian@zeno.earth");
check("earlier note kept", rejected.history[1].note === "confirmed");
check("last action = latest", lastAction(rejected)?.kind === "rejected" && lastAction(rejected)?.byEmail === "brian@zeno.earth");
check("no last action while untouched", lastAction(alertAt("pending")) === null);

const investigating = done(act(alertAt("pending"), "investigate", "first", amina));
const twoNotes = done(act(investigating, "note", "second", brian));
check("notes pile up while investigating", twoNotes.history.length === 3 && twoNotes.history[2].kind === "note" && twoNotes.history[2].note === "second");
check("investigation can end in approval", done(act(twoNotes, "approve", "", amina)).status === "approved");

// ── Refusals ──
check("viewer refused", msg(act(alertAt("pending"), "approve", "", { ...amina, canWrite: false })) === MSG.viewOnly);
check("no signed-in user refused", msg(act(alertAt("pending"), "approve", "", { ...amina, email: "" })) === MSG.noUser);
check("blank email refused", msg(act(alertAt("pending"), "approve", "", { ...amina, email: "  " })) === MSG.noUser);
check("stale status refused", msg(act(alertAt("approved"), "approve", "", amina, "pending")) === MSG.stale);
check("stale refused even when the action would be allowed", msg(act(alertAt("investigating"), "approve", "", amina, "pending")) === MSG.stale);

// ── Days and the last-7-days cards ──
check("EAT day rolls at 21:00 UTC", eatDay(Date.parse("2026-12-01T20:59:59Z")) === "2026-12-01" && eatDay(Date.parse("2026-12-01T21:00:00Z")) === "2026-12-02");
const week = lastDays(now, 7);
check("7 days = today and the six before", week.from === "2026-11-25" && week.to === "2026-12-01");
check("first minute of the window is in", inDays("2026-11-24T21:00:00Z", week));
check("last minute before the window is out", !inDays("2026-11-24T20:59:59Z", week));

const mk = (id: string, status: OrphanStatus, daysAgo: number): OrphanAlert => ({ ...alertAt(status, now - daysAgo * DAY), id });
const sample = [
  mk("a", "pending", 0.1), mk("b", "approved", 1), mk("c", "approved", 2), mk("d", "rejected", 3),
  mk("e", "investigating", 6), mk("f", "approved", 8), mk("g", "rejected", 20),
];
const k = weekKpis(sample, now);
check("detected counts the window only", k.detected === 5);
check("approved in window", k.approved === 2);
check("rejected in window", k.rejected === 1);
check("investigating in window", k.investigating === 1);
check("the rest of detected is pending", k.detected - k.approved - k.rejected - k.investigating === 1);
check("no alerts → zeros", JSON.stringify(weekKpis([], now)) === JSON.stringify({ detected: 0, approved: 0, rejected: 0, investigating: 0 }));
// An old alert approved today doesn't join the week; reopening one in the week lowers Approved at once.
const oldApprovedToday = done(act(mk("h", "pending", 8), "approve", "", amina));
check("detected 8 days ago, approved today: not counted", weekKpis([oldApprovedToday], now).approved === 0);
const afterReopen = sample.map((a) => (a.id === "b" ? done(act(a, "reopen", "again", amina)) : a));
check("reopen lowers approved", weekKpis(afterReopen, now).approved === 1 && weekKpis(afterReopen, now).detected === 5);

// ── Search ──
const s = alertAt("pending");
check("empty search matches", matchesSearch(s, "") && matchesSearch(s, "   "));
check("alert ID, any case", matchesSearch(s, "ob-000001"));
check("part of serial", matchesSearch(s, "ybsp1c"));
check("part of IMEI", matchesSearch(s, "2084644"));
check("BS code", matchesSearch(s, "bs0025"));
check("station name is not searched", !matchesSearch(s, "kasarani"));
check("outer spaces ignored", matchesSearch(s, "  BS0025  "));
check("no match", !matchesSearch(s, "BS9999"));

// ── Access ──
check("the page has its own permission", moduleForPath("/orphan-batteries") === "orphan_battery");
check("partners can't be given it", !PARTNER_FEATURES.some((p) => p.startsWith("orphan_battery")));
const perms = (role: string) => effectivePermissions(SEED_USERS.find((u) => u.role === role && !u.permissions));
check("super admin can act", perms("zeno_super_admin").includes("orphan_battery_rw"));
check("internal user reads only by default", perms("zeno_admin").includes("orphan_battery_ro") && !perms("zeno_admin").includes("orphan_battery_rw"));
check("internal viewer doesn't see the page by default", !perms("zeno_support").some((p) => p.startsWith("orphan_battery")));
for (const role of ["partner_super_admin", "partner_user"]) {
  check(`${role} has no access`, !perms(role).some((p) => p.startsWith("orphan_battery")));
}

// ── Sample data ──
const seed = orphanAlertsAt(now);
const serials = new Map(batteriesAt(now).map((b) => [b.serialNo, b.imei]));
const stations = new Set(STATIONS.map((st) => st.code));
const chargingStations = (chargingSeed as { assetType: string; assetId: string; archivedAt: string | null }[])
  .filter((a) => a.assetType === "Swap Station" && !a.archivedAt).map((a) => a.assetId);
const internal = new Set(SEED_USERS.filter((u) => u.role === "zeno_super_admin" || u.role === "zeno_admin").map((u) => u.email));
check("60 alerts", seed.length === ORPHAN_SEED_COUNT && seed.length === 60);
check("unique IDs", new Set(seed.map((a) => a.id)).size === seed.length);
check("ID format", seed.every((a) => /^OB-\d{6}$/.test(a.id)));
check("newest first", seed.every((a, i) => i === 0 || seed[i - 1].detectedAt > a.detectedAt));
check("newest has the highest ID", seed[0].id === "OB-000060");
check("every serial is in Battery Tracking, with its IMEI", seed.every((a) => serials.get(a.batterySerial) === a.imei));
check("15-digit IMEI", seed.every((a) => /^\d{15}$/.test(a.imei)));
check("every station exists", seed.every((a) => stations.has(a.stationCode)));
check("every station has exactly one Zeno Charging Network entry", seed.every((a) => chargingStations.filter((c) => c === a.stationCode).length === 1));
check("BS code format", seed.every((a) => /^BS\d{4}$/.test(a.stationCode)));
check("nothing detected in the future", seed.every((a) => Date.parse(a.detectedAt) < now));
check("history starts with detected at the detection time", seed.every((a) => a.history[0].kind === "detected" && a.history[0].at === a.detectedAt));
check("pending = untouched", seed.every((a) => (a.status === "pending") === (a.history.length === 1)));
check("reviewed alerts name an internal reviewer", seed.every((a) => a.history.slice(1).every((h) => internal.has(h.byEmail) && h.byName !== "")));
check("reviews fall between detection and now", seed.every((a) => a.history.slice(1).every((h) => h.at > a.detectedAt && Date.parse(h.at) <= now)));
check("last history entry matches status", seed.every((a) => a.status === "pending" || a.history[a.history.length - 1].kind === a.status));
check("rejected and investigating always carry a note", seed.every((a) => !["rejected", "investigating"].includes(a.status) || !!a.history[1].note));
check("all four statuses present", (["pending", "approved", "rejected", "investigating"] as const).every((st) => seed.some((a) => a.status === st)));
check("a battery can have more than one alert", new Set(seed.map((a) => a.batterySerial)).size <= seed.length);
const sk = weekKpis(seed, now);
check("the week's cards all have something", sk.detected > 0 && sk.approved > 0 && sk.rejected > 0 && sk.investigating > 0);
check("the week is part of the sample, not all of it", sk.detected < seed.length);

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log(`✓ all orphan battery rules pass (week: ${JSON.stringify(sk)})`);
