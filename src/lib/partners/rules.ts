/**
 * Every rule the Partners tab enforces, as pure functions so the form, the
 * detail page, sign-in and `scripts/check-partner-rules.ts` all agree.
 */

import { FIXED_BIKE_TENANTS, tenantOf } from "./types";
import { COUNTRIES, type CountryCode } from "@/lib/pricing/country";
import type { Partner, PartnerApp, PartnerInput, PartnerKind, PartnerPromo, PartnerRole, PartnerStatus } from "./types";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const TENANT_KEY_RE = /^[a-z0-9_]+$/;
/** The most a promo amount or referral bonus can be, per country (about the same value in each currency). */
export const PROMO_MAX: Record<CountryCode, number> = { KE: 100_000, UG: 3_000_000 };

/** "KES 2,000" / "UGX 50,000" */
export const fmtMoney = (n: number, country: CountryCode) => `${COUNTRIES[country].currency} ${n.toLocaleString("en-KE")}`;

/** Free mail providers: fine for a one-off extra email, never as a partner's whole domain. */
const PUBLIC_DOMAINS = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "zoho.com",
  "gmx.com", "mail.com", "yandex.com",
];
const ZENO_DOMAINS = ["zeno.earth", "zenomoto.com"];

export const normEmail = (e: string) => e.trim().toLowerCase();
export const domainOf = (email: string) => normEmail(email).split("@")[1] ?? "";

/** Tidies what people paste: "https://www.Greenwheels.africa/" or "@greenwheels.africa" → "greenwheels.africa". */
export function normDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/^@/, "").replace(/\/.*$/, "");
}

