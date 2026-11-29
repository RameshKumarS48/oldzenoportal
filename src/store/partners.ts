import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AllowedEmail, Partner, PartnerInput, PartnerRole } from "@/lib/partners/types";
import { normDomain, normEmail } from "@/lib/partners/rules";
import { PARTNER_SEED } from "@/lib/partners/seed";

export type { Partner, PartnerKind, PartnerApp, PartnerRole, PartnerStatus, AllowedEmail, PartnerInput } from "@/lib/partners/types";

const today = () => new Date().toISOString().slice(0, 10);

interface PartnersState {
  partners: Partner[];
  /** Returns the new partner's id. */
  addPartner: (input: PartnerInput, by: string) => string;
  /** The tenant key never changes once saved: bikes and users point at it. */
  updatePartner: (id: string, patch: Partial<Omit<Partner, "id" | "tenantKey" | "createdAt" | "createdBy">>) => void;
  addEmail: (id: string, email: string, role: PartnerRole, by: string) => void;
  updateEmailRole: (id: string, email: string, role: PartnerRole) => void;
  removeEmail: (id: string, email: string) => void;
}

const tidy = (input: PartnerInput): PartnerInput => ({
  ...input,
  name: input.name.trim(),
  emailDomain: normDomain(input.emailDomain),
  adminEmail: normEmail(input.adminEmail),
  tenantKey: input.tenantKey.trim(),
  extraEmails: input.extraEmails.map((e) => ({ ...e, email: normEmail(e.email) })),
  promo: input.promo.enabled ? input.promo : { enabled: false, amount: 0, referralBonus: 0 },
});

export const usePartnersStore = create<PartnersState>()(
  persist(
    (set, get) => ({
      partners: PARTNER_SEED,

      addPartner: (input, by) => {
        const clean = tidy(input);
        let id = clean.tenantKey;
        while (get().partners.some((p) => p.id === id)) id = `${clean.tenantKey}_${Math.random().toString(36).slice(2, 5)}`;
        const partner: Partner = {
          ...clean,
          extraEmails: clean.extraEmails.map((e) => ({ ...e, addedAt: e.addedAt || today(), addedBy: e.addedBy || by })),
          id, createdAt: today(), createdBy: by,
        };
        set((s) => ({ partners: [...s.partners, partner] }));
        return id;
      },

      updatePartner: (id, patch) =>
        set((s) => ({
          partners: s.partners.map((p) => {
            if (p.id !== id) return p;
            const next = { ...p, ...patch };
            return {
              ...next,
              name: next.name.trim(),
              emailDomain: normDomain(next.emailDomain),
              adminEmail: normEmail(next.adminEmail),
              promo: next.promo.enabled ? next.promo : { enabled: false, amount: 0, referralBonus: 0 },
            };
          }),
        })),


      addEmail: (id, email, role, by) => {
        const entry: AllowedEmail = { email: normEmail(email), role, addedAt: today(), addedBy: by };
        set((s) => ({ partners: s.partners.map((p) => (p.id === id ? { ...p, extraEmails: [...p.extraEmails, entry] } : p)) }));
      },

      updateEmailRole: (id, email, role) =>
        set((s) => ({
          partners: s.partners.map((p) =>
            p.id === id ? { ...p, extraEmails: p.extraEmails.map((x) => (x.email === normEmail(email) ? { ...x, role } : x)) } : p
          ),
        })),

      removeEmail: (id, email) =>
        set((s) => ({
          partners: s.partners.map((p) => (p.id === id ? { ...p, extraEmails: p.extraEmails.filter((x) => x.email !== normEmail(email)) } : p)),
        })),
    }),
    {
      name: "zeno-partners",
      // v1 was the old Zeno dashboard shape (vehicles assigned at onboarding). Start fresh from the seed.
      // v3 added the country (earlier partners are in Kenya) and dropped the stored
      // status: Active / Inactive now follows whether the partner has any bikes.
      version: 3,
      migrate: (persisted, version) => {
        if (version < 2) return { partners: PARTNER_SEED };
        type Stored = Partner & { status?: string };
        const old: Stored[] = (persisted as { partners?: Stored[] } | undefined)?.partners ?? PARTNER_SEED;
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        return { partners: old.map(({ status, ...p }) => ({ ...p, country: p.country ?? "KE" })) };
      },
    }
  )
);
