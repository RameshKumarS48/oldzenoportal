import type { CountryCode } from "@/lib/pricing/country";

/**
 * A Zeno partner, as the Partners tab records it. This record is what replaces
 * the backend permissions file engineering used to edit for every new partner:
 * who the partner is, which emails may sign in for it, which apps it gets and
 * whether promo points apply to its customers.
 */

/** Fleet partners hold the bikes and sell them on; retail partners finance bikes Zeno sells. */
export type PartnerKind = "fleet" | "retail";

/** The apps a partner's people can use. At least one. */
export type PartnerApp = "portal" | "scanner";

/** Partner-side roles: External Admin or External Viewer. */
export type PartnerRole = "partner_super_admin" | "partner_user";

/**
 * Never stored: a partner is Active while at least one bike is assigned to it
 * and Inactive while none is (see `partnerStatus`).
 */
export type PartnerStatus = "active" | "inactive";

/** One email allowed in on top of the domain rule, e.g. a Gmail address. */
export interface AllowedEmail {
  email: string;
  role: PartnerRole;
  addedAt: string;
  addedBy: string;
}

export interface PartnerPromo {
  enabled: boolean;
  /** Promo points a new customer of this partner gets, in the partner country's currency. */
  amount: number;
  /** Referral bonus for this partner's customers, in the same currency. */
  referralBonus: number;
}

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  /** Where the partner operates. Sets the currency of its promo points (Kenya KES, Uganda UGX). */
  country: CountryCode;
  /** Anyone with an email on this domain may sign in, with `defaultDomainRole`. */
  emailDomain: string;
  defaultDomainRole: PartnerRole;
  /** The main contact. Always External Admin. */
  adminEmail: string;
  extraEmails: AllowedEmail[];
  apps: PartnerApp[];
  promo: PartnerPromo;
  /** The bike tenant suffix, e.g. "greenwheels" in "fleet/greenwheels". Fixed once saved. */
  tenantKey: string;
  createdAt: string;
  createdBy: string;
}

/** What the add form collects; the store fills in the id and dates. */
export type PartnerInput = Omit<Partner, "id" | "createdAt" | "createdBy">;

export const KIND_LABELS: Record<PartnerKind, string> = { fleet: "Fleet", retail: "Retail" };
export const APP_LABELS: Record<PartnerApp, string> = { portal: "Portal", scanner: "Scanner app" };
export const PARTNER_ROLE_LABELS: Record<PartnerRole, string> = {
  partner_super_admin: "Admin",
  partner_user: "Viewer",
};

/** The bike tenant a partner's bikes carry, e.g. "fleet/greenwheels". */
export const tenantOf = (p: Pick<Partner, "kind" | "tenantKey">) => `${p.kind}/${p.tenantKey}`;

/**
 * Bike tenants that aren't partners: Zeno's own sales and internal bikes. They
 * stay in every tenant list next to the partners.
 */
export const FIXED_BIKE_TENANTS = [
  "retail/cash",
  "retail/safari_customer",
  "retail/zeno_captive",
  "zeno-internal/demo_bikes",
  "zeno-internal/pd_bikes",
  "zeno-internal/test_bike",
] as const;
