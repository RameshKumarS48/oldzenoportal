/**
 * Checks the RBAC revamp: role defaults, per-user permissions, write ⇒ read,
 * the grant ceiling, partner-only features, organisation isolation, primary
 * partner admin protection, the last Super Admin and self-lockout.
 * Run: npx tsx scripts/check-rbac-rules.ts  (exits 1 on any failure)
 */
import { SEED_USERS, type AppUser } from "../src/lib/mock/users";
import {
  VIEWER_READ_ONLY, ALL_PERMISSIONS, ACCESS_MODULES, ROLES, ROUTE_MODULES, landingFor, moduleForPath, checkPermissions, effectivePermissions, grantable, isCustom, levelIn, normalise, roleDefaults, type Permission,
} from "../src/lib/access-model";
import { outranks, canSee, checkDelete, checkEdit, checkInvite, checkRoleTenant, primaryOf, visibleTo, type Ctx } from "../src/lib/users/rules";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };

const u = (id: string, over: Partial<AppUser>): AppUser => ({ id, name: `User ${id}`, email: `${id}@x.com`, role: "zeno_admin", status: "active", createdAt: "2026-01-01", partnerId: "zeno", ...over });
const sa = u("sa", { role: "zeno_super_admin" });
const sa2 = u("sa2", { role: "zeno_super_admin" });
// An Internal User without User Management (it is in the defaults now), for the grant-ceiling checks.
const iu = u("iu", { permissions: roleDefaults("zeno_admin").filter((p) => !p.startsWith("user_management")) });
const iuDefault = u("iud", {});
const iuUM = u("ium", { permissions: [...roleDefaults("zeno_admin"), "user_management_rw"] as Permission[] });
const iv = u("iv", { role: "zeno_support" });
const pricingOnly = u("po", { permissions: ["pricing_rw"] });
const watuAdmin = u("wa", { role: "partner_super_admin", partnerId: "watu", email: "james@watu.co.ke" });
const watuAdmin2 = u("wa2", { role: "partner_super_admin", partnerId: "watu" });
const watuViewer = u("wv", { role: "partner_user", partnerId: "watu" });
const gwViewer = u("gv", { role: "partner_user", partnerId: "gw" });
const users = [sa, sa2, iu, iuDefault, iuUM, iv, pricingOnly, watuAdmin, watuAdmin2, watuViewer, gwViewer];
const partners = [{ id: "watu", name: "Watu Credit", adminEmail: "James@Watu.co.ke" }, { id: "gw", name: "Greenwheels", adminEmail: "esther@gw.co.ke" }];
const ctx: Ctx = { users, partners };

