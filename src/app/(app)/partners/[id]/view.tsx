"use client";

import { usePathParam } from "@/components/layout/StaticShell";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowUpRight, MailPlus, Pencil, Trash2 } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useAccess } from "@/lib/access";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useAuthStore } from "@/store/auth";
import { usePartnersStore } from "@/store/partners";
import { useUsersStore } from "@/store/users";
import { useAssetTrackingStore } from "@/store/asset-tracking";
import { checkApps, checkCounts, checkCountry, checkDomain, checkEmail, checkName, checkPromo, domainOf, fmtMoney, normDomain, normEmail, partnerStats, partnerStatus, tenantOf } from "@/lib/partners/rules";
import { COUNTRIES, type CountryCode } from "@/lib/pricing/country";
import { APP_LABELS, KIND_LABELS, PARTNER_ROLE_LABELS } from "@/lib/partners/types";
import type { Partner, PartnerApp, PartnerRole } from "@/lib/partners/types";
import { AddEmailModal, CountrySelect, KindBadge, RoleSelect, StatusBadge, errCls, hintCls, inputCls, labelCls, useInternalEmails } from "@/components/partners/bits";

export default function PartnerDetailPage() {
  const id = usePathParam(1);
  const partner = usePartnersStore((s) => s.partners.find((p) => p.id === id));
  return (
    <AccessGuard module="partners">
      <Topbar title={partner?.name ?? "Partner"} />
      {partner ? <PartnerDetail partner={partner} /> : (
        <main className="flex flex-1 flex-col items-center justify-center gap-2 bg-zeno-bg text-sm text-slate-500">
          This partner doesn&apos;t exist.
          <Link href="/partners" className="font-semibold text-zeno-teal hover:underline">Back to Partners</Link>
        </main>
      )}
    </AccessGuard>
  );
}

/**
 * Keeps User Management in step with a partner's allow-list. An email that
 * loses its place is switched off unless the domain rule still lets it in,
 * in which case it falls back to the domain's role.
 */
function useUserSync(partner: Partner) {
  const users = useUsersStore((s) => s.users);
  const addUser = useUsersStore((s) => s.addUser);
  const updateUser = useUsersStore((s) => s.updateUser);
  const find = (email: string) => users.find((u) => u.email.toLowerCase() === normEmail(email) && u.partnerId === partner.id);
  return {
    grant(email: string, role: PartnerRole) {
      const u = find(email);
      if (u) updateUser(u.id, { role, status: "active" });
      else if (partner.apps.includes("portal") && !users.some((x) => x.email.toLowerCase() === normEmail(email))) {
        addUser({ name: normEmail(email).split("@")[0], email: normEmail(email), role, partnerId: partner.id });
      }
    },
    revoke(email: string) {
      const u = find(email);
      if (!u) return;
      if (domainOf(email) === partner.emailDomain) updateUser(u.id, { role: partner.defaultDomainRole });
      else updateUser(u.id, { status: "inactive" });
    },
  };
}

