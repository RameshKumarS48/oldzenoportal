// Static build: see src/lib/static-route.ts.
import { StaticShell } from "@/components/layout/StaticShell";
import { NETWORK_KEYS, PLACEHOLDER } from "@/lib/static-route";
import View from "./view";

export const generateStaticParams = () =>
  NETWORK_KEYS.map((network) => ({ network, id: PLACEHOLDER }));

export default function Page() {
  return <StaticShell><View /></StaticShell>;
}