// ── Defaults and effective permissions ──
check("super admin has everything", effectivePermissions(sa).length === ALL_PERMISSIONS.length);
check("super admin ignores a stored list", effectivePermissions({ role: "zeno_super_admin", permissions: [] }).length === ALL_PERMISSIONS.length);
check("internal user without user management", levelIn(effectivePermissions(iu), "user_management") === "none");
check("internal viewer defaults are read-only", effectivePermissions(iv).every((p) => p.endsWith("_ro")));
check("partner admin defaults include user management write", levelIn(effectivePermissions(watuAdmin), "user_management") === "read_write");
check("partner viewer: vehicle read only", effectivePermissions(watuViewer).join() === "vehicle_ro");
check("own list replaces role defaults", effectivePermissions(pricingOnly).join() === "pricing_ro,pricing_rw");
check("write implies read", normalise(["pricing_rw"]).includes("pricing_ro"));
check("partner can never hold non-partner features", !effectivePermissions({ role: "partner_user", permissions: ["swap_info_ro"] }).includes("swap_info_ro"));
// ── The revamped defaults, page by page ──
const lv = (who: AppUser, m: Parameters<typeof levelIn>[1]) => levelIn(effectivePermissions(who), m);
const expectLevels = (name: string, who: AppUser, want: Record<string, string>) => {
  for (const m of ACCESS_MODULES) check(`${name}: ${m} is ${want[m] ?? "none"}`, lv(who, m) === (want[m] ?? "none"));
};
check("every page has its own permission", ACCESS_MODULES.length === 13 && new Set(ROUTE_MODULES.map((r) => r.module)).size === ROUTE_MODULES.length);
check("battery tracking is its own permission", moduleForPath("/battery-tracking/ABC") === "battery_tracking");
check("swap audit is its own permission", moduleForPath("/swap-audit") === "swap_audit");
check("orphan battery is its own permission", moduleForPath("/orphan-batteries") === "orphan_battery");
expectLevels("super admin", sa, Object.fromEntries(ACCESS_MODULES.map((m) => [m, "read_write"])));
expectLevels("internal user", iuDefault, {
  dashboards: "read_only", vehicle: "read_write", battery_tracking: "read_write", swap_info: "read_only", swap_audit: "read_write",
  orphan_battery: "read_only", wallet_info: "read_only", charging: "read_only", pricing: "read_only", partners: "read_only", user_management: "read_write",
});
expectLevels("internal viewer", iv, {
  dashboards: "read_only", vehicle: "read_only", battery_tracking: "read_only", swap_info: "read_only", wallet_info: "read_only", charging: "read_only", partners: "read_only",
});
expectLevels("partner admin", watuAdmin, { vehicle: "read_write", user_management: "read_write" });
expectLevels("partner viewer", watuViewer, { vehicle: "read_only" });
check("there is no Swap Billing Admin role", ROLES.length === 5 && !ROLES.some((r) => /billing/i.test(r.name)));
check("internal users land on Dashboards", landingFor(iuDefault)?.path === "/dashboards");
check("partner users land on Vehicle Tracking", landingFor(watuViewer)?.path === "/vehicle-tracking");
// Network Pricing write is per person: the two seeded pricing writers.
const writers = SEED_USERS.filter((x) => x.role !== "zeno_super_admin" && levelIn(effectivePermissions(x), "pricing") === "read_write");
check("only Jorn and Alastair write pricing", writers.map((x) => x.email).sort().join() === "alastair@zeno.earth,jorn@zeno.earth");
check("pricing writers are active Internal Users with the defaults plus pricing write", writers.every((x) => x.role === "zeno_admin" && x.status === "active"
  && effectivePermissions(x).filter((p) => p !== "pricing_rw").join() === roleDefaults("zeno_admin").join()));
check("nobody else in the sample has a hand-set list", SEED_USERS.filter((x) => x.permissions).length === 2);
check("internal user can't grant pricing write", !!checkPermissions([...roleDefaults("zeno_admin"), "pricing_rw"], roleDefaults("zeno_admin"), iuDefault, "zeno_admin"));
check("a pricing writer can't make a Super Admin", !!checkInvite(u("jorn", { permissions: writers[0]?.permissions }), { email: "n2@x.com", name: "New Two", role: "zeno_super_admin", partnerId: "zeno", permissions: ["vehicle_ro"] }, { ...ctx, invites: [] }));
check("custom detected", isCustom(pricingOnly) && isCustom(iu) && !isCustom(iuDefault) && !isCustom({ role: "zeno_admin", permissions: roleDefaults("zeno_admin") }));

// ── Granting ──
check("super admin can grant pricing write to an internal user", !checkPermissions(["pricing_rw"], [], sa, "zeno_admin"));
check("no features refused", checkPermissions([], [], sa, "zeno_admin") === "Give at least one feature, or deactivate the user instead.");
check("can't grant what you don't hold", checkPermissions(["user_management_rw"], [], iu, "zeno_admin") === "You can't grant User Management Read: you don't have it.");
check("pricing-only user can't grant dashboards", !!checkPermissions(["dashboards_ro"], [], pricingOnly, "zeno_admin"));
check("rows you can't touch keep their value", !checkPermissions(["pricing_rw", "partners_rw"], ["partners_ro", "partners_rw"], pricingOnly, "zeno_admin"));
check("can't remove what you can't grant", !!checkPermissions(["pricing_rw"], ["pricing_ro", "pricing_rw", "partners_ro"], pricingOnly, "zeno_admin"));
check("partner features only for partners", checkPermissions(["swap_info_ro"], [], sa, "partner_user") === "Partner users can't have Swap Transactions Read.");
check("partner admin grants vehicle read to a viewer", !checkPermissions(["vehicle_ro"], [], watuAdmin, "partner_user"));
check("partner admin can't grant pricing write", !!checkPermissions(["pricing_rw"], [], watuAdmin, "partner_user"));
check("grantable for partner targets is partner-only", [...grantable(sa, "partner_user")].every((p) => ["vehicle_ro", "vehicle_rw", "user_management_ro", "user_management_rw"].includes(p)));

