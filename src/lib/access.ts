"use client";

/**
 * Access for the signed-in user. The model (roles, defaults, per-user
 * permissions, what may be granted) lives in access-model.ts; this file
 * re-exports it and adds the hook.
 */

import { useAuthStore } from "@/store/auth";
import { useUsersStore } from "@/store/users";
import type { UserRole } from "@/lib/mock/users";
import { effectivePermissions, levelIn, roleName, type AccessLevel, type AccessModule, type Permission } from "./access-model";

export * from "./access-model";

export interface UseAccess {
  role: UserRole | undefined;
  roleName: string;
  permissions: Permission[];
  can: (permission: Permission) => boolean;
  level: (module: AccessModule) => AccessLevel;
  canView: (module: AccessModule) => boolean;
  canWrite: (module: AccessModule) => boolean;
}

/**
 * Access for the signed-in user, from their live record (so a change made in
 * User Management applies straight away): their own permissions, or their
 * role's defaults.
 */
export function useAccess(): UseAccess {
  const sessionUser = useAuthStore((s) => s.user);
  const live = useUsersStore((s) => (sessionUser ? s.users.find((u) => u.id === sessionUser.id) : undefined));
  const user = live ?? sessionUser ?? undefined;
  const role = user?.role as UserRole | undefined;
  const perms = effectivePermissions(user);
  return {
    role,
    roleName: roleName(role),
    permissions: perms,
    can: (permission) => perms.includes(permission),
    level: (module) => levelIn(perms, module),
    canView: (module) => levelIn(perms, module) !== "none",
    canWrite: (module) => levelIn(perms, module) === "read_write",
  };
}
