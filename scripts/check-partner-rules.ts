/**
 * Checks the Partners tab's rules, one case per rule.
 * Run: npx tsx scripts/check-partner-rules.ts  (exits 1 on any failure)
 */
import { PARTNER_SEED } from "../src/lib/partners/seed";
import {
  bikeTenants, checkApps, checkCounts, checkCountry, checkDomain, checkEmail, checkName, checkPromo, checkTenantKey, hasErrors, partnerStatus,
  normDomain, partnerForTenant, partnerStats, tenantMatches, resolvePartnerAccess, suggestTenantKey, validatePartner,
} from "../src/lib/partners/rules";
import { FIXED_BIKE_TENANTS, tenantOf, type Partner, type PartnerInput } from "../src/lib/partners/types";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };
const P = PARTNER_SEED;
const internal = ["willie@zeno.earth", "admin@zenomoto.com"];
const ctx = (over: Partial<Parameters<typeof checkEmail>[1]> = {}) => ({ partners: P, ownEmails: [], internalEmails: internal, ...over });

const good: PartnerInput = {
  name: "Test Wheels", kind: "fleet", country: "KE", emailDomain: "testwheels.africa", defaultDomainRole: "partner_user",
  adminEmail: "boss@testwheels.africa", extraEmails: [{ email: "rider.ops@gmail.com", role: "partner_user", addedAt: "", addedBy: "" }],
  apps: ["portal"], promo: { enabled: true, amount: 2000, referralBonus: 1000 }, tenantKey: "testwheels",
};

// Seed is consistent.
check("seed passes its own rules", P.every((p) => !hasErrors(validatePartner(p, P, internal, p.id))));
check("seed ids are unique", new Set(P.map((p) => p.id)).size === P.length);
check("seed tenants are unique", new Set(P.map(tenantOf)).size === P.length);

// Whole partner.
check("valid partner has no errors", !hasErrors(validatePartner(good, P, internal)));

// Name.
check("name required", !!checkName("  ", P));
check("name too short", !!checkName("A", P));
check("name too long", !!checkName("x".repeat(61), P));
check("duplicate name, any case", !!checkName("greenwheels", P));
check("own name allowed when editing", !checkName("Greenwheels", P, "gw"));

// Domain.
check("domain required", !!checkDomain("", P));
check("domain tidied from a URL", normDomain("https://www.TestWheels.africa/about") === "testwheels.africa");
check("domain tidied from @", normDomain("@testwheels.africa") === "testwheels.africa");
check("domain must look like a domain", !!checkDomain("testwheels", P));
check("gmail can't be a partner domain", !!checkDomain("gmail.com", P));
check("yahoo.co.ke can't be a partner domain", !!checkDomain("yahoo.co.ke", P));
check("zeno domain refused", !!checkDomain("zeno.earth", P));
check("domain taken by another partner", !!checkDomain("watu.co.ke", P));
check("own domain allowed when editing", !checkDomain("watu.co.ke", P, "watu"));

// Tenant key.
check("tenant key suggested from name", suggestTenantKey("Green Wheels Ltd.") === "green_wheels_ltd");
check("tenant key required", !!checkTenantKey("", "fleet", P));
check("tenant key format", !!checkTenantKey("Test-Wheels", "fleet", P));
check("tenant key taken", !!checkTenantKey("watu", "fleet", P));
check("tenant key can't be a Zeno tenant", !!checkTenantKey("cash", "retail", P));

// Emails.
check("email required", !!checkEmail("", ctx()));
check("email format", !!checkEmail("not-an-email", ctx()));
check("gmail allowed as extra", !checkEmail("someone@gmail.com", ctx()));
check("zeno staff email refused", !!checkEmail("willie@zeno.earth", ctx()));
check("zeno domain refused even if not a user", !!checkEmail("new@zeno.earth", ctx()));
check("duplicate within partner refused", !!checkEmail("A@b.com", ctx({ ownEmails: ["a@b.com"] })));
check("email on another partner refused", !!checkEmail("greenwheels.dispatch@gmail.com", ctx()));
check("admin of another partner refused", !!checkEmail("james@watu.co.ke", ctx()));
check("form flags a duplicate extra", !!validatePartner({ ...good, extraEmails: [...good.extraEmails, { email: "RIDER.OPS@gmail.com", role: "partner_user", addedAt: "", addedBy: "" }] }, P, internal).extraEmails?.[1]);
check("form flags extra equal to admin", !!validatePartner({ ...good, extraEmails: [{ email: good.adminEmail, role: "partner_user", addedAt: "", addedBy: "" }] }, P, internal).extraEmails?.[0]);

// Apps.
check("at least one app", !!checkApps([]));
check("scanner only is fine", !checkApps(["scanner"]));

