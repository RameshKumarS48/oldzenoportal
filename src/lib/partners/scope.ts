"use client";

import { useAuthStore } from "@/store/auth";
import { usePartnersStore } from "@/store/partners";
import { isPartnerRole } from "@/lib/mock/users";
import { tenantMatches } from "./rules";
import type { Partner } from "./types";

/**
 * Which bikes the signed-in person may see. Zeno staff see every bike (null).
 * A partner user sees only bikes on their partner's tenant; one whose partner
 * can't be found sees none, so a broken link never shows someone else's bikes.
 *
 * Stores call `bikeScope()`; components use `useBikeScope()` so they re-render
 * when the user or the partner changes.
 */
export type BikeScope = { partner: Partner | undefined; allows: (tenant: string) => boolean } | null;

function scopeFor(role: string | undefined, partnerId: string | undefined, partners: Partner[]): BikeScope {
  if (!isPartnerRole(role)) return null;
  const partner = partners.find((p) => p.id === partnerId);
  return { partner, allows: (tenant) => !!partner && tenantMatches(tenant, partner) };
}

export function bikeScope(): BikeScope {
  const user = useAuthStore.getState().user;
  return scopeFor(user?.role, user?.partnerId, usePartnersStore.getState().partners);
}

export function useBikeScope(): BikeScope {
  const role = useAuthStore((s) => s.user?.role);
  const partnerId = useAuthStore((s) => s.user?.partnerId);
  const partners = usePartnersStore((s) => s.partners);
  return scopeFor(role, partnerId, partners);
}
