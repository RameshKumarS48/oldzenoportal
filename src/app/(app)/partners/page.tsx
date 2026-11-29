"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, MailPlus, Plus, Search } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { ClearFiltersButton } from "@/components/ui/ClearFiltersButton";
import { FilterChip, FilterChips } from "@/components/ui/FilterChip";
import { useAccess } from "@/lib/access";
import { useAuthStore } from "@/store/auth";
import { usePartnersStore } from "@/store/partners";
import { useAssetTrackingStore } from "@/store/asset-tracking";
import { checkCounts, namedEmails, partnerStats, partnerStatus } from "@/lib/partners/rules";
import { KIND_LABELS } from "@/lib/partners/types";
import type { Partner } from "@/lib/partners/types";
import { AddEmailModal, AppChips, KindBadge, StatusBadge, promoCell } from "@/components/partners/bits";
import { COUNTRIES } from "@/lib/pricing/country";

const selectCls = "rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 focus:outline-none";

/** Every partner at a glance: type, main contact, bikes, customers, apps, promo. */
export default function PartnersPage() {
  return (
    <AccessGuard module="partners">
      <PartnersList />
    </AccessGuard>
  );
}

function PartnersList() {
  const router = useRouter();
  const { canWrite } = useAccess();
  const writer = canWrite("partners");
  const me = useAuthStore((s) => s.user);
  const partners = usePartnersStore((s) => s.partners);
  const vehicles = useAssetTrackingStore((s) => s.vehicles);

  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [emailFor, setEmailFor] = useState<Partner | null>(null);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partners
      .map((p) => {
        const stats = partnerStats(p, vehicles);
        return { p, ...stats, status: partnerStatus(stats), countProblem: checkCounts(stats) };
      })
      .filter((r) => (!kind || r.p.kind === kind) && (!status || r.status === status))
      .filter(({ p }) => !q || p.name.toLowerCase().includes(q) || p.emailDomain.includes(q) || namedEmails(p).some((e) => e.includes(q)))
      .sort((a, b) => Number(a.status !== "active") - Number(b.status !== "active") || a.p.name.localeCompare(b.p.name));
  }, [partners, vehicles, search, kind, status]);

  const filtered = search || kind || status;

  return (
    <>
      <Topbar
        title="Partners"
        actions={
          <div className="ml-4 flex items-center gap-3">
            {writer && (
              <Button size="sm" variant="primary" onClick={() => router.push("/partners/onboard")}>
                <Plus className="h-4 w-4" /> Add partner
              </Button>
            )}
          </div>
        }
      />
      <main className="flex-1 space-y-3 overflow-y-auto bg-zeno-bg p-6">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, domain or email…" aria-label="Search partners"
              className="w-60 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-[#003B49]/20" />
          </div>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type" className={selectCls}>
            <option value="">All types</option>
            <option value="fleet">Fleet</option>
            <option value="retail">Retail</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={selectCls}>
            <option value="">All statuses</option>
            <option value="active">Active (has bikes)</option>
            <option value="inactive">Inactive (no bikes)</option>
          </select>
          {filtered && <ClearFiltersButton onClick={() => { setSearch(""); setKind(""); setStatus(""); }} />}
        </div>

        {(kind || status) && (
          <FilterChips>
            {kind && <FilterChip label="Type" value={KIND_LABELS[kind as Partner["kind"]]} removeLabel="Remove Type filter" onRemove={() => setKind("")} />}
            {status && <FilterChip label="Status" value={status === "active" ? "Active" : "Inactive"} removeLabel="Remove Status filter" onRemove={() => setStatus("")} />}
          </FilterChips>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-xs">
            <thead className="border-b border-slate-200">
              <tr>
                {["Partner", "Type", "Country", "Admin email", "Bikes", "Customers", "Apps", "Promo", "Referral bonus", "Status", ""].map((h, i) => (
                  <th key={i} className={`whitespace-nowrap ${h ? "px-3" : "w-8 pl-0 pr-2"} py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-slate-400 ${["Bikes", "Customers", "Promo", "Referral bonus"].includes(h) ? "text-right" : ""}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 && (
                <tr><td colSpan={11} className="py-10 text-center text-slate-400">{filtered ? "No partners match these filters." : "No partners yet."}</td></tr>
              )}
              {rows.map(({ p, bikes, customers, status: rowStatus, countProblem }) => (
                <tr key={p.id} onClick={() => router.push(`/partners/${p.id}`)} className="group cursor-pointer hover:bg-slate-50">
                  <td className="px-3 py-3">
                    <Link href={`/partners/${p.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-slate-700 hover:underline">{p.name}</Link>
                    <div className="text-[11px] text-slate-400">@{p.emailDomain}</div>
                  </td>
                  <td className="px-3 py-3"><KindBadge kind={p.kind} /></td>
                  <td className="px-3 py-3 text-slate-600">{COUNTRIES[p.country].name}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">{p.adminEmail}</td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-700">{bikes}</td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums text-slate-700">
                    {countProblem ? (
                      <span title={countProblem} className="inline-flex items-center gap-1 text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" aria-label={countProblem} /> {customers}
                      </span>
                    ) : customers}
                  </td>
                  <td className="px-3 py-3"><AppChips apps={p.apps} short /></td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-600">{promoCell(p, "amount")}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-slate-600">{promoCell(p, "referralBonus")}</td>
                  <td className="px-3 py-3"><StatusBadge status={rowStatus} /></td>
                  <td className="w-8 py-3 pl-0 pr-2 text-right" onClick={(e) => e.stopPropagation()}>
                    {writer && (
                      <button type="button" onClick={() => setEmailFor(p)} title="Allow an email" aria-label={`Allow an email for ${p.name}`}
                        className="rounded p-1 text-slate-400 opacity-0 hover:bg-slate-100 hover:text-slate-700 focus:opacity-100 group-hover:opacity-100">
                        <MailPlus className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
      <AddEmailModal partner={emailFor} by={me?.name ?? "Zeno"} onClose={() => setEmailFor(null)} />
    </>
  );
}
