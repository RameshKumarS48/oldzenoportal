"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useAccess } from "@/lib/access";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useAuthStore } from "@/store/auth";
import { usePartnersStore } from "@/store/partners";
import { useUsersStore } from "@/store/users";
import { DEFAULT_PROMO_RULES } from "@/store/promo-rules";
import { fmtMoney, hasErrors, normDomain, outsideDomain, suggestTenantKey, validatePartner } from "@/lib/partners/rules";
import { COUNTRIES, DEFAULT_COUNTRY, type CountryCode } from "@/lib/pricing/country";
import type { PartnerErrors } from "@/lib/partners/rules";
import { APP_LABELS, KIND_LABELS, PARTNER_ROLE_LABELS } from "@/lib/partners/types";
import type { PartnerApp, PartnerInput, PartnerKind, PartnerRole } from "@/lib/partners/types";
import { CountrySelect, ExtraEmailRows, RoleSelect, errCls, hintCls, inputCls, labelCls, useInternalEmails } from "@/components/partners/bits";

type StepId = "partner" | "access" | "promo" | "review";
const STEPS: { id: StepId; title: string; hint: string; keys: (keyof PartnerErrors)[] }[] = [
  { id: "partner", title: "Partner", hint: "Who they are and which email domain to whitelist.", keys: ["name", "kind", "country", "emailDomain", "tenantKey"] },
  { id: "access", title: "Access", hint: "Which apps they get and who can sign in.", keys: ["apps", "adminEmail", "extraEmails"] },
  { id: "promo", title: "Promo points", hint: "Whether promo points apply to this partner's customers.", keys: ["promo", "amount", "referralBonus"] },
  { id: "review", title: "Review", hint: "Check everything, then add the partner.", keys: [] },
];

const KIND_HELP: Record<PartnerKind, string> = {
  fleet: "The bikes are handed to them and they sell or run them.",
  retail: "Zeno sells the bikes; they finance the customer.",
};

interface FormState {
  name: string;
  kind: PartnerKind | "";
  country: CountryCode;
  emailDomain: string;
  tenantKey: string;
  apps: PartnerApp[];
  adminEmail: string;
  extras: { email: string; role: PartnerRole }[];
  defaultDomainRole: PartnerRole;
  promoEnabled: boolean;
  amount: string;
  referralBonus: string;
}

const EMPTY: FormState = {
  name: "", kind: "", country: DEFAULT_COUNTRY, emailDomain: "", tenantKey: "",
  apps: ["portal"], adminEmail: "", extras: [], defaultDomainRole: "partner_user",
  promoEnabled: false,
  amount: String(DEFAULT_PROMO_RULES.partnerPromo),
  referralBonus: String(DEFAULT_PROMO_RULES.partnerReferralBonus),
};

/** Add a partner in four short steps. Bikes are not assigned here: they follow the partner's tenant. */
export default function AddPartnerPage() {
  return (
    <AccessGuard module="partners">
      <Topbar title="Add partner" />
      <AddPartner />
    </AccessGuard>
  );
}

