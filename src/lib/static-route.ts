/**
 * The live Portal is a static build (next.config.ts, output "export"). Every
 * record page — a vehicle, a battery, a dashboard — is built once, for the
 * placeholder id "_", and the Worker (worker/index.ts) serves that page for any
 * real id. So record pages read their id from the address bar, not from Next's
 * params, and only draw once they're in the browser (see StaticShell).
 */
export const PLACEHOLDER = "_";

/** generateStaticParams for a page under one or more record ids. */
export const placeholderParams = (...names: string[]) => () => [
  Object.fromEntries(names.map((n) => [n, PLACEHOLDER])),
];

/** The Network Pricing networks, built one page each. Same keys as NETWORKS
 *  in src/lib/pricing/network.ts (a client module, so not imported here). */
export const NETWORK_KEYS = ["swap", "fast-charging"] as const;
