/**
 * The Portal's access model, the single source of truth for who can see and do
 * what. Pure (no stores), so the users store, the screens and the rule checks
 * share it; src/lib/access.ts adds the hook for the signed-in user.
 *
 * Permissions are per feature (module) and split into read (`_ro`) and write
 * (`_rw`). Each ROLE carries DEFAULT permissions; each user can then be given
 * their own list (AppUser.permissions) without changing their role, so two
 * people can get Network Pricing without becoming Super Admins.
 * Super Admin always has everything. Partner users can only ever hold
 * PARTNER_FEATURES. Nobody can grant a permission they don't hold themselves.
 *
 * One permission per page, so each can be set on its own: Battery Tracking is
 * separate from Vehicle Tracking, and Swap Audit and Orphan Battery from Swap
 * Transactions. `scanner` and `batteries` are the Provision vehicle / Provision
 * battery buttons, which only show with write.
 */

import type { UserRole } from "@/lib/mock/users";

export const ACCESS_MODULES = [
  "dashboards",
  "vehicle",
  "battery_tracking",
  "scanner",
  "batteries",
  "swap_info",
  "swap_audit",
  "orphan_battery",
  "wallet_info",
  "charging",
  "pricing",
  "partners",
  "user_management",
] as const;

export type AccessModule = (typeof ACCESS_MODULES)[number];
export type Permission = `${AccessModule}_ro` | `${AccessModule}_rw`;

/** What a role can do with one module. */
export type AccessLevel = "read_write" | "read_only" | "none";

export interface RoleDefinition {
  id: number;
  name: string;
  permissions: Permission[];
}

/**
 * Each role's DEFAULT permissions: what a new user of that role starts with.
 * A user's own list (AppUser.permissions) replaces these once set. Super Admin
 * always has everything.
 */
export const ROLES: RoleDefinition[] = [
  {
    // Read and write on everything, always (see roleDefaults / effectivePermissions).
    id: 1,
    name: "Super Admin",
    permissions: ACCESS_MODULES.flatMap((m) => [`${m}_ro`, `${m}_rw`] as Permission[]),
  },
  {
    // Sees every page. Writes Vehicle Tracking, Battery Tracking, Swap Audit and
    // (limited by src/lib/users/rules.ts) User Management; the rest is read only.
    // No Provision buttons. Pricing write is given per person.
    id: 2,
    name: "Internal User",
    permissions: [
      "dashboards_ro",
      "vehicle_ro", "vehicle_rw",
      "battery_tracking_ro", "battery_tracking_rw",
      "swap_info_ro",
      "swap_audit_ro", "swap_audit_rw",
      "orphan_battery_ro",
      "wallet_info_ro",
      "charging_ro",
      "pricing_ro",
      "partners_ro",
      "user_management_ro", "user_management_rw",
    ],
  },
  {
    // View only, and not every page: no Swap Audit, Orphan Battery, Network Pricing or User Management.
    id: 3,
    name: "Internal Viewer",
    permissions: ["dashboards_ro", "vehicle_ro", "battery_tracking_ro", "swap_info_ro", "wallet_info_ro", "charging_ro", "partners_ro"],
  },
  {
    // Their own partner's bikes and their own team.
    id: 4,
    name: "Partner Admin",
    permissions: ["vehicle_ro", "vehicle_rw", "user_management_ro", "user_management_rw"],
  },
  {
    id: 5,
    name: "Partner Viewer",
    permissions: ["vehicle_ro"],
  },
];

/** Bridges the stored `UserRole` string keys onto the numeric role ids above. */
export const ROLE_ID_BY_KEY: Record<UserRole, number> = {
  zeno_super_admin:    1,
  zeno_admin:          2,
  zeno_support:        3,
  partner_super_admin: 4,
  partner_user:        5,
};

/** The reverse map, used when a form hands back a role by id. */
export const ROLE_KEY_BY_ID: Record<number, UserRole> = Object.fromEntries(
  Object.entries(ROLE_ID_BY_KEY).map(([key, id]) => [id, key as UserRole])
) as Record<number, UserRole>;

/** Feature names as people know them (User Management's permission matrix). */
export const MODULE_LABELS: Record<AccessModule, string> = {
  dashboards:       "Dashboards",
  vehicle:          "Vehicle Tracking",
  battery_tracking: "Battery Tracking",
  scanner:          "Provision Vehicle",
  batteries:        "Provision Battery",
  swap_info:        "Swap Transactions",
  swap_audit:       "Swap Audit",
  orphan_battery:   "Orphan Battery",
  wallet_info:      "Wallet Transactions",
  charging:         "Zeno Charging Network",
  pricing:          "Network Pricing",
  partners:         "Partners",
  user_management:  "User Management",
};