// ── Isolation ──
check("partner admin sees own org only", visibleTo(watuAdmin, users).every((x) => x.partnerId === "watu") && visibleTo(watuAdmin, users).length === 3);
check("zeno sees everyone", visibleTo(sa, users).length === users.length);
check("partner admin can't see greenwheels", !canSee(watuAdmin, gwViewer));
check("partner admin can't edit another org", checkEdit(watuAdmin, gwViewer, { name: "X Y" }, ctx) === "That user isn't in your organisation.");
check("partner admin can't delete another org", checkDelete(watuAdmin, gwViewer, ctx) === "That user isn't in your organisation.");
check("partner admin adds partner roles only", checkRoleTenant(watuAdmin, "zeno_admin", "watu") === "Zeno roles are for Zeno staff only.");
check("partner admin adds to own org only", checkRoleTenant(watuAdmin, "partner_user", "gw") === "That user isn't in your organisation.");
check("partner role needs a partner tenant", checkRoleTenant(sa, "partner_user", "zeno") === "Partner roles are for partner users only.");
check("only super admins make super admins", checkRoleTenant(iuUM, "zeno_super_admin", "zeno") === "Only a Super Admin can add or change Super Admins.");
check("invite: duplicate email", checkInvite(sa, { email: "IU@x.com", name: "Dup", role: "zeno_admin", partnerId: "zeno", permissions: ["vehicle_ro"] }, { ...ctx, invites: [] }) === "A user with this email already exists.");
check("invite: needs user management write", checkInvite(iu, { email: "n@x.com", name: "New", role: "zeno_admin", partnerId: "zeno", permissions: ["vehicle_ro"] }, { ...ctx, invites: [] }) === "You can't add users.");
check("invite: pricing-only internal user by super admin", !checkInvite(sa, { email: "p2@x.com", name: "Pricing Two", role: "zeno_admin", partnerId: "zeno", permissions: ["pricing_ro", "pricing_rw"] }, { ...ctx, invites: [] }));
check("invite: partner admin adds a watu viewer", !checkInvite(watuAdmin, { email: "v2@watu.co.ke", name: "Viewer Two", role: "partner_user", partnerId: "watu", permissions: ["vehicle_ro"] }, { ...ctx, invites: [] }));

// ── Primary partner admin ──
check("primary found case-insensitively", primaryOf(watuAdmin, partners)?.id === "watu");
const primaryMsg = "This is Watu Credit's primary admin. Change the main contact on the Partners page to move this role.";
check("primary can't be deleted by zeno super admin", checkDelete(sa, watuAdmin, ctx) === primaryMsg);
check("primary can't be deleted by another partner admin", checkDelete(watuAdmin2, watuAdmin, ctx) === primaryMsg);
check("primary can't be deactivated", checkEdit(sa, watuAdmin, { status: "inactive" }, ctx) === primaryMsg);
check("primary can't be re-roled", checkEdit(sa, watuAdmin, { role: "partner_user" }, ctx) === primaryMsg);
check("primary can't lose user management", checkEdit(sa, watuAdmin, { permissions: ["vehicle_ro", "vehicle_rw"] }, ctx) === primaryMsg);
check("primary can be renamed", !checkEdit(sa, watuAdmin, { name: "James K" }, ctx));
check("primary can gain/lose other features", !checkEdit(sa, watuAdmin, { permissions: ["vehicle_ro", "user_management_rw"] }, ctx));
check("after main contact changes, old admin is deletable", !checkDelete(sa, watuAdmin, { users, partners: [{ ...partners[0], adminEmail: "new@watu.co.ke" }, partners[1]] }));

