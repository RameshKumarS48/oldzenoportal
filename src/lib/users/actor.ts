"use client";

import { useAuthStore } from "@/store/auth";
import { useUsersStore } from "@/store/users";
import type { AppUser } from "@/lib/mock/users";

/** The signed-in user's live record (their permissions as they are now), or null. */
export function useActorUser(): AppUser | null {
  const session = useAuthStore((s) => s.user);
  const live = useUsersStore((s) => (session ? s.users.find((u) => u.id === session.id) : undefined));
  return live ?? session ?? null;
}
