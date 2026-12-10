/**
 * Network Pricing covers two networks, each with its own plans, Default Rate
 * and history: swap stations and fast chargers. They share every rule and
 * screen; a network only says what it prices (its assets), what to call them,
 * and where its pages live.
 *
 * The plan pages under /network-pricing/[network] provide the network in context
 * (see the layout there). Outside those pages the network is swap stations,
 * which is what Swap Transactions prices with.
 */

import { createContext, useContext } from "react";
import { PRICING_STATIONS, type PricingAsset } from "@/lib/mock/pricing-plans";
import { FC_CHARGERS } from "@/lib/mock/fc-pricing-plans";

export type NetworkKey = "swap" | "fast-charging";

export interface PricingNetwork {
  key: NetworkKey;
  /** The tab's name. */
  label: string;
  /** Where the network's plans live. */
  path: string;
  /** What one priced asset is called, and several: "station" / "stations". */
  unit: string;
  units: string;
  /** What gets billed: "swap" / "swaps", "charging session" / "charging sessions". */
  session: string;
  sessions: string;
  assets: PricingAsset[];
  allIds: string[];
  byId: Map<string, PricingAsset>;
  /** "How a swap is billed", line by line. */
  billing: string[];
  /** The plan form's example name. */
  namePlaceholder: string;
}

const network = (n: Omit<PricingNetwork, "allIds" | "byId">): PricingNetwork => ({
  ...n,
  allIds: n.assets.map((a) => a.id),
  byId: new Map(n.assets.map((a) => [a.id, a])),
});

export const NETWORK_PRICING_PATH = "/network-pricing";

export const NETWORKS: Record<NetworkKey, PricingNetwork> = {
  swap: network({
    key: "swap",
    label: "Swap Stations",
    path: `${NETWORK_PRICING_PATH}/swap`,
    unit: "station",
    units: "stations",
    session: "swap",
    sessions: "swaps",
    assets: PRICING_STATIONS,
    billing: [
      "The plan and its rates are locked when the rider taps their RFID card.",
      "The time slot is decided by when the swap completes.",
      "The swap is billed at that slot's rate for every kWh. A change that starts mid-swap doesn't touch it.",
    ],
    namePlaceholder: "e.g. Nairobi CBD",
  }),
  "fast-charging": network({
    key: "fast-charging",
    label: "Fast Chargers",
    path: `${NETWORK_PRICING_PATH}/fast-charging`,
    unit: "charger",
    units: "chargers",
    session: "charging session",
    sessions: "charging sessions",
    assets: FC_CHARGERS,
    billing: [
      "The plan and its rates are locked when the charging session starts.",
      "The time slot is decided by when the session ends.",
      "The session is billed at that slot's rate for every kWh. A change that starts mid-session doesn't touch it.",
    ],
    namePlaceholder: "e.g. Nairobi Evening",
  }),
};

export const NETWORK_LIST: PricingNetwork[] = [NETWORKS.swap, NETWORKS["fast-charging"]];

export const isNetworkKey = (key: string | undefined): key is NetworkKey => !!key && key in NETWORKS;

/** "1 station", "3 chargers". */
export const countUnits = (net: PricingNetwork, n: number) => `${n} ${n === 1 ? net.unit : net.units}`;

/** "Station", "Chargers": a unit word starting a sentence or a heading. */
export const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export const PricingNetworkContext = createContext<PricingNetwork>(NETWORKS.swap);

/** The network whose plans this screen shows. */
export const usePricingNetwork = () => useContext(PricingNetworkContext);
