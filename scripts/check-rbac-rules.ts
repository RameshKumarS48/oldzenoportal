/**
 * Checks the RBAC revamp: role defaults, per-user permissions, write ⇒ read,
 * the grant ceiling, partner-only features, organisation isolation, primary
 * partner admin protection, the last Super Admin and self-lockout.
 * Run: npx tsx scripts/check-rbac-rules.ts  (exits 1 on any failure)
 */
import type { AppUser } from "../src/lib/mock/users";
import {
  ALL_PERMISSIONS, checkPermissions, effectivePermissions, grantable, isCustom, levelIn, normalise, roleDefaults, type Permission,
} from "../src/lib/access-model";
import { canSee, checkDelete, checkEdit, checkInvite, checkRoleTenant, primaryOf, visibleTo, type Ctx } from "../src/lib/users/rules";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };

const u = (id: string, over: Partial<AppUser>): AppUser => ({ id, name: `User ${id}`, email: `${id}@x.com`, role: "zeno_admin", status: "active", createdAt: "2026-01-01", partnerId: "zeno", ...over });
const sa = u("sa", { role: "zeno_super_admin" });
const sa2 = u("sa2", { role: "zeno_super_admin" });
const iu = u("iu", {});
const iuUM = u("ium", { permissions: [...roleDefaults("zeno_admin"), "user_management_rw"] as Permission[] });
const iv = u("iv", { role: "zeno_support" });
const pricingOnly = u("po", { permissions: ["pricing_rw"] });
const watuAdmin = u("wa", { role: "partner_super_admin", partnerId: "watu", email: "james@watu.co.ke" });
const watuAdmin2 = u("wa2", { role: "partner_super_admin", partnerId: "watu" });
const watuViewer = u("wv", { role: "partner_user", partnerId: "watu" });
const gwViewer = u("gv", { role: "partner_user", partnerId: "gw" });
const users = [sa, sa2, iu, iuUM, iv, pricingOnly, watuAdmin, watuAdmin2, watuViewer, gwViewer];
const partners = [{ id: "watu", name: "Watu Credit", adminEmail: "James@Watu.co.ke" }, { id: "gw", name: "Greenwheels", adminEmail: "esther@gw.co.ke" }];
const ctx: Ctx = { users, partners };

// ── Defaults and effective permissions ──
check("super admin has everything", effectivePermissions(sa).length === ALL_PERMISSIONS.length);
check("super admin ignores a stored list", effectivePermissions({ role: "zeno_super_admin", permissions: [] }).length === ALL_PERMISSIONS.length);
check("internal user defaults: no user management", levelIn(effectivePermissions(iu), "user_management") === "none");
check("internal viewer defaults are read-only", effectivePermissions(iv).every((p) => p.endsWith("_ro")));
check("partner admin defaults include user management write", levelIn(effectivePermissions(watuAdmin), "user_management") === "read_write");
check("partner viewer: vehicle read + pricing read", effectivePermissions(watuViewer).join() === "vehicle_ro,pricing_ro");
check("own list replaces role defaults", effectivePermissions(pricingOnly).join() === "pricing_ro,pricing_rw");
check("write implies read", normalise(["pricing_rw"]).includes("pricing_ro"));
check("partner can never hold non-partner features", !effectivePermissions({ role: "partner_user", permissions: ["swap_info_ro"] }).includes("swap_info_ro"));
check("custom detected", isCustom(pricingOnly) && !isCustom(iu) && !isCustom({ role: "zeno_admin", permissions: roleDefaults("zeno_admin") }));

// ── Granting ──
check("super admin can grant pricing write to an internal user", !checkPermissions(["pricing_rw"], [], sa, "zeno_admin"));
check("no features refused", checkPermissions([], [], sa, "zeno_admin") === "Give at least one feature, or deactivate the user instead.");
check("can't grant what you don't hold", checkPermissions(["user_management_rw"], [], iu, "zeno_admin") === "You can't grant User Management Read: you don't have it.");
check("pricing-only user can't grant dashboards", !!checkPermissions(["dashboards_ro"], [], pricingOnly, "zeno_admin"));
check("rows you can't touch keep their value", !checkPermissions(["pricing_rw", "partners_rw"], ["partners_ro", "partners_rw"], pricingOnly, "zeno_admin"));
check("can't remove what you can't grant", !!checkPermissions(["pricing_rw"], ["pricing_ro", "pricing_rw", "partners_ro"], pricingOnly, "zeno_admin"));
check("partner features only for partners", checkPermissions(["swap_info_ro"], [], sa, "partner_user") === "Partner users can't have Swap Transactions & Audit Read.");
check("partner admin grants vehicle read to a viewer", !checkPermissions(["vehicle_ro"], [], watuAdmin, "partner_user"));
check("partner admin can't grant pricing write", !!checkPermissions(["pricing_rw"], [], watuAdmin, "partner_user"));
check("grantable for partner targets is partner-only", [...grantable(sa, "partner_user")].every((p) => ["vehicle_ro", "vehicle_rw", "pricing_ro", "user_management_ro", "user_management_rw"].includes(p)));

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
check("can't remove your own user management", checkEdit(iuUM, iuUM, { permissions: roleDefaults("zeno_admin") }, ctx) === "Ask another admin to change your own access.");
const lone: Ctx = { users: [sa, iu], partners };
check("last super admin can't be deleted", checkDelete(u("x", { role: "zeno_super_admin" }), sa, { users: [sa, u("x", { role: "zeno_super_admin", status: "inactive" })], partners }) === "There has to be at least one active Super Admin.");
check("last super admin can't be downgraded", checkEdit(u("y", { role: "zeno_super_admin", status: "inactive" }), sa, { role: "zeno_admin" }, lone) === "There has to be at least one active Super Admin.");
check("a second super admin can be removed", !checkDelete(sa, sa2, ctx));
check("internal user can't change a super admin", checkEdit(iuUM, sa2, { status: "inactive" }, ctx) === "Only a Super Admin can add or change Super Admins.");
check("name rule on edit", !!checkEdit(sa, iu, { name: "A" }, ctx));

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("✓ all RBAC rules pass");
