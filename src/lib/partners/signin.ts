"use client";

import { usePartnersStore } from "@/store/partners";
import { useUsersStore } from "@/store/users";
import { isPartnerRole } from "@/lib/mock/users";
import type { AppUser } from "@/lib/mock/users";
import { NO_PORTAL_ACCESS, normEmail, portalOpen, resolvePartnerAccess } from "./rules";

/**
 * Who may sign in with this email, using the Partners tab's allow-list as well
 * as User Management. Someone on a whitelisted domain or an extra email who has
 * never signed in gets an account on the way in (`create: true`, used once the
 * code is confirmed), so engineering doesn't have to add them by hand.
 */
export function partnerSignIn(email: string, { create }: { create: boolean }): { user?: AppUser; error?: string } {
  const e = normEmail(email);
  const partners = usePartnersStore.getState().partners;
  const existing = useUsersStore.getState().users.find((u) => u.email.toLowerCase() === e);

  if (existing) {
    if (isPartnerRole(existing.role)) {
      const partner = partners.find((p) => p.id === existing.partnerId);
      if (partner && !portalOpen(partner)) return { error: NO_PORTAL_ACCESS };
    }
    return { user: existing };
  }

  const access = resolvePartnerAccess(e, partners);
  if (!access) return { error: "No account found with that email address." };
  if (!access.ok) return { error: access.error };
  if (!create) return {};

  useUsersStore.getState().addUser({ name: e.split("@")[0], email: e, role: access.role, partnerId: access.partner.id });
  return { user: useUsersStore.getState().users.find((u) => u.email.toLowerCase() === e) };
}
