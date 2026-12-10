// Static build: see src/lib/static-route.ts.
import { StaticShell } from "@/components/layout/StaticShell";
import { NETWORK_KEYS } from "@/lib/static-route";
import View from "./view";

export const generateStaticParams = () => NETWORK_KEYS.map((network) => ({ network }));

export default function Page() {
  return <StaticShell><View /></StaticShell>;
}
