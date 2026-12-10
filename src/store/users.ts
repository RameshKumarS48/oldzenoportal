"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { SEED_USERS } from "@/lib/mock/users";
import type { AppUser, UserRole, UserStatus } from "@/lib/mock/users";
import { createInviteToken } from "@/lib/auth-utils";
import { checkDelete, checkEdit, type UserPatch } from "@/lib/users/rules";
import { normalise, type Permission } from "@/lib/access-model";
import { usePartnersStore } from "@/store/partners";

export interface PendingInvite {
  token: string;
  email: string;
  /** Captured on step 1 of the invite dialog and carried onto the new account. */
  name: string;
  role: UserRole;
  /** Tenant the invitee belongs to, "zeno" for internal roles. */
  partnerId: string;
  /** Feature permissions chosen in the invite; carried onto the account. Missing = role defaults. */
  permissions?: Permission[];
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

export interface InviteInput {
  email: string;
  name: string;
  role: UserRole;
  partnerId: string;
  permissions?: Permission[];
  invitedBy: string;
}

interface UsersState {
  users: AppUser[];
  invites: PendingInvite[];
  addUser: (data: { name: string; email: string; role: UserRole; partnerId?: string; permissions?: Permission[] }) => void;
  /** An edit by a signed-in admin, checked by the User Management rules. Returns the reason when refused. */
  editUserAs: (actor: AppUser, id: string, patch: UserPatch) => string | null;
  /** A delete by a signed-in admin, checked the same way. */
  removeUserAs: (actor: AppUser, id: string) => string | null;
  updateUser: (id: string, data: Partial<Pick<AppUser, "name" | "email" | "role" | "status" | "partnerId">>) => void;
  deleteUser: (id: string) => void;
  createInvite: (input: InviteInput) => Promise<PendingInvite>;
  registerFromInvite: (email: string, role: string, name: string) => Promise<{ success: boolean; error?: string }>;
  verifyEmail: (email: string) => void;
  revokeInvite: (token: string) => void;
}

export const useUsersStore = create<UsersState>()(
  persist(
    (set, get) => ({
      users: SEED_USERS,
      invites: [],

      addUser: (data) =>
        set((s) => ({
          users: [
            ...s.users,
            {
              id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: data.name,
              email: data.email,
              role: data.role,
              partnerId: data.partnerId,
              ...(data.permissions ? { permissions: normalise(data.permissions) } : {}),
              status: "active" as UserStatus,
              emailVerified: true,
              createdAt: new Date().toISOString().split("T")[0],
            },
          ],
        })),

      updateUser: (id, data) =>
        set((s) => ({
          users: s.users.map((u) => (u.id === id ? { ...u, ...data } : u)),
        })),

      deleteUser: (id) =>
        set((s) => ({ users: s.users.filter((u) => u.id !== id) })),

      editUserAs: (actor, id, patch) => {
        const before = get().users.find((u) => u.id === id);
        if (!before) return "User not found.";
        const err = checkEdit(actor, before, patch, { users: get().users, partners: usePartnersStore.getState().partners });
        if (err) return err;
        const next = patch.permissions ? { ...patch, permissions: normalise(patch.permissions) } : patch;
        set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, ...next } : u)) }));
        return null;
      },

      removeUserAs: (actor, id) => {
        const target = get().users.find((u) => u.id === id);
        if (!target) return "User not found.";
        const err = checkDelete(actor, target, { users: get().users, partners: usePartnersStore.getState().partners });
        if (err) return err;
        set((s) => ({ users: s.users.filter((u) => u.id !== id) }));
        return null;
      },

      createInvite: async ({ email, name, role, partnerId, permissions, invitedBy }) => {
        const existing = get().users.find((u) => u.email.toLowerCase() === email.toLowerCase());
        if (existing) throw new Error("A user with this email already exists.");

        const token = await createInviteToken({ email, role, invitedBy });
        const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();

        const invite: PendingInvite = {
          token,
          email,
          name,
          role,
          partnerId,
          ...(permissions ? { permissions: normalise(permissions) } : {}),
          invitedBy,
          createdAt: new Date().toISOString(),
          expiresAt,
        };

        set((s) => ({
          invites: [
            ...s.invites.filter((i) => i.email.toLowerCase() !== email.toLowerCase()),
            invite,
          ],
        }));

        return invite;
      },

      // Called after the invite page has already verified the token signature.
      // No password is set, every account signs in with an emailed OTP.
      registerFromInvite: async (email, role, name) => {
        const existing = get().users.find((u) => u.email.toLowerCase() === email.toLowerCase());
        if (existing) return { success: false, error: "An account with this email already exists." };

        const pendingInvite = get().invites.find((i) => i.email.toLowerCase() === email.toLowerCase());

        const newUser: AppUser = {
          id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: name.trim(),
          email,
          role: role as UserRole,
          partnerId: pendingInvite?.partnerId,
          ...(pendingInvite?.permissions ? { permissions: pendingInvite.permissions } : {}),
          status: "active",
          // Completing the invite proves the address; the OTP proves it again at
          // every sign-in, so there's no separate verification step.
          emailVerified: true,
          createdAt: new Date().toISOString().split("T")[0],
        };

        set((s) => ({
          users: [...s.users, newUser],
          invites: s.invites.filter((i) => i.email.toLowerCase() !== email.toLowerCase()),
        }));

        return { success: true };
      },

      verifyEmail: (email) =>
        set((s) => ({
          users: s.users.map((u) =>
            u.email.toLowerCase() === email.toLowerCase() ? { ...u, emailVerified: true } : u
          ),
        })),

      revokeInvite: (token) =>
        set((s) => ({ invites: s.invites.filter((i) => i.token !== token) })),
    }),
    {
      name: "zeno-users",
      // Bump whenever SEED_USERS changes. From v3 on, a bump keeps everyone a
      // browser already has (invited, added by the Partners tab) and only adds
      // seed accounts it's missing, matched by email.
      // v4 added per-user permissions (missing = role defaults), so nothing to convert.
      // v5 is the per-page permission revamp: everyone moves to their role's new
      // defaults (hand-set lists are dropped, pending invites too), and the seed
      // accounts that carry their own list (the two pricing writers) take the
      // seed's role, status and list.
      version: 5,
      migrate: (persisted, version) => {
        if (version < 2) return { users: SEED_USERS, invites: [] };
        const old = persisted as { users?: AppUser[]; invites?: PendingInvite[] } | undefined;
        let users = old?.users ?? [];
        let invites = old?.invites ?? [];
        if (version < 5) {
          const seeded = new Map(SEED_USERS.filter((u) => u.permissions).map((u) => [u.email.toLowerCase(), u]));
          users = users.map((old) => {
            const u = { ...old };
            delete u.permissions;
            const seed = seeded.get(u.email.toLowerCase());
            return seed ? { ...u, role: seed.role, status: seed.status, permissions: seed.permissions } : u;
          });
          invites = invites.map((old) => {
            const i = { ...old };
            delete i.permissions;
            return i;
          });
        }
        const have = new Set(users.map((u) => u.email.toLowerCase()));
        return { users: [...users, ...SEED_USERS.filter((u) => !have.has(u.email.toLowerCase()))], invites };
      },
    }
  )
);
