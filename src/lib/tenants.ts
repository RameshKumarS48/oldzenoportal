"use client";

import { usePartnersStore } from "@/store/partners";
import { INTERNAL_TENANT } from "@/lib/mock/users";
import { bikeTenants } from "@/lib/partners/rules";
import { useBikeScope } from "@/lib/partners/scope";

export interface TenantOption {
  id: string;
  label: string;
}

/**
 * Tenants a user can belong to: Zeno itself, plus every partner. Zeno isn't in
 * the partners store (it isn't a partner), so it's prepended here rather than
 * seeded into partner data that other screens read.
 */
export function useTenantOptions({ includeInactive = true }: { includeInactive?: boolean } = {}): TenantOption[] {
  const partners = usePartnersStore((s) => s.partners);
  return [
    { id: INTERNAL_TENANT, label: "Zeno (internal)" },
    ...partners
      .filter((p) => includeInactive || p.status === "active")
      .map((p) => ({ id: p.id, label: p.status === "active" ? p.name : `${p.name} (inactive)` })),
  ];
}

/**
 * Bike tenants ("fleet/greenwheels", "retail/watu", …) for every tenant list in
 * the Portal: Vehicle Tracking and Scanner Provisioning filters, and the tenant
 * a bike is assigned to. Adding a partner adds its tenant everywhere at once.
 * Partner users get their own tenant only.
 */
export function useBikeTenantOptions({ includeInactive }: { includeInactive: boolean }): string[] {
  const partners = usePartnersStore((s) => s.partners);
  const scope = useBikeScope();
  const all = bikeTenants(partners, { includeInactive });
  // A partner user only ever works with their own tenant.
  return scope ? all.filter(scope.allows) : all;
}

/** Resolve a tenant id to its display label, falling back to the raw id. */
export function tenantLabel(options: TenantOption[], id: string | undefined): string {
  if (!id) return "–";
  return options.find((o) => o.id === id)?.label ?? id;
}
