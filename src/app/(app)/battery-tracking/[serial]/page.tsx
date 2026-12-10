// Static build: see src/lib/static-route.ts.
import { StaticShell } from "@/components/layout/StaticShell";
import { placeholderParams } from "@/lib/static-route";
import View from "./view";

export const generateStaticParams = placeholderParams("serial");

export default function Page() {
  return <StaticShell><View /></StaticShell>;
}
