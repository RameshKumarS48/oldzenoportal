"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { Topbar } from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/InfoTip";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { Pagination } from "@/components/ui/Pagination";
import { cn } from "@/lib/utils";
import { useAccess } from "@/lib/access";
import {
  NETWORKS,
  NETWORK_LIST,
  NETWORK_PRICING_PATH,
  PricingNetworkContext,
  isNetworkKey,
  type NetworkKey,
  type PricingNetwork,
} from "@/lib/pricing/network";
import { stationsOnPlan, versionAt, sortedVersions } from "@/lib/pricing/engine";
import { fmtEat } from "@/lib/pricing/format";
import { countryOf } from "@/lib/pricing/country";
import { versionBands } from "@/components/pricing-plans/DayBandBar";
import { ScheduleCell } from "@/components/pricing-plans/ScheduleCell";
import { PlanActionsMenu } from "@/components/pricing-plans/PlanActionsMenu";
import { DeletePlanModal } from "@/components/pricing-plans/DeletePlanModal";
import { usePricingNow } from "@/components/pricing-plans/shared";
import { StationsDirectory } from "@/components/pricing-plans/StationsDirectory";
import { useFcPricingStore, useSwapPricingStore } from "@/store/pricing-plans";
import type { PricingPlan } from "@/lib/pricing/types";

/** One tab of plans for both networks, then one tab per network for what it prices. */
const TABS = [{ key: "plans", label: "Plans" }, ...NETWORK_LIST.map((n) => ({ key: n.key, label: n.label }))];

const FOR_OPTIONS = [{ key: "all", label: "All plans" }, ...NETWORK_LIST.map((n) => ({ key: n.key, label: n.label }))];

const SCHEDULE_TIP =
  "Each label is that time slot’s rate per kWh. Hover a segment for its length and rate. Lighter is cheaper, grey is the Default Rate.";

const FOR_BADGE: Record<NetworkKey, string> = {
  swap: "bg-teal-50 text-teal-700",
  "fast-charging": "bg-amber-50 text-amber-700",
};

