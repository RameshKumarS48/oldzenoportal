"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { Topbar } from "@/components/layout/Topbar";
import { EmptyState } from "@/components/ui/empty-state";
import { NETWORKS, PricingNetworkContext, isNetworkKey } from "@/lib/pricing/network";

/**
 * Every Network Pricing page sits under a network, "swap" or "fast-charging",
 * and reads it from context: which plans, which stations or chargers, and
 * what to call them. Keyed by network, so switching tabs starts each page fresh.
 */
export default function NetworkPricingLayout({ children }: { children: React.ReactNode }) {
  const { network } = useParams<{ network: string }>();

  if (!isNetworkKey(network)) {
    return (
      <AccessGuard module="pricing">
        <Topbar title="Network Pricing" />
        <main className="flex flex-1 flex-col items-center justify-center gap-3">
          <EmptyState title="Page not found" description="Network Pricing covers swap stations and fast charging." />
          <Link href={NETWORKS.swap.path} className="text-sm text-zeno-teal font-medium hover:underline">Back to Network Pricing</Link>
        </main>
      </AccessGuard>
    );
  }

  return (
    <PricingNetworkContext.Provider key={network} value={NETWORKS[network]}>
      {children}
    </PricingNetworkContext.Provider>
  );
}