// ── Self and last Super Admin ──
check("can't delete yourself", checkDelete(iuUM, iuUM, ctx) === "You can't delete your own account.");
check("can't deactivate yourself", checkEdit(iuUM, iuUM, { status: "inactive" }, ctx) === "Ask another admin to change your own access.");
check("can't remove your own user management", checkEdit(iuUM, iuUM, { permissions: roleDefaults("zeno_admin").filter((p) => !p.startsWith("user_management")) }, ctx) === "Ask another admin to change your own access.");
const lone: Ctx = { users: [sa, iu], partners };
check("last super admin can't be deleted", checkDelete(u("x", { role: "zeno_super_admin" }), sa, { users: [sa, u("x", { role: "zeno_super_admin", status: "inactive" })], partners }) === "There has to be at least one active Super Admin.");
check("last super admin can't be downgraded", checkEdit(u("y", { role: "zeno_super_admin", status: "inactive" }), sa, { role: "zeno_admin" }, lone) === "There has to be at least one active Super Admin.");
check("a second super admin can be removed", !checkDelete(sa, sa2, ctx));
check("internal user can't change a super admin", checkEdit(iuUM, sa2, { status: "inactive" }, ctx) === "Only a Super Admin can add or change Super Admins.");
check("name rule on edit", !!checkEdit(sa, iu, { name: "A" }, ctx));

// ── Viewers read-only; can't manage someone above you; internal users add partner users ──
check("internal viewer stored write is dropped", effectivePermissions({ role: "zeno_support", permissions: ["pricing_ro", "pricing_rw"] }).join() === "pricing_ro");
check("partner viewer stored write is dropped", effectivePermissions({ role: "partner_user", permissions: ["vehicle_ro", "vehicle_rw"] }).join() === "vehicle_ro");
check("can't give a viewer write", checkPermissions(["vehicle_ro", "vehicle_rw"], [], sa, "zeno_support") === VIEWER_READ_ONLY);
check("partner admin can't give a partner viewer write", checkPermissions(["vehicle_ro", "vehicle_rw"], [], watuAdmin, "partner_user") === VIEWER_READ_ONLY);
check("grantable for viewers is read only", [...grantable(sa, "zeno_support")].every((p) => p.endsWith("_ro")));
check("internal user with UM can add a partner admin", !checkInvite(iuUM, { email: "pa@watu.co.ke", name: "Partner A", role: "partner_super_admin", partnerId: "watu", permissions: ["vehicle_ro", "vehicle_rw", "user_management_ro", "user_management_rw"] }, { ...ctx, invites: [] }));
check("internal user with UM can add a partner viewer", !checkInvite(iuUM, { email: "pv@watu.co.ke", name: "Partner V", role: "partner_user", partnerId: "watu", permissions: ["vehicle_ro"] }, { ...ctx, invites: [] }));
check("internal user with UM can add an internal viewer", !checkInvite(iuUM, { email: "iv2@x.com", name: "Viewer Two", role: "zeno_support", partnerId: "zeno", permissions: ["pricing_ro"] }, { ...ctx, invites: [] }));
check("internal user can't add a super admin", checkInvite(iuUM, { email: "s3@x.com", name: "Super Three", role: "zeno_super_admin", partnerId: "zeno", permissions: [] }, { ...ctx, invites: [] }) === "Only a Super Admin can add or change Super Admins.");
const umOnly = u("umo", { permissions: ["user_management_ro", "user_management_rw", "pricing_ro"] });
const ctx2: Ctx = { users: [...users, umOnly], partners };
check("outranks: internal user has access umOnly lacks", outranks(iu, umOnly) && !outranks(iv, iuUM));
check("can't edit someone above you", checkEdit(umOnly, iu, { name: "User IU" }, ctx2) === "User iu has access you don't. Ask a Super Admin.");
check("can't delete someone above you", checkDelete(umOnly, iu, ctx2) === "User iu has access you don't. Ask a Super Admin.");
check("can edit someone at or below you", !checkEdit(iuUM, iv, { name: "Viewer V" }, ctx));
check("super admin is never outranked", !outranks(sa2, sa));

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("✓ all RBAC rules pass");