/** New plan starts here: a plan prices swap stations or fast chargers, never both. */
function NewPlanModal({ onClose, onPick }: { onClose: () => void; onPick: (net: PricingNetwork) => void }) {
  const [picked, setPicked] = useState<NetworkKey | null>(null);
  return (
    <Modal open onClose={onClose} title="What is this plan for?" className="max-w-md">
      <div className="space-y-4">
        <div role="radiogroup" aria-label="What is this plan for?" className="grid gap-2 sm:grid-cols-2">
          {NETWORK_LIST.map((n) => (
            <button
              key={n.key}
              type="button"
              role="radio"
              aria-checked={picked === n.key}
              onClick={() => setPicked(n.key)}
              className={cn(
                "rounded-lg border px-4 py-3 text-left transition-colors",
                picked === n.key ? "border-zeno-teal bg-zeno-teal/5 ring-2 ring-zeno-teal/20" : "border-slate-200 hover:border-slate-300"
              )}
            >
              <span className="block text-sm font-medium text-slate-800">{n.label}</span>
              <span className="block text-xs text-slate-500">Rates for {n.sessions}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">This can&apos;t be changed after the plan is created.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!picked} onClick={() => picked && onPick(NETWORKS[picked])}>Continue</Button>
        </div>
      </div>
    </Modal>
  );
}

function NetworkPricing() {
  const router = useRouter();
  const tabParam = useSearchParams().get("tab");
  const tab = tabParam && isNetworkKey(tabParam) ? tabParam : "plans";
  const canWrite = useAccess().canWrite("pricing");

  const swap = useSwapPricingStore();
  const fc = useFcPricingStore();
  // Follows the clock and the latest change on either network.
  const clock = usePricingNow();
  const fcLatest = fc.changes.reduce((max, c) => (c.at > max ? c.at : max), "");
  const now = new Date(fcLatest).getTime() > new Date(clock).getTime() ? fcLatest : clock;

  const [query, setQuery] = useState("");
  const [planFor, setPlanFor] = useState("all");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<{ plan: PricingPlan; net: PricingNetwork } | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return NETWORK_LIST.filter((net) => planFor === "all" || planFor === net.key)
      .flatMap((net) => {
        const store = net.key === "swap" ? swap : fc;
        const book = { plans: store.plans, assignments: store.assignments };
        // Deleted plans stay in the book, so sessions priced on them still resolve, but aren't listed.
        return book.plans
          .filter((plan) => !plan.archived && (!q || plan.name.toLowerCase().includes(q)))
          .map((plan) => {
            // Changes apply when saved, so the latest version is the one in force.
            const version = versionAt(plan, now) ?? sortedVersions(plan)[0];
            const lastUpdated = store.changes
              .filter((c) => c.planId === plan.id)
              .map((c) => c.at)
              .sort()
              .at(-1);
            return {
              net,
              plan,
              country: countryOf(plan),
              // Grey is the Default Rate: all of Default, or hours another plan links to it.
              bands: versionBands(version.windows, plan.isDefault),
              assigned: stationsOnPlan(book, plan.id, net.allIds, now).length,
              lastUpdated,
            };
          });
      })
      // Each network's Default first, then by name.
      .sort((a, b) => Number(b.plan.isDefault) - Number(a.plan.isDefault) || a.plan.name.localeCompare(b.plan.name));
  }, [swap, fc, planFor, query, now]);

  // A search or a delete can leave the page past the end, so clamp it.
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * perPage, current * perPage);

  const emptyText = query.trim()
    ? `No plan matches “${query.trim()}”.`
    : "No plans yet.";

  return (
    <main className="flex flex-col flex-1 overflow-hidden">
      <div className="flex flex-col flex-1 overflow-auto p-5 gap-4">
        {/* As on the live portal: tabs over the page, then search with New plan beside it. */}
        <Tabs
          tabs={TABS}
          active={tab}
          onChange={(key) => router.push(key === "plans" ? NETWORK_PRICING_PATH : `${NETWORK_PRICING_PATH}?tab=${key}`)}
          className="w-96 max-w-full shrink-0 border border-slate-200"
        />
        {tab !== "plans" ? (
          // Keyed by network, so each tab keeps its own search and page.
          <PricingNetworkContext.Provider key={tab} value={NETWORKS[tab]}>
            <StationsDirectory />
          </PricingNetworkContext.Provider>
        ) : (
          <>
            <div className="flex items-center gap-3 shrink-0">
            <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 flex flex-1 items-center gap-3 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search plans"
                  aria-label="Search pricing plans by name"
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#003B49]/20 focus:border-[#003B49] w-60"
                />
              </div>
              <select
                value={planFor}
                onChange={(e) => {
                  setPlanFor(e.target.value);
                  setPage(1);
                }}
                aria-label="Show plans for"
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#003B49]/20 focus:border-[#003B49]"
              >
                {FOR_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
            </div>
            {canWrite && (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus className="w-4 h-4" />
                New plan
              </Button>
            )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-auto">
                <table className="w-full table-fixed text-sm min-w-[900px]">
                  <colgroup>
                    <col className="w-[19%]" />
                    <col className="w-[13%]" />
                    <col className="w-[41%]" />
                    <col className="w-[11%]" />
                    <col className="w-[16%]" />
                    <col className="w-10" />
                  </colgroup>
                  <thead className="border-b border-slate-200">
                    <tr className="text-left text-xs font-semibold text-slate-700 align-middle">
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Plan for</th>
                      <th className="px-4 py-3">
                        <span className="inline-flex items-center gap-1">
                          Daily schedule
                          <InfoTip content={SCHEDULE_TIP} placement="top" />
                        </span>
                        {/* What the labels above the bars are. */}
                        <span className="block text-[11px] font-normal text-slate-400">Rate per kWh</span>
                      </th>
                      <th className="px-4 py-3 text-right">Assigned</th>
                      <th className="px-4 py-3">Last updated</th>
                      <th className="px-2 py-2.5"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-14 text-center text-slate-400 text-sm">{emptyText}</td>
                      </tr>
                    )}
                    {shown.map(({ net, plan, country, bands, assigned, lastUpdated }) => (
                      <tr
                        key={`${net.key}:${plan.id}`}
                        className="hover:bg-slate-50 cursor-pointer"
                        onClick={() => router.push(`${net.path}/${plan.id}`)}
                      >
                        <td className="px-4 py-3">
                          <Link href={`${net.path}/${plan.id}`} className="font-medium text-slate-800 hover:underline" onClick={(e) => e.stopPropagation()}>
                            {plan.name}
                          </Link>
                          <p className="text-[11px] text-slate-400">{country.name} · {country.currency}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={cn("px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap", FOR_BADGE[net.key])}>
                            {net.label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <ScheduleCell bands={bands} currency={country.currency} />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700 whitespace-nowrap">{assigned}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{lastUpdated ? fmtEat(lastUpdated) : "–"}</td>
                        <td className="px-1 py-2 text-right">
                          {canWrite && !plan.isDefault && (
                            <PlanActionsMenu
                              aria-label={`Actions for ${plan.name}`}
                              actions={[{ label: "Delete plan", danger: true, onSelect: () => setDeleting({ plan, net }) }]}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination total={rows.length} page={current} perPage={perPage} onPage={setPage} onPerPage={setPerPage} />
            </div>
          </>
        )}
      </div>

      {creating && <NewPlanModal onClose={() => setCreating(false)} onPick={(net) => router.push(`${net.path}/new`)} />}
      {deleting && (
        // The delete runs against the plan's own network.
        <PricingNetworkContext.Provider value={deleting.net}>
          <DeletePlanModal plan={deleting.plan} onClose={() => setDeleting(null)} onDeleted={() => setDeleting(null)} />
        </PricingNetworkContext.Provider>
      )}
    </main>
  );
}

export default function NetworkPricingPage() {
  return (
    <AccessGuard module="pricing">
      <Topbar title="Network Pricing" />
      <Suspense fallback={<main className="flex-1" />}>
        <NetworkPricing />
      </Suspense>
    </AccessGuard>
  );
}