function PartnerDetail({ partner: p }: { partner: Partner }) {
  const router = useRouter();
  const { canWrite } = useAccess();
  const writer = canWrite("partners");
  const me = useAuthStore((s) => s.user);
  const by = me?.name ?? "Zeno";
  const { updatePartner, updateEmailRole, removeEmail } = usePartnersStore();
  const vehicles = useAssetTrackingStore((s) => s.vehicles);
  const setFilter = useAssetTrackingStore((s) => s.setFilter);
  const sync = useUserSync(p);
  const stats = partnerStats(p, vehicles);
  const status = partnerStatus(stats);
  const countProblem = checkCounts(stats);

  const [editing, setEditing] = useState(false);
  const [editingPromo, setEditingPromo] = useState(false);
  const [addingEmail, setAddingEmail] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const toggleApp = (a: PartnerApp, on: boolean) => {
    const apps = on ? [...p.apps, a] : p.apps.filter((x) => x !== a);
    const err = checkApps(apps);
    if (err) return toast.error("Keep at least one app", "A partner needs the Portal, the Scanner app, or both.");
    updatePartner(p.id, { apps });
  };

  const openBikes = () => {
    setFilter("tenant", tenantOf(p));
    router.push("/vehicle-tracking");
  };

  return (
    <main className="flex-1 overflow-y-auto bg-zeno-bg p-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <Link href="/partners" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700">
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </Link>

        <Card title="Details" action={writer && <EditBtn onClick={() => setEditing(true)} label="Edit details" />}>
          <dl className="grid gap-4 p-5 sm:grid-cols-3">
            <Item label="Name">{p.name}</Item>
            <Item label="Type"><KindBadge kind={p.kind} /></Item>
            <Item label="Status">
              <StatusBadge status={status} />
              <span className="ml-2 text-xs text-slate-400">{status === "active" ? "Has bikes assigned" : "No bikes assigned yet"}</span>
            </Item>
            <Item label="Country">{COUNTRIES[p.country].name}</Item>
            <Item label="Bike tenant"><code className="text-xs">{tenantOf(p)}</code></Item>
            <Item label="Added">{new Date(p.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} by {p.createdBy}</Item>
          </dl>
        </Card>

        <Card title="Bikes and customers" action={stats.bikes > 0 && (
          <button type="button" onClick={openBikes} className="inline-flex items-center gap-1 text-xs font-semibold text-zeno-teal hover:underline">
            Open in Vehicle Tracking <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}>
          <dl className="grid gap-4 p-5 sm:grid-cols-3">
            <Item label="Bikes"><span className="text-xl font-semibold tabular-nums text-slate-800">{stats.bikes}</span></Item>
            <Item label="Customers"><span className="text-xl font-semibold tabular-nums text-slate-800">{stats.customers}</span></Item>
          </dl>
          {countProblem && (
            <p role="alert" className="flex items-start gap-2 border-t border-slate-100 px-5 py-2.5 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {countProblem}
            </p>
          )}
        </Card>

        <Card title="Who can sign in" action={writer && (
          <Button size="sm" variant="outline" onClick={() => setAddingEmail(true)}><MailPlus className="h-3.5 w-3.5" /> Allow an email</Button>
        )}>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-5 py-3 text-slate-700">Anyone <span className="font-medium">@{p.emailDomain}</span></td>
                <td className="px-5 py-3 text-xs text-slate-400">Domain</td>
                <td className="px-5 py-3">
                  {writer ? <RoleSelect value={p.defaultDomainRole} onChange={(r) => updatePartner(p.id, { defaultDomainRole: r })} /> : PARTNER_ROLE_LABELS[p.defaultDomainRole]}
                </td>
                <td />
              </tr>
              <tr>
                <td className="px-5 py-3 text-slate-700">{p.adminEmail}</td>
                <td className="px-5 py-3 text-xs text-slate-400">Main contact</td>
                <td className="px-5 py-3 text-slate-600">Admin</td>
                <td />
              </tr>
              {p.extraEmails.map((x) => (
                <tr key={x.email}>
                  <td className="px-5 py-3 text-slate-700">{x.email}</td>
                  <td className="px-5 py-3 text-xs text-slate-400">Added {x.addedAt} by {x.addedBy}</td>
                  <td className="px-5 py-3">
                    {writer ? <RoleSelect value={x.role} onChange={(r) => { updateEmailRole(p.id, x.email, r); sync.grant(x.email, r); }} /> : PARTNER_ROLE_LABELS[x.role]}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {writer && (
                      <button type="button" aria-label={`Remove ${x.email}`} onClick={() => setRemoving(x.email)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!p.apps.includes("portal") && (
            <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-amber-700">No Portal access: these people can use the Scanner app only.</p>
          )}
        </Card>

        <Card title="Apps">
          <div className="flex flex-wrap gap-2 p-5">
            {(["portal", "scanner"] as PartnerApp[]).map((a) => (
              <label key={a} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", p.apps.includes(a) ? "border-[#003B49] bg-[#003B49]/[0.04] text-slate-800" : "border-slate-200 text-slate-600", writer ? "cursor-pointer" : "cursor-default")}>
                <input type="checkbox" disabled={!writer} checked={p.apps.includes(a)} onChange={(e) => toggleApp(a, e.target.checked)} />
                {APP_LABELS[a]}
              </label>
            ))}
          </div>
        </Card>

        <Card title="Promo points" action={writer && <EditBtn onClick={() => setEditingPromo(true)} label="Edit promo points" />}>
          {p.promo.enabled ? (
            <dl className="grid gap-4 p-5 sm:grid-cols-3">
              <Item label="Promo">{fmtMoney(p.promo.amount, p.country)}</Item>
              <Item label="Referral bonus">{fmtMoney(p.promo.referralBonus, p.country)}</Item>
            </dl>
          ) : <p className="p-5 text-sm text-slate-700">Not valid for this partner&apos;s customers.</p>}
        </Card>
      </div>

      {editing && <EditDetailsModal partner={p} onClose={() => setEditing(false)} onAdminChange={(oldEmail, newEmail) => { sync.revoke(oldEmail); sync.grant(newEmail, "partner_super_admin"); }} />}
      {editingPromo && <EditPromoModal partner={p} onClose={() => setEditingPromo(false)} />}
      <AddEmailModal partner={addingEmail ? p : null} by={by} onClose={() => setAddingEmail(false)} />
      <ConfirmModal open={!!removing} title="Remove this email?" confirmLabel="Remove" onClose={() => setRemoving(null)}
        onConfirm={() => { if (removing) { removeEmail(p.id, removing); sync.revoke(removing); toast.success("Email removed", removing); } setRemoving(null); }}>
        {removing && domainOf(removing) === p.emailDomain
          ? <>{removing} stays able to sign in through the @{p.emailDomain} rule, as {PARTNER_ROLE_LABELS[p.defaultDomainRole]}.</>
          : <>{removing} won&apos;t be able to sign in for {p.name} any more. Their account is switched off.</>}
      </ConfirmModal>
    </main>
  );
}

function EditDetailsModal({ partner: p, onClose, onAdminChange }: { partner: Partner; onClose: () => void; onAdminChange: (oldEmail: string, newEmail: string) => void }) {
  const partners = usePartnersStore((s) => s.partners);
  const updatePartner = usePartnersStore((s) => s.updatePartner);
  const internalEmails = useInternalEmails();
  const [name, setName] = useState(p.name);
  const [domain, setDomain] = useState(p.emailDomain);
  const [admin, setAdmin] = useState(p.adminEmail);
  const [country, setCountry] = useState<CountryCode>(p.country);
  const [tried, setTried] = useState(false);

  const adminChanged = normEmail(admin) !== normEmail(p.adminEmail);
  const errors = {
    name: checkName(name, partners, p.id),
    domain: checkDomain(domain, partners, p.id),
    country: checkCountry(country),
    admin: adminChanged ? checkEmail(admin, { partners, selfId: p.id, ownEmails: p.extraEmails.map((x) => x.email), internalEmails }) : null,
  };
  const save = () => {
    setTried(true);
    if (errors.name || errors.domain || errors.admin || errors.country) return;
    updatePartner(p.id, { name, emailDomain: domain, adminEmail: admin, country });
    if (adminChanged) onAdminChange(p.adminEmail, admin);
    toast.success("Partner updated");
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="Edit details">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div>
          <label htmlFor="e-name" className={labelCls}>Partner name</label>
          <input id="e-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          {tried && errors.name ? <p className={errCls}>{errors.name}</p> : <p className={hintCls}>The new name shows everywhere the partner is listed.</p>}
        </div>
        <div>
          <label htmlFor="e-country" className={labelCls}>Country</label>
          <CountrySelect id="e-country" value={country} onChange={setCountry} />
          {country !== p.country && p.promo.enabled && <p className={hintCls}>Promo amounts stay the same numbers, now in {COUNTRIES[country].currency}. Check them under Promo points.</p>}
        </div>
        <div>
          <label htmlFor="e-domain" className={labelCls}>Email domain</label>
          <input id="e-domain" value={domain} onChange={(e) => setDomain(e.target.value)} onBlur={() => setDomain(normDomain(domain))} className={inputCls} />
          {tried && errors.domain && <p className={errCls}>{errors.domain}</p>}
        </div>
        <div>
          <label htmlFor="e-admin" className={labelCls}>Main contact email (Admin)</label>
          <input id="e-admin" value={admin} onChange={(e) => setAdmin(e.target.value)} className={inputCls} />
          {tried && errors.admin ? <p className={errCls}>{errors.admin}</p> : adminChanged && <p className={hintCls}>{p.adminEmail} stops being the Admin.</p>}
        </div>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Type ({KIND_LABELS[p.kind]}) and bike tenant ({tenantOf(p)}) can&apos;t change: bikes and users already point at them.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function EditPromoModal({ partner: p, onClose }: { partner: Partner; onClose: () => void }) {
  const updatePartner = usePartnersStore((s) => s.updatePartner);
  const [enabled, setEnabled] = useState(p.promo.enabled);
  const [amount, setAmount] = useState(String(p.promo.amount));
  const [ref, setRef] = useState(String(p.promo.referralBonus));
  const [tried, setTried] = useState(false);
  const whole = (s: string) => /^\d+$/.test(s.trim());
  const promo = { enabled, amount: Number(amount || 0), referralBonus: Number(ref || 0) };
  const errors = {
    ...checkPromo(promo, p.country),
    ...(enabled && !whole(amount) ? { amount: "Enter a whole number." } : {}),
    ...(enabled && !whole(ref) ? { referralBonus: "Enter a whole number." } : {}),
  };
  const save = () => {
    setTried(true);
    if (Object.keys(errors).length) return;
    updatePartner(p.id, { promo });
    toast.success("Promo points updated", enabled ? `${fmtMoney(promo.amount, p.country)} promo · ${fmtMoney(promo.referralBonus, p.country)} referral bonus` : "Off");
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Promo points">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <label className="flex items-center gap-3 text-sm font-medium text-slate-800">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Promo points valid for {p.name}&apos;s customers
        </label>
        {enabled && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pr-amount" className={labelCls}>Promo amount ({COUNTRIES[p.country].currency})</label>
              <input id="pr-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
              {tried && errors.amount && <p className={errCls}>{errors.amount}</p>}
            </div>
            <div>
              <label htmlFor="pr-ref" className={labelCls}>Referral bonus ({COUNTRIES[p.country].currency})</label>
              <input id="pr-ref" inputMode="numeric" value={ref} onChange={(e) => setRef(e.target.value)} className={inputCls} />
              {tried && errors.referralBonus && <p className={errCls}>{errors.referralBonus}</p>}
            </div>
            {tried && errors.promo && <p className={cn(errCls, "col-span-2")}>{errors.promo}</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">Save</Button>
        </div>
      </form>
    </Modal>
  );
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</dt>
      <dd className="mt-1 text-sm text-slate-700">{children}</dd>
    </div>
  );
}

function EditBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs font-semibold text-zeno-teal hover:underline">
      <Pencil className="h-3.5 w-3.5" /> {label}
    </button>
  );
}