/** "Green Wheels Ltd." → "green_wheels_ltd" */
export function suggestTenantKey(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

export function isPublicDomain(domain: string): boolean {
  return PUBLIC_DOMAINS.includes(domain) || /^yahoo\./.test(domain) || /^ymail\./.test(domain);
}

const others = (partners: Partner[], selfId?: string) => partners.filter((p) => p.id !== selfId);

/** Every email a partner allows by name (admin + extras). */
export const namedEmails = (p: Pick<Partner, "adminEmail" | "extraEmails">) => [normEmail(p.adminEmail), ...p.extraEmails.map((e) => normEmail(e.email))];

// ── Single fields ────────────────────────────────────────────────────────────

export function checkName(name: string, partners: Partner[], selfId?: string): string | null {
  const n = name.trim();
  if (!n) return "Enter the partner's name.";
  if (n.length < 2 || n.length > 60) return "Use 2 to 60 characters.";
  if (others(partners, selfId).some((p) => p.name.trim().toLowerCase() === n.toLowerCase())) return `There's already a partner called ${n}.`;
  return null;
}

export function checkKind(kind: string): string | null {
  return kind === "fleet" || kind === "retail" ? null : "Choose Fleet or Retail.";
}

export function checkDomain(raw: string, partners: Partner[], selfId?: string): string | null {
  const d = normDomain(raw);
  if (!d) return "Enter the email domain to whitelist.";
  if (!DOMAIN_RE.test(d)) return "Enter a domain like greenwheels.africa (no @ or https).";
  if (isPublicDomain(d)) return `${d} is a public email provider. Whitelist the partner's own domain, then add single addresses under Extra emails.`;
  if (ZENO_DOMAINS.includes(d)) return "That's a Zeno domain. Zeno staff are added in User Management.";
  const owner = others(partners, selfId).find((p) => p.emailDomain === d);
  if (owner) return `${d} already belongs to ${owner.name}.`;
  return null;
}

export function checkTenantKey(key: string, kind: PartnerKind | "", partners: Partner[], selfId?: string): string | null {
  const k = key.trim();
  if (!k) return "Enter a tenant key.";
  if (!TENANT_KEY_RE.test(k)) return "Use lowercase letters, numbers and _ only.";
  if (k.length > 40) return "Keep it to 40 characters.";
  const owner = others(partners, selfId).find((p) => p.tenantKey === k);
  if (owner) return `${owner.name} already uses this tenant key.`;
  if (kind && (FIXED_BIKE_TENANTS as readonly string[]).includes(`${kind}/${k}`)) return `${kind}/${k} is one of Zeno's own tenants.`;
  return null;
}

/**
 * An email allowed for one partner. `internalEmails` are Zeno staff, who can't
 * be partner users. `ownEmails` are the other emails on this same partner.
 */
export function checkEmail(
  raw: string,
  { partners, selfId, ownEmails, internalEmails }: { partners: Partner[]; selfId?: string; ownEmails: string[]; internalEmails: string[] },
): string | null {
  const e = normEmail(raw);
  if (!e) return "Enter an email address.";
  if (!EMAIL_RE.test(e)) return "Enter a valid email address.";
  if (ZENO_DOMAINS.includes(domainOf(e)) || internalEmails.includes(e)) return "That's a Zeno staff email. Zeno staff are added in User Management.";
  if (ownEmails.includes(e)) return "This email is already on the list.";
  const owner = others(partners, selfId).find((p) => namedEmails(p).includes(e));
  if (owner) return `This email is already allowed for ${owner.name}.`;
  return null;
}

export function checkApps(apps: PartnerApp[]): string | null {
  return apps.length ? null : "Choose at least one app.";
}

export function checkCountry(country: string): string | null {
  return country in COUNTRIES ? null : "Choose the country.";
}

export function checkPromo(promo: PartnerPromo, country: CountryCode): { amount?: string; referralBonus?: string; promo?: string } {
  if (!promo.enabled) return {};
  const out: { amount?: string; referralBonus?: string; promo?: string } = {};
  const max = PROMO_MAX[country] ?? PROMO_MAX.KE;
  const bad = (n: number) => !Number.isInteger(n) || n < 0 || n > max;
  const msg = `Enter a whole number from 0 to ${max.toLocaleString("en-KE")}.`;
  if (bad(promo.amount)) out.amount = msg;
  if (bad(promo.referralBonus)) out.referralBonus = msg;
  if (!out.amount && !out.referralBonus && promo.amount === 0 && promo.referralBonus === 0) out.promo = "Set an amount above 0, or turn promo points off.";
  return out;
}

/** Is the email outside the partner's domain? Allowed, but the form notes it. */
export const outsideDomain = (email: string, domain: string) => !!domain && EMAIL_RE.test(normEmail(email)) && domainOf(email) !== normDomain(domain);

// ── Whole partner ────────────────────────────────────────────────────────────

export type PartnerErrors = Partial<Record<
  "name" | "kind" | "country" | "emailDomain" | "tenantKey" | "adminEmail" | "apps" | "amount" | "referralBonus" | "promo",
  string
>> & { extraEmails?: Record<number, string> };

export function validatePartner(input: PartnerInput, partners: Partner[], internalEmails: string[], selfId?: string): PartnerErrors {
  const errors: PartnerErrors = {};
  const set = (k: keyof Omit<PartnerErrors, "extraEmails">, v: string | null) => { if (v) errors[k] = v; };
  set("name", checkName(input.name, partners, selfId));
  set("kind", checkKind(input.kind));
  set("country", checkCountry(input.country));
  set("emailDomain", checkDomain(input.emailDomain, partners, selfId));
  set("tenantKey", checkTenantKey(input.tenantKey, input.kind, partners, selfId));
  set("adminEmail", checkEmail(input.adminEmail, { partners, selfId, ownEmails: [], internalEmails }));
  set("apps", checkApps(input.apps));
  Object.assign(errors, checkPromo(input.promo, input.country));
  input.extraEmails.forEach((x, i) => {
    const before = [normEmail(input.adminEmail), ...input.extraEmails.slice(0, i).map((e) => normEmail(e.email))];
    const err = checkEmail(x.email, { partners, selfId, ownEmails: before, internalEmails });
    if (err) (errors.extraEmails ??= {})[i] = err;
  });
  return errors;
}

export const hasErrors = (e: PartnerErrors) => Object.keys(e).some((k) => k !== "extraEmails") || Object.keys(e.extraEmails ?? {}).length > 0;

// ── Sign-in ──────────────────────────────────────────────────────────────────

export type PartnerAccess =
  | { ok: true; partner: Partner; role: PartnerRole; via: "admin" | "extra" | "domain" }
  | { ok: false; partner: Partner; error: string }
  | null;

export const NO_PORTAL_ACCESS = "Your organisation doesn't have Portal access. Contact Zeno.";

/**
 * Which partner lets this email into the Portal, and as what. The most specific
 * rule wins: the admin email, then an extra email, then the domain. Null when no
 * partner knows the email at all.
 */
export function resolvePartnerAccess(email: string, partners: Partner[]): PartnerAccess {
  const e = normEmail(email);
  let match: { partner: Partner; role: PartnerRole; via: "admin" | "extra" | "domain" } | null = null;
  for (const p of partners) {
    if (normEmail(p.adminEmail) === e) { match = { partner: p, role: "partner_super_admin", via: "admin" }; break; }
  }
  if (!match) {
    for (const p of partners) {
      const x = p.extraEmails.find((x) => normEmail(x.email) === e);
      if (x) { match = { partner: p, role: x.role, via: "extra" }; break; }
    }
  }
  if (!match) {
    const p = partners.find((p) => p.emailDomain === domainOf(e));
    if (p) match = { partner: p, role: p.defaultDomainRole, via: "domain" };
  }
  if (!match) return null;
  if (!portalOpen(match.partner)) return { ok: false, partner: match.partner, error: NO_PORTAL_ACCESS };
  return { ok: true, ...match };
}

/** Can this partner's people use the Portal? Only the apps decide; a partner with no bikes yet can still sign in. */
export const portalOpen = (p: Partner) => p.apps.includes("portal");

export const roleFor = (p: Partner, email: string): PartnerRole | null => {
  const e = normEmail(email);
  if (normEmail(p.adminEmail) === e) return "partner_super_admin";
  return p.extraEmails.find((x) => normEmail(x.email) === e)?.role ?? null;
};

export { tenantOf };

// ── Tenants ──────────────────────────────────────────────────────────────────

/**
 * Every bike tenant, partners first then Zeno's own. Every partner is listed,
 * with or without bikes: a new partner needs its tenant to get its first bike.
 */
export function bikeTenants(partners: Partner[]): string[] {
  const fromPartners = partners.map(tenantOf);
  return [...new Set([...fromPartners.sort(), ...FIXED_BIKE_TENANTS])];
}

/** The partner behind a bike tenant ("fleet/greenwheels" → Greenwheels). `wholesale/x` is treated as fleet. */
export function partnerForTenant(tenant: string, partners: Partner[]): Partner | undefined {
  const [prefix, key] = tenant.split("/");
  if (!key) return undefined;
  return partners.find((p) => p.tenantKey === key && (p.kind === prefix || (prefix === "wholesale" && p.kind === "fleet")));
}

/** Is this bike tenant the partner's? `wholesale/x` counts as fleet. */
export function tenantMatches(tenant: string, p: Pick<Partner, "kind" | "tenantKey">): boolean {
  const [prefix, key] = tenant.split("/");
  return key === p.tenantKey && (prefix === p.kind || (prefix === "wholesale" && p.kind === "fleet"));
}

/** Bikes and distinct customers on a partner's tenant. */
export function partnerStats(p: Partner, vehicles: { tenant: string; customerPhone: string }[]): { bikes: number; customers: number } {
  const mine = vehicles.filter((v) => tenantMatches(v.tenant, p));
  return { bikes: mine.length, customers: new Set(mine.map((v) => v.customerPhone.trim()).filter(Boolean)).size };
}

/** Active while at least one bike is assigned to the partner; Inactive while none is. */
export const partnerStatus = (stats: { bikes: number }): PartnerStatus => (stats.bikes > 0 ? "active" : "inactive");

/**
 * A partner can never have more customers than bikes: every customer rides at
 * least one of the partner's bikes (one customer may have several). Counted
 * from the bikes today this always holds; the check guards the numbers once
 * they come from the backend, and the Portal flags any partner that breaks it.
 */
export function checkCounts(stats: { bikes: number; customers: number }): string | null {
  return stats.customers > stats.bikes ? `${stats.customers} customers but only ${stats.bikes} bikes. Every customer needs a bike, so check the bike assignments.` : null;
}
