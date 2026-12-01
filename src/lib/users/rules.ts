/**
 * User Management's rules, for Zeno staff and partner admins alike. Pure, so
 * the screens, the users store and scripts/check-rbac-rules.ts all apply the
 * same checks: the UI never offers what the store would refuse.
 *
 * - Organisation isolation: a partner user only ever sees and acts on users of
 *   their own partner; Zeno staff see everyone.
 * - The primary partner admin (the partner's main contact, set at onboarding)
 *   can't be deleted, deactivated, re-roled, moved to another tenant or lose
 *   User Management write, by anyone. It moves only when Zeno changes the main
 *   contact on the Partners page.
 * - There's always an active Super Admin, and nobody can lock themselves out.
 * - Nobody grants a permission they don't hold (checkPermissions).
 */

import { INTERNAL_TENANT, type AppUser, type UserRole } from "@/lib/mock/users";
import { checkPermissions, effectivePermissions, isPartnerRoleKey, type Permission } from "@/lib/access-model";

export interface PartnerRef { id: string; name: string; adminEmail: string }
export interface Ctx { users: AppUser[]; partners: PartnerRef[] }

const lc = (s: string) => s.trim().toLowerCase();

/** Can `viewer` see `target` at all? */
export function canSee(viewer: AppUser, target: { partnerId?: string }): boolean {
  if (!isPartnerRoleKey(viewer.role)) return true;
  return !!viewer.partnerId && target.partnerId === viewer.partnerId;
}

/** The users (or invites) a viewer may see. */
export const visibleTo = <T extends { partnerId?: string }>(viewer: AppUser, list: T[]): T[] => list.filter((x) => canSee(viewer, x));

/** The partner whose primary admin this user is, if any. */
export function primaryOf(user: Pick<AppUser, "email" | "partnerId">, partners: PartnerRef[]): PartnerRef | undefined {
  return partners.find((p) => p.id === user.partnerId && lc(p.adminEmail) === lc(user.email));
}

export const primaryMessage = (p: PartnerRef) => `This is ${p.name}'s primary admin. Change the main contact on the Partners page to move this role.`;
export const LAST_SUPER_ADMIN = "There has to be at least one active Super Admin.";
export const SELF_LOCKOUT = "Ask another admin to change your own access.";
export const NOT_YOURS = "That user isn't in your organisation.";

/** Does `target` hold any access `actor` doesn't? Nobody outranks a Super Admin. */
export function outranks(target: AppUser, actor: AppUser): boolean {
  if (actor.role === "zeno_super_admin") return false;
  const mine = new Set(effectivePermissions(actor));
  return effectivePermissions(target).some((p) => !mine.has(p));
}
export const outranksMessage = (u: AppUser) => `${u.name} has access you don't. Ask a Super Admin.`;

const canManage = (actor: AppUser) => effectivePermissions(actor).includes("user_management_rw");
const activeSuperAdmins = (users: AppUser[]) => users.filter((u) => u.role === "zeno_super_admin" && u.status === "active");

/** Role ↔ tenant pairing, and what a partner admin may create. */
export function checkRoleTenant(actor: AppUser, role: UserRole, partnerId: string): string | null {
  if (!role) return "Choose the role.";
  if (!partnerId) return "Choose the tenant they belong to.";
  if (isPartnerRoleKey(role) && partnerId === INTERNAL_TENANT) return "Partner roles are for partner users only.";
  if (!isPartnerRoleKey(role) && partnerId !== INTERNAL_TENANT) return "Zeno roles are for Zeno staff only.";
  if (isPartnerRoleKey(actor.role)) {
    if (!isPartnerRoleKey(role)) return "You can add Partner Admins and Partner Viewers only.";
    if (partnerId !== actor.partnerId) return NOT_YOURS;
  }
  if (role === "zeno_super_admin" && actor.role !== "zeno_super_admin") return "Only a Super Admin can add or change Super Admins.";
  return null;
}

export interface NewUser { email: string; name: string; role: UserRole; partnerId: string; permissions: Permission[] }

export function checkInvite(actor: AppUser, u: NewUser, ctx: Ctx & { invites: { email: string }[] }): string | null {
  if (!canManage(actor)) return "You can't add users.";
  const name = u.name.trim();
  if (name.length < 2 || name.length > 60) return "Use 2 to 60 characters for the name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email.trim())) return "Enter a valid email address.";
  if (ctx.users.some((x) => lc(x.email) === lc(u.email)) || ctx.invites.some((x) => lc(x.email) === lc(u.email))) return "A user with this email already exists.";
  return checkRoleTenant(actor, u.role, u.partnerId) ?? checkPermissions(u.permissions, [], actor, u.role);
}

export type UserPatch = Partial<Pick<AppUser, "name" | "role" | "status" | "partnerId" | "permissions">>;

/** An edit by `actor`. Null = allowed. */
export function checkEdit(actor: AppUser, before: AppUser, patch: UserPatch, ctx: Ctx): string | null {
  if (!canSee(actor, before)) return NOT_YOURS;
  if (!canManage(actor)) return "You can't change users.";
  const after: AppUser = { ...before, ...patch };
  const name = after.name.trim();
  if (name.length < 2 || name.length > 60) return "Use 2 to 60 characters for the name.";
  const keepsWrite = effectivePermissions(after).includes("user_management_rw");

  const primary = primaryOf(before, ctx.partners);
  if (primary && (after.status !== "active" || after.role !== before.role || after.partnerId !== before.partnerId || !keepsWrite)) return primaryMessage(primary);
  if (actor.id === before.id && (after.status !== "active" || !keepsWrite || after.role !== before.role)) return SELF_LOCKOUT;
  if (before.role === "zeno_super_admin" && actor.role !== "zeno_super_admin") return "Only a Super Admin can add or change Super Admins.";
  if (actor.id !== before.id && outranks(before, actor)) return outranksMessage(before);
  if (before.role === "zeno_super_admin" && before.status === "active" && (after.role !== "zeno_super_admin" || after.status !== "active") && activeSuperAdmins(ctx.users).length <= 1) return LAST_SUPER_ADMIN;
  if ((before.role === "zeno_super_admin" || after.role === "zeno_super_admin") && actor.role !== "zeno_super_admin" && (after.role !== before.role || after.status !== before.status)) return "Only a Super Admin can add or change Super Admins.";
  if (after.role !== before.role || after.partnerId !== before.partnerId) {
    const pair = checkRoleTenant(actor, after.role, after.partnerId ?? "");
    if (pair) return pair;
  }
  return checkPermissions(effectivePermissions(after), effectivePermissions(before), actor, after.role);
}

export function checkDelete(actor: AppUser, target: AppUser, ctx: Ctx): string | null {
  if (!canSee(actor, target)) return NOT_YOURS;
  if (!canManage(actor)) return "You can't remove users.";
  const primary = primaryOf(target, ctx.partners);
  if (primary) return primaryMessage(primary);
  if (actor.id === target.id) return "You can't delete your own account.";
  if (target.role === "zeno_super_admin" && actor.role !== "zeno_super_admin") return "Only a Super Admin can add or change Super Admins.";
  if (outranks(target, actor)) return outranksMessage(target);
  if (target.role === "zeno_super_admin" && target.status === "active" && activeSuperAdmins(ctx.users).length <= 1) return LAST_SUPER_ADMIN;
  return null;
}