export const ACCESS_LEVEL_LABELS: Record<AccessLevel, string> = {
  read_write: "Read Write",
  read_only:  "Read Only",
  none:       "No Access",
};

/** Badge styling per level, mirroring the reference design's green-on-pale chips. */
export const ACCESS_LEVEL_BADGE: Record<AccessLevel, string> = {
  read_write: "bg-emerald-50 text-emerald-700 border-emerald-200",
  read_only:  "bg-slate-100 text-slate-600 border-slate-200",
  none:       "bg-slate-50 text-slate-400 border-slate-200",
};

// ── Lookups ──────────────────────────────────────────────────────────────────

export function roleDefinition(role: UserRole | string | undefined): RoleDefinition | undefined {
  if (!role) return undefined;
  const id = ROLE_ID_BY_KEY[role as UserRole];
  return id ? ROLES.find((r) => r.id === id) : undefined;
}

/** Display name for a role, straight from the access table. */
export function roleName(role: UserRole | string | undefined): string {
  return roleDefinition(role)?.name ?? "–";
}

export function permissionsFor(role: UserRole | string | undefined): Permission[] {
  return roleDefinition(role)?.permissions ?? [];
}

/** Does this role hold an exact grant, e.g. `can(role, "vehicle_rw")`. */
export function can(role: UserRole | string | undefined, permission: Permission): boolean {
  return permissionsFor(role).includes(permission);
}

export function levelFor(role: UserRole | string | undefined, module: AccessModule): AccessLevel {
  const perms = permissionsFor(role);
  if (perms.includes(`${module}_rw` as Permission)) return "read_write";
  if (perms.includes(`${module}_ro` as Permission)) return "read_only";
  return "none";
}

/** Can the role open the module at all (read or write)? */
export function canView(role: UserRole | string | undefined, module: AccessModule): boolean {
  return levelFor(role, module) !== "none";
}

/** Can the role change anything in the module? */
export function canWrite(role: UserRole | string | undefined, module: AccessModule): boolean {
  return levelFor(role, module) === "read_write";
}

// ── Per-user permissions ─────────────────────────────────────────────────────

/** Anything that carries a role and maybe its own permission list (an AppUser, an invite). */
export interface Holder {
  role: UserRole | string;
  permissions?: Permission[];
}

export const ALL_PERMISSIONS: Permission[] = ACCESS_MODULES.flatMap((m) => [`${m}_ro`, `${m}_rw`] as Permission[]);

/** The features a partner user can ever have (partners see their own bikes and their own team). */
export const PARTNER_FEATURES: Permission[] = ["vehicle_ro", "vehicle_rw", "user_management_ro", "user_management_rw"];

export const isPartnerRoleKey = (role: UserRole | string | undefined) => role === "partner_super_admin" || role === "partner_user";
/** Viewers (Internal Viewer, Partner Viewer) can only ever read. */
export const isViewerRole = (role: UserRole | string | undefined) => role === "zeno_support" || role === "partner_user";
const readOnly = (perms: Permission[]) => perms.filter((p) => p.endsWith("_ro"));

/** Write implies read; known grants only, in feature order. */
export function normalise(perms: readonly string[]): Permission[] {
  const set = new Set(perms);
  for (const p of perms) if (p.endsWith("_rw")) set.add(p.replace(/_rw$/, "_ro"));
  return ALL_PERMISSIONS.filter((p) => set.has(p));
}

/** A role's defaults, normalised. */
export const roleDefaults = (role: UserRole | string | undefined): Permission[] =>
  role === "zeno_super_admin" ? ALL_PERMISSIONS : normalise(permissionsFor(role));

/** What a user can actually do: Super Admin = everything, else their own list or their role's defaults. */
export function effectivePermissions(u: Holder | undefined | null): Permission[] {
  if (!u) return [];
  if (u.role === "zeno_super_admin") return ALL_PERMISSIONS;
  const base = u.permissions ?? permissionsFor(u.role);
  const own = normalise(isPartnerRoleKey(u.role) ? base.filter((p) => PARTNER_FEATURES.includes(p as Permission)) : base);
  return isViewerRole(u.role) ? readOnly(own) : own;
}

export function levelIn(perms: readonly Permission[], module: AccessModule): AccessLevel {
  if (perms.includes(`${module}_rw` as Permission)) return "read_write";
  if (perms.includes(`${module}_ro` as Permission)) return "read_only";
  return "none";
}

