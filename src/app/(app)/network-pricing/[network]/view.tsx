"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { NETWORK_PRICING_PATH, usePricingNetwork } from "@/lib/pricing/network";

/** A network has no page of its own: its stations or chargers are a tab of Network Pricing. */
export default function NetworkTabRedirect() {
  const router = useRouter();
  const net = usePricingNetwork();
  useEffect(() => {
    router.replace(`${NETWORK_PRICING_PATH}?tab=${net.key}`);
  }, [router, net.key]);
  return null;
}