function AddPartner() {
  const router = useRouter();
  const { canWrite } = useAccess();
  const me = useAuthStore((s) => s.user);
  const partners = usePartnersStore((s) => s.partners);
  const addPartner = usePartnersStore((s) => s.addPartner);
  const users = useUsersStore((s) => s.users);
  const addUser = useUsersStore((s) => s.addUser);
  const internalEmails = useInternalEmails();

  const [f, setF] = useState<FormState>(EMPTY);
  const [keyEdited, setKeyEdited] = useState(false);
  const [step, setStep] = useState(0);
  const [visited, setVisited] = useState<Set<number>>(new Set([0]));
  const [leaving, setLeaving] = useState(false);
  // A field shows its problem once you've left it, or left its step.
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (k: string) => setTouched((t) => new Set([...t, k]));

  const input: PartnerInput = useMemo(() => ({
    name: f.name,
    kind: (f.kind || "fleet") as PartnerKind,
    country: f.country,
    emailDomain: f.emailDomain,
    tenantKey: f.tenantKey,
    apps: f.apps,
    adminEmail: f.adminEmail,
    extraEmails: f.extras.map((x) => ({ email: x.email, role: x.role, addedAt: "", addedBy: "" })),
    defaultDomainRole: f.defaultDomainRole,
    promo: { enabled: f.promoEnabled, amount: Number(f.amount || 0), referralBonus: Number(f.referralBonus || 0) },
  }), [f]);

  const errors: PartnerErrors = useMemo(() => {
    const e = validatePartner(input, partners, internalEmails);
    if (!f.kind) e.kind = "Choose Fleet or Retail.";
    if (f.promoEnabled && (f.amount.trim() === "" || !/^\d+$/.test(f.amount.trim()))) e.amount = "Enter a whole number.";
    if (f.promoEnabled && (f.referralBonus.trim() === "" || !/^\d+$/.test(f.referralBonus.trim()))) e.referralBonus = "Enter a whole number.";
    return e;
  }, [input, partners, internalEmails, f.kind, f.promoEnabled, f.amount, f.referralBonus]);

  if (!canWrite("partners")) {
    return <main className="flex flex-1 items-center justify-center bg-zeno-bg text-sm text-slate-500">You can view partners but not add them.</main>;
  }

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const stepErrorCount = (i: number) => STEPS[i].keys.filter((k) => (k === "extraEmails" ? Object.keys(errors.extraEmails ?? {}).length : errors[k])).length;
  const leftStep = (i: number) => visited.has(i) && i !== step;
  const shown = (k: Exclude<keyof PartnerErrors, "extraEmails">) => {
    const i = STEPS.findIndex((s) => s.keys.includes(k));
    return leftStep(i) || touched.has(k) ? errors[k] : undefined;
  };
  const goTo = (i: number) => { setVisited((v) => new Set([...v, step, i])); setStep(i); };
  const dirty = JSON.stringify(f) !== JSON.stringify(EMPTY);
  const current = STEPS[step];

  const save = () => {
    if (hasErrors(errors)) return;
    const by = me?.name ?? "Zeno";
    const id = addPartner(input, by);
    if (input.apps.includes("portal")) {
      const named = [{ email: input.adminEmail, role: "partner_super_admin" as PartnerRole }, ...f.extras];
      for (const n of named) {
        const e = n.email.trim().toLowerCase();
        if (!users.some((u) => u.email.toLowerCase() === e)) addUser({ name: e.split("@")[0], email: e, role: n.role, partnerId: id });
      }
    }
    toast.success(`${input.name.trim()} added`, `Anyone @${normDomain(input.emailDomain)} can now sign in.`);
    router.push(`/partners/${id}`);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-zeno-bg">
      <nav aria-label="Form steps" className="shrink-0 border-b border-slate-200 bg-white px-5 py-3">
        <ol className="mx-auto flex max-w-3xl items-center gap-1 overflow-x-auto">
          {STEPS.map((s, i) => {
            const bad = stepErrorCount(i) > 0 && visited.has(i) && i !== step;
            const done = visited.has(i) && i !== step && !bad && s.id !== "review";
            return (
              <li key={s.id} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden className="h-px w-4 shrink-0 bg-slate-200 sm:w-6" />}
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={i === step ? "step" : undefined}
                  className={cn("flex shrink-0 items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium", i === step ? "bg-[#003B49] text-white" : "text-slate-600 hover:bg-slate-100")}
                >
                  <span className={cn("grid h-5 w-5 place-items-center rounded-full text-[11px] tabular-nums", i === step ? "bg-white/20" : bad ? "bg-red-100 text-red-700" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                    {bad ? "!" : done ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className="hidden md:inline">{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <form noValidate onSubmit={(e) => { e.preventDefault(); if (current.id === "review") save(); else goTo(step + 1); }} className="flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 overflow-auto p-5">
          <section className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-100 px-5 py-3">
              <p className="text-[11px] font-medium text-slate-400">Step {step + 1} of {STEPS.length}</p>
              <h2 className="text-base font-semibold text-slate-800">{current.title}</h2>
              <p className="text-xs text-slate-500">{current.hint}</p>
            </header>

            {current.id === "partner" && (
              <div className="grid gap-4 p-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="p-name" className={labelCls}>Partner name</label>
                  <input id="p-name" value={f.name} autoFocus placeholder="Green Wheels"
                    onChange={(e) => setF((s) => ({ ...s, name: e.target.value, tenantKey: keyEdited ? s.tenantKey : suggestTenantKey(e.target.value) }))}
                    onBlur={() => touch("name")} className={cn(inputCls, shown("name") && "border-red-300")} />
                  {shown("name") && <p className={errCls}>{shown("name")}</p>}
                </div>
                <fieldset className="sm:col-span-2">
                  <legend className={labelCls}>Type</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(["fleet", "retail"] as PartnerKind[]).map((k) => (
                      <label key={k} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3", f.kind === k ? "border-[#003B49] bg-[#003B49]/[0.04]" : "border-slate-200 hover:bg-slate-50")}>
                        <input type="radio" name="kind" checked={f.kind === k} onChange={() => set("kind", k)} className="mt-0.5" />
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">{KIND_LABELS[k]} partner</span>
                          <span className="block text-xs text-slate-500">{KIND_HELP[k]}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {shown("kind") && <p className={errCls}>{shown("kind")}</p>}
                </fieldset>
                <div>
                  <label htmlFor="p-country" className={labelCls}>Country</label>
                  <CountrySelect id="p-country" value={f.country} onChange={(c) => set("country", c)} />
                  <p className={hintCls}>Promo points are in {COUNTRIES[f.country].currency}.</p>
                </div>
                <div className="hidden sm:block" />
                <div>
                  <label htmlFor="p-domain" className={labelCls}>Email domain to whitelist</label>
                  <input id="p-domain" value={f.emailDomain} placeholder="greenwheels.africa"
                    onChange={(e) => set("emailDomain", e.target.value)} onBlur={() => { set("emailDomain", normDomain(f.emailDomain)); touch("emailDomain"); }}
                    className={cn(inputCls, shown("emailDomain") && "border-red-300")} />
                  {shown("emailDomain") ? <p className={errCls}>{shown("emailDomain")}</p> : <p className={hintCls}>Anyone with an email on this domain can sign in.</p>}
                </div>
                <div>
                  <label htmlFor="p-key" className={labelCls}>Tenant key</label>
                  <div className="flex items-center rounded-lg border border-slate-200 focus-within:border-[#003B49] focus-within:ring-2 focus-within:ring-[#003B49]/20">
                    <span className="pl-3 text-sm text-slate-400">{f.kind || "type"}/</span>
                    <input id="p-key" value={f.tenantKey} onChange={(e) => { setKeyEdited(true); set("tenantKey", e.target.value.toLowerCase()); }} onBlur={() => touch("tenantKey")}
                      className="w-full rounded-lg bg-transparent py-2 pr-3 text-sm text-slate-800 focus:outline-none" />
                  </div>
                  {shown("tenantKey") ? <p className={errCls}>{shown("tenantKey")}</p> : <p className={hintCls}>The tenant their bikes carry. Can&apos;t be changed later.</p>}
                </div>
              </div>
            )}

            {current.id === "access" && (
              <div className="space-y-5 p-5">
                <fieldset>
                  <legend className={labelCls}>Apps</legend>
                  <div className="flex flex-wrap gap-2">
                    {(["portal", "scanner"] as PartnerApp[]).map((a) => (
                      <label key={a} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", f.apps.includes(a) ? "border-[#003B49] bg-[#003B49]/[0.04] text-slate-800" : "border-slate-200 text-slate-600")}>
                        <input type="checkbox" checked={f.apps.includes(a)} onChange={(e) => { set("apps", e.target.checked ? [...f.apps, a] : f.apps.filter((x) => x !== a)); touch("apps"); }} />
                        {APP_LABELS[a]}
                      </label>
                    ))}
                  </div>
                  {shown("apps") && <p className={errCls}>{shown("apps")}</p>}
                </fieldset>
                <div>
                  <label htmlFor="p-admin" className={labelCls}>Main contact email (Admin)</label>
                  <input id="p-admin" value={f.adminEmail} placeholder={f.emailDomain ? `name@${normDomain(f.emailDomain)}` : "name@partner.com"}
                    onChange={(e) => set("adminEmail", e.target.value)} onBlur={() => touch("adminEmail")} className={cn(inputCls, shown("adminEmail") && "border-red-300")} />
                  {shown("adminEmail") ? <p className={errCls}>{shown("adminEmail")}</p>
                    : outsideDomain(f.adminEmail, f.emailDomain) ? <p className={hintCls}>Outside {normDomain(f.emailDomain)}. That&apos;s allowed.</p>
                    : <p className={hintCls}>Always an Admin for this partner.</p>}
                </div>
                <div>
                  <label htmlFor="p-domain-role" className={labelCls}>Others signing in @{normDomain(f.emailDomain) || "domain"}</label>
                  <RoleSelect id="p-domain-role" value={f.defaultDomainRole} onChange={(r) => set("defaultDomainRole", r)} />
                </div>
                <div>
                  <p className={labelCls}>Extra emails <span className="font-normal text-slate-400">(optional, any domain, Gmail included)</span></p>
                  <ExtraEmailRows rows={f.extras} domain={normDomain(f.emailDomain)} errors={leftStep(1) || touched.has("extraEmails") ? errors.extraEmails : undefined}
                    onChange={(rows) => set("extras", rows)} />
                </div>
              </div>
            )}

            {current.id === "promo" && (
              <div className="space-y-4 p-5">
                <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
                  <input type="checkbox" checked={f.promoEnabled} onChange={(e) => set("promoEnabled", e.target.checked)} />
                  Promo points valid for this partner&apos;s customers
                </label>
                {f.promoEnabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="p-amount" className={labelCls}>Promo amount ({COUNTRIES[f.country].currency})</label>
                      <input id="p-amount" inputMode="numeric" value={f.amount} onChange={(e) => set("amount", e.target.value)} onBlur={() => touch("amount")} className={cn(inputCls, shown("amount") && "border-red-300")} />
                      {shown("amount") ? <p className={errCls}>{shown("amount")}</p> : <p className={hintCls}>Given once to each new customer.</p>}
                    </div>
                    <div>
                      <label htmlFor="p-ref" className={labelCls}>Referral bonus ({COUNTRIES[f.country].currency})</label>
                      <input id="p-ref" inputMode="numeric" value={f.referralBonus} onChange={(e) => set("referralBonus", e.target.value)} onBlur={() => touch("referralBonus")} className={cn(inputCls, shown("referralBonus") && "border-red-300")} />
                      {shown("referralBonus") && <p className={errCls}>{shown("referralBonus")}</p>}
                    </div>
                    {shown("promo") && <p className={cn(errCls, "sm:col-span-2")}>{shown("promo")}</p>}
                  </div>
                )}
              </div>
            )}

            {current.id === "review" && (
              <div className="divide-y divide-slate-100">
                {hasErrors(errors) && (
                  <div className="bg-red-50 px-5 py-3 text-xs text-red-700">
                    <p className="font-semibold">Fix these before adding the partner:</p>
                    <ul className="mt-1 list-disc pl-4">
                      {STEPS.slice(0, 3).flatMap((s, i) => s.keys.flatMap((k) => {
                        if (k === "extraEmails") return Object.entries(errors.extraEmails ?? {}).map(([n, m]) => <li key={`x${n}`}><button type="button" className="underline" onClick={() => goTo(i)}>Extra email {Number(n) + 1}</button>: {m}</li>);
                        const m = errors[k];
                        return m ? [<li key={k}><button type="button" className="underline" onClick={() => goTo(i)}>{s.title}</button>: {m}</li>] : [];
                      }))}
                    </ul>
                  </div>
                )}
                <ReviewRow label="Partner" onEdit={() => goTo(0)}>
                  {f.name || "–"} · {f.kind ? KIND_LABELS[f.kind] : "type not chosen"} · {COUNTRIES[f.country].name} · @{normDomain(f.emailDomain) || "–"} · tenant {f.kind || "?"}/{f.tenantKey || "–"}
                </ReviewRow>
                <ReviewRow label="Apps" onEdit={() => goTo(1)}>{f.apps.map((a) => APP_LABELS[a]).join(" + ") || "None"}</ReviewRow>
                <ReviewRow label="Who can sign in" onEdit={() => goTo(1)}>
                  <ul className="space-y-0.5">
                    <li>{f.adminEmail || "–"} · Admin</li>
                    <li>Anyone @{normDomain(f.emailDomain) || "–"} · {PARTNER_ROLE_LABELS[f.defaultDomainRole]}</li>
                    {f.extras.map((x, i) => <li key={i}>{x.email || "–"} · {PARTNER_ROLE_LABELS[x.role]}</li>)}
                  </ul>
                </ReviewRow>
                <ReviewRow label="Promo points" onEdit={() => goTo(2)}>
                  {f.promoEnabled ? `${fmtMoney(Number(f.amount || 0), f.country)} promo · ${fmtMoney(Number(f.referralBonus || 0), f.country)} referral bonus` : "Off"}
                </ReviewRow>
              </div>
            )}
          </section>
        </div>

        <footer className="shrink-0 border-t border-slate-200 bg-white px-5 py-3">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
            <button type="button" onClick={() => (dirty ? setLeaving(true) : router.push("/partners"))} className="text-sm font-medium text-slate-500 hover:text-slate-700">Cancel</button>
            <div className="flex gap-2">
              {step > 0 && (
                <button type="button" onClick={() => goTo(step - 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
              )}
              {current.id === "review" ? (
                <button type="submit" disabled={hasErrors(errors)} className="inline-flex items-center gap-2 rounded-lg bg-zeno-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zeno-red-hover disabled:cursor-not-allowed disabled:opacity-50">
                  <Check className="h-4 w-4" /> Add partner
                </button>
              ) : (
                <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-zeno-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-zeno-red-hover">
                  Next: {STEPS[step + 1].title} <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </footer>
      </form>

      <ConfirmModal open={leaving} title="Discard this partner?" confirmLabel="Discard" onClose={() => setLeaving(false)} onConfirm={() => router.push("/partners")}>
        What you&apos;ve entered won&apos;t be saved.
      </ConfirmModal>
    </div>
  );
}

function ReviewRow({ label, onEdit, children }: { label: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 px-5 py-3 text-sm">
      <p className="w-32 shrink-0 text-xs font-semibold text-slate-500">{label}</p>
      <div className="flex-1 text-slate-700">{children}</div>
      <button type="button" onClick={onEdit} className="text-xs font-semibold text-zeno-teal hover:underline">Edit</button>
    </div>
  );
}
