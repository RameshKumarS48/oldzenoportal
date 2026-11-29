import type { Partner } from "./types";

/**
 * Seed partners, one per partner tenant in Vehicle Tracking (`fleet/greenwheels`,
 * `retail/watu`, …). Ids stay the ones users and customers already point at
 * (`gw`, `watu`, `mkopa`, `4g`). Domains match the seeded partner users' emails.
 */
export const PARTNER_SEED: Partner[] = [
  {
    id: "gw", name: "Greenwheels", kind: "fleet", tenantKey: "greenwheels",
    emailDomain: "gw.co.ke", defaultDomainRole: "partner_user", adminEmail: "esther.n@gw.co.ke",
    extraEmails: [{ email: "greenwheels.dispatch@gmail.com", role: "partner_user", addedAt: "2026-08-02", addedBy: "Willie Omondi" }],
    apps: ["portal", "scanner"], promo: { enabled: false, amount: 0, referralBonus: 0 },
    status: "active", createdAt: "2025-06-01", createdBy: "Ramesh Kumar",
  },
  {
    id: "mkopa", name: "M-KOPA", kind: "fleet", tenantKey: "mkopa",
    emailDomain: "m-kopa.com", defaultDomainRole: "partner_user", adminEmail: "susan.w@m-kopa.com",
    extraEmails: [], apps: ["portal", "scanner"], promo: { enabled: true, amount: 2000, referralBonus: 1000 },
    status: "active", createdAt: "2025-05-15", createdBy: "Ramesh Kumar",
  },
  {
    id: "watu", name: "Watu Credit", kind: "retail", tenantKey: "watu",
    emailDomain: "watu.co.ke", defaultDomainRole: "partner_user", adminEmail: "james@watu.co.ke",
    extraEmails: [{ email: "lilian.w@watu.co.ke", role: "partner_super_admin", addedAt: "2026-07-03", addedBy: "Brian Mwangi" }],
    apps: ["portal", "scanner"], promo: { enabled: true, amount: 3000, referralBonus: 1000 },
    status: "active", createdAt: "2025-04-01", createdBy: "Ramesh Kumar",
  },
  {
    id: "4g", name: "4G Capital", kind: "retail", tenantKey: "4g",
    emailDomain: "4gcapital.com", defaultDomainRole: "partner_user", adminEmail: "fleet@4gcapital.com",
    extraEmails: [], apps: ["portal"], promo: { enabled: false, amount: 0, referralBonus: 0 },
    status: "active", createdAt: "2025-07-01", createdBy: "Willie Omondi",
  },
  {
    id: "fortune", name: "Fortune Auto", kind: "retail", tenantKey: "fortune",
    emailDomain: "fortuneauto.ke", defaultDomainRole: "partner_user", adminEmail: "fleet@fortuneauto.ke",
    extraEmails: [], apps: ["scanner"], promo: { enabled: false, amount: 0, referralBonus: 0 },
    status: "active", createdAt: "2026-03-10", createdBy: "Willie Omondi",
  },
  {
    id: "tugende", name: "Tugende", kind: "retail", tenantKey: "tugende",
    emailDomain: "tugende.com", defaultDomainRole: "partner_user", adminEmail: "ops@tugende.com",
    extraEmails: [], apps: ["portal", "scanner"], promo: { enabled: true, amount: 2000, referralBonus: 500 },
    status: "active", createdAt: "2026-04-22", createdBy: "Brian Mwangi",
  },
  {
    id: "tireproz", name: "Tireproz", kind: "retail", tenantKey: "tireproz",
    emailDomain: "tireproz.co.ke", defaultDomainRole: "partner_user", adminEmail: "sales@tireproz.co.ke",
    extraEmails: [], apps: ["scanner"], promo: { enabled: false, amount: 0, referralBonus: 0 },
    status: "active", createdAt: "2026-05-30", createdBy: "Brian Mwangi",
  },
];