// Promo.
check("promo off needs nothing", Object.keys(checkPromo({ enabled: false, amount: -5, referralBonus: 0 }, "KE")).length === 0);
check("promo negative refused", !!checkPromo({ enabled: true, amount: -1, referralBonus: 0 }, "KE").amount);
check("promo decimal refused", !!checkPromo({ enabled: true, amount: 10.5, referralBonus: 0 }, "KE").amount);
check("promo over KES max refused", !!checkPromo({ enabled: true, amount: 100_001, referralBonus: 0 }, "KE").amount);
check("same amount fine in UGX", !checkPromo({ enabled: true, amount: 100_001, referralBonus: 0 }, "UG").amount);
check("promo over UGX max refused", !!checkPromo({ enabled: true, amount: 3_000_001, referralBonus: 0 }, "UG").amount);
check("promo both zero refused", !!checkPromo({ enabled: true, amount: 0, referralBonus: 0 }, "KE").promo);
check("promo referral only is fine", Object.keys(checkPromo({ enabled: true, amount: 0, referralBonus: 500 }, "KE")).length === 0);

// Country.
check("country required", !!checkCountry(""));
check("unknown country refused", !!checkCountry("TZ"));
check("Kenya and Uganda accepted", !checkCountry("KE") && !checkCountry("UG"));
check("form flags a missing country", !!validatePartner({ ...good, country: "" as "KE" }, P, internal).country);

// Sign-in.
const withTest: Partner[] = [...P, { ...good, id: "testwheels", createdAt: "", createdBy: "" }];
const r = (e: string, ps = withTest) => resolvePartnerAccess(e, ps);
check("admin email → Admin", (() => { const a = r("BOSS@testwheels.africa"); return !!a && a.ok && a.role === "partner_super_admin" && a.via === "admin"; })());
check("domain → default role", (() => { const a = r("anyone@testwheels.africa"); return !!a && a.ok && a.role === "partner_user" && a.via === "domain"; })());
check("gmail extra → its role", (() => { const a = r("rider.ops@gmail.com"); return !!a && a.ok && a.via === "extra"; })());
check("extra beats domain", (() => { const a = r("lilian.w@watu.co.ke"); return !!a && a.ok && a.role === "partner_super_admin" && a.via === "extra"; })());
check("unknown gmail → null", r("stranger@gmail.com") === null);
check("partner with no bikes can still sign in", (() => { const a = r("anyone@testwheels.africa"); return !!a && a.ok; })());
check("scanner-only partner refused for Portal", (() => { const a = r("fleet@fortuneauto.ke"); return !!a && !a.ok; })());

// Tenants.
check("new partner (no bikes yet) tenant listed", bikeTenants(withTest).includes("fleet/testwheels"));
check("fixed tenants always listed", FIXED_BIKE_TENANTS.every((t) => bikeTenants([]).includes(t)));
check("tenant → partner", partnerForTenant("fleet/greenwheels", P)?.id === "gw");
check("wholesale counts as fleet", partnerForTenant("wholesale/mkopa", P)?.id === "mkopa");
check("kind must match tenant prefix", partnerForTenant("retail/greenwheels", P) === undefined);

// Bike scope: a partner sees only its own tenant.
const watu = P.find((p) => p.id === "watu")!;
const mkopa = P.find((p) => p.id === "mkopa")!;
check("own tenant visible", tenantMatches("retail/watu", watu));
check("other partner's tenant hidden", !tenantMatches("fleet/greenwheels", watu));
check("same key, other kind hidden", !tenantMatches("fleet/watu", watu));
check("untenanted bike hidden", !tenantMatches("", watu));
check("Zeno's own tenant hidden", !tenantMatches("retail/cash", watu));
check("wholesale counts for a fleet partner", tenantMatches("wholesale/mkopa", mkopa));

// Stats.
const s = partnerStats(P[0], [
  { tenant: "fleet/greenwheels", customerPhone: "1" }, { tenant: "fleet/greenwheels", customerPhone: "1" },
  { tenant: "fleet/greenwheels", customerPhone: "" }, { tenant: "retail/watu", customerPhone: "2" },
]);
check("bikes counted by tenant", s.bikes === 3);
check("customers are distinct, blanks skipped", s.customers === 1);

// Status follows bikes; customers never outnumber bikes.
check("no bikes → Inactive", partnerStatus({ bikes: 0 }) === "inactive");
check("one bike → Active", partnerStatus({ bikes: 1 }) === "active");
check("more customers than bikes flagged", !!checkCounts({ bikes: 2, customers: 3 }));
check("equal counts fine", !checkCounts({ bikes: 3, customers: 3 }));
check("more bikes than customers fine", !checkCounts({ bikes: 4, customers: 1 }));

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("✓ all partner rules pass");
