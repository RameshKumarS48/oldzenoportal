"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUsersStore } from "@/store/users";
import { usePartnersStore } from "@/store/partners";
import { checkEmail, fmtMoney, namedEmails, outsideDomain } from "@/lib/partners/rules";
import { COUNTRY_LIST, type CountryCode } from "@/lib/pricing/country";
import { APP_LABELS, KIND_LABELS, PARTNER_ROLE_LABELS } from "@/lib/partners/types";
import type { Partner, PartnerApp, PartnerKind, PartnerRole, PartnerStatus } from "@/lib/partners/types";
import { isPartnerRole } from "@/lib/mock/users";

export const inputCls = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-[#003B49] focus:outline-none focus:ring-2 focus:ring-[#003B49]/20 disabled:bg-slate-50 disabled:text-slate-500";
export const labelCls = "mb-1 block text-xs font-semibold text-slate-600";
export const errCls = "mt-1 text-[11px] text-red-600";
export const hintCls = "mt-1 text-[11px] text-slate-400";

export function KindBadge({ kind }: { kind: PartnerKind }) {
  return (
    <span className={cn(
      "inline-flex rounded px-2 py-0.5 text-[11px] font-semibold",
      kind === "fleet" ? "bg-sky-50 text-sky-700" : "bg-violet-50 text-violet-700",
    )}>
      {KIND_LABELS[kind]}
    </span>
  );
}

/** `short` drops "app" from "Scanner app" where space is tight (the Partners table). */
export function AppChips({ apps, short }: { apps: PartnerApp[]; short?: boolean }) {
  return (
    <div className="flex gap-1 whitespace-nowrap">
      {(["portal", "scanner"] as PartnerApp[]).filter((a) => apps.includes(a)).map((a) => (
        <span key={a} title={APP_LABELS[a]} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600">{short && a === "scanner" ? "Scanner" : APP_LABELS[a]}</span>
      ))}
    </div>
  );
}

/** Active while the partner has at least one bike, Inactive while it has none. */
export function StatusBadge({ status }: { status: PartnerStatus }) {
  return (
    <span className={cn(
      "inline-flex rounded px-2 py-0.5 text-[11px] font-semibold",
      status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500",
    )}>
      {status === "active" ? "Active" : "Inactive"}
    </span>
  );
}

/** A promo figure for a table cell: "Off" when promo points don't apply, "–" for a zero amount. */
export function promoCell(p: Pick<Partner, "promo" | "country">, key: "amount" | "referralBonus") {
  if (!p.promo.enabled) return "Off";
  return p.promo[key] > 0 ? fmtMoney(p.promo[key], p.country) : "–";
}

export function CountrySelect({ id, value, onChange }: { id?: string; value: CountryCode; onChange: (c: CountryCode) => void }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as CountryCode)} className={inputCls}>
      {COUNTRY_LIST.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  );
}

export function RoleSelect({ value, onChange, disabled, id }: { value: PartnerRole; onChange: (r: PartnerRole) => void; disabled?: boolean; id?: string }) {
  return (
    <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as PartnerRole)} className={cn(inputCls, "w-28")}>
      {(["partner_super_admin", "partner_user"] as PartnerRole[]).map((r) => <option key={r} value={r}>{PARTNER_ROLE_LABELS[r]}</option>)}
    </select>
  );
}

/** Zeno staff emails: these can never be added to a partner. */
export function useInternalEmails(): string[] {
  const users = useUsersStore((s) => s.users);
  return users.filter((u) => !isPartnerRole(u.role)).map((u) => u.email.toLowerCase());
}

/** Editable rows of extra emails (address + Admin/Viewer), used by the add form. */
export function ExtraEmailRows({
  rows, domain, errors, onChange,
}: {
  rows: { email: string; role: PartnerRole }[];
  domain: string;
  errors?: Record<number, string>;
  onChange: (rows: { email: string; role: PartnerRole }[]) => void;
}) {
  const update = (i: number, patch: Partial<{ email: string; role: PartnerRole }>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i}>
          <div className="flex items-start gap-2">
            <input
              aria-label={`Extra email ${i + 1}`}
              value={r.email}
              onChange={(e) => update(i, { email: e.target.value })}
              placeholder="name@gmail.com"
              className={cn(inputCls, "flex-1", errors?.[i] && "border-red-300")}
            />
            <RoleSelect value={r.role} onChange={(role) => update(i, { role })} />
            <button type="button" aria-label={`Remove extra email ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {errors?.[i] ? <p className={errCls}>{errors[i]}</p> : outsideDomain(r.email, domain) && <p className={hintCls}>Outside {domain}. Only this exact address gets in.</p>}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { email: "", role: "partner_user" }])} className="inline-flex items-center gap-1.5 text-xs font-semibold text-zeno-teal hover:underline">
        <Plus className="h-3.5 w-3.5" /> Add another email
      </button>
    </div>
  );
}

/** Allow one more email (any domain, Gmail included) for an existing partner. */
export function AddEmailModal({ partner, by, onClose }: { partner: Partner | null; by: string; onClose: () => void }) {
  const partners = usePartnersStore((s) => s.partners);
  const addEmail = usePartnersStore((s) => s.addEmail);
  const addUser = useUsersStore((s) => s.addUser);
  const users = useUsersStore((s) => s.users);
  const internalEmails = useInternalEmails();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PartnerRole>("partner_user");
  const [tried, setTried] = useState(false);

  if (!partner) return null;
  const error = checkEmail(email, { partners, selfId: partner.id, ownEmails: namedEmails(partner), internalEmails });

  const close = () => { setEmail(""); setRole("partner_user"); setTried(false); onClose(); };
  const save = () => {
    setTried(true);
    if (error) return;
    const e = email.trim().toLowerCase();
    addEmail(partner.id, e, role, by);
    // Give them an account straight away so they show in User Management.
    if (partner.apps.includes("portal") && !users.some((u) => u.email.toLowerCase() === e)) {
      addUser({ name: e.split("@")[0], email: e, role, partnerId: partner.id });
    }
    close();
  };

  return (
    <Modal open onClose={close} title={`Allow an email for ${partner.name}`}>
      <form noValidate onSubmit={(ev) => { ev.preventDefault(); save(); }} className="space-y-4">
        <p className="text-xs text-slate-500">
          Anyone @{partner.emailDomain} can already sign in. Add an address here when someone outside that domain, such as a Gmail user, needs access.
        </p>
        <div>
          <label htmlFor="add-email" className={labelCls}>Email</label>
          <input id="add-email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" className={cn(inputCls, tried && error && "border-red-300")} />
          {tried && error && <p className={errCls}>{error}</p>}
        </div>
        <div>
          <label htmlFor="add-email-role" className={labelCls}>Access</label>
          <RoleSelect id="add-email-role" value={role} onChange={setRole} />
          <p className={hintCls}>Admin can change things for {partner.name}; Viewer can only look.</p>
        </div>
        {!partner.apps.includes("portal") && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{partner.name} doesn&apos;t have Portal access yet, so this email is used for the Scanner app only.</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary">Allow email</Button>
        </div>
      </form>
    </Modal>
  );
}