/** Does this user's list differ from their role's defaults? */
export function isCustom(u: Holder): boolean {
  if (u.role === "zeno_super_admin" || !u.permissions) return false;
  const a = effectivePermissions(u).join(","), b = effectivePermissions({ role: u.role }).join(",");
  return a !== b;
}

/** The most a granter may give a user of `targetRole`: what they hold themselves, and partner features only for partners. */
export function grantable(granter: Holder, targetRole: UserRole | string): Set<Permission> {
  const mine = effectivePermissions(granter);
  const forRole = isPartnerRoleKey(targetRole) ? mine.filter((p) => PARTNER_FEATURES.includes(p)) : mine;
  return new Set(isViewerRole(targetRole) ? readOnly(forRole) : forRole);
}

export const VIEWER_READ_ONLY = "Viewers can only read. Make them an Internal User or Partner Admin to give write access.";

const permText = (p: Permission) => `${MODULE_LABELS[p.replace(/_r[ow]$/, "") as AccessModule]} ${p.endsWith("_rw") ? "Write" : "Read"}`;

/**
 * A new permission list for a user, checked against who is setting it. Only
 * what changed has to be grantable: a row the granter can't touch keeps
 * whatever it already had. Null = fine.
 */
export function checkPermissions(next: readonly Permission[], prev: readonly Permission[], granter: Holder, targetRole: UserRole | string): string | null {
  if (targetRole === "zeno_super_admin") return null; // full access, nothing to choose
  const n = normalise(next);
  if (n.length === 0) return "Give at least one feature, or deactivate the user instead.";
  if (isPartnerRoleKey(targetRole)) {
    const outside = n.find((p) => !PARTNER_FEATURES.includes(p));
    if (outside) return `Partner users can't have ${permText(outside)}.`;
  }
  if (isViewerRole(targetRole) && n.some((p) => p.endsWith("_rw"))) return VIEWER_READ_ONLY;
  const can = grantable(granter, targetRole);
  const before = new Set(prev);
  const changed = [...n.filter((p) => !before.has(p)), ...[...before].filter((p) => !n.includes(p))];
  const bad = changed.find((p) => !can.has(p));
  return bad ? `You can't grant ${permText(bad)}: you don't have it.` : null;
}

// ── Routes ───────────────────────────────────────────────────────────────────

/**
 * The Portal's pages, each tied to the permission that gates it.
 */
export const ROUTE_MODULES: { prefix: string; module: AccessModule }[] = [
  { prefix: "/vehicle-tracking",       module: "vehicle" },
  { prefix: "/battery-tracking",     module: "battery_tracking" },
  { prefix: "/swap-transactions",    module: "swap_info" },
  { prefix: "/swap-audit",           module: "swap_audit" },
  { prefix: "/orphan-batteries",     module: "orphan_battery" },
  { prefix: "/wallet-transactions",  module: "wallet_info" },
  { prefix: "/network-pricing", module: "pricing" },
  { prefix: "/zeno-charging",        module: "charging" },
  { prefix: "/dashboards",           module: "dashboards" },
  { prefix: "/partners",             module: "partners" },
  { prefix: "/users",                module: "user_management" },
];

/** The module a dome route belongs to, or null for routes outside the model. */
export function moduleForPath(pathname: string): AccessModule | null {
  const match = [...ROUTE_MODULES]
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + "/"));
  return match?.module ?? null;
}

/** Where someone lands after signing in: the first page they can open, in sidebar order. */
const LANDING_ORDER: { path: string; module: AccessModule; label: string }[] = [
  { path: "/dashboards", module: "dashboards", label: "Dashboards" },
  { path: "/vehicle-tracking", module: "vehicle", label: "Vehicle Tracking" },
  { path: "/battery-tracking", module: "battery_tracking", label: "Battery Tracking" },
  { path: "/swap-transactions", module: "swap_info", label: "Swap Transactions" },
  { path: "/swap-audit", module: "swap_audit", label: "Swap Audit" },
  { path: "/orphan-batteries", module: "orphan_battery", label: "Orphan Battery" },
  { path: "/wallet-transactions", module: "wallet_info", label: "Wallet Transactions" },
  { path: "/zeno-charging", module: "charging", label: "Zeno Charging Network" },
  { path: "/network-pricing", module: "pricing", label: "Network Pricing" },
  { path: "/partners", module: "partners", label: "Partners" },
  { path: "/users", module: "user_management", label: "User Management" },
];

export function landingFor(u: Holder | undefined | null): { path: string; label: string } | null {
  const perms = effectivePermissions(u);
  return LANDING_ORDER.find((l) => levelIn(perms, l.module) !== "none") ?? null;
}
