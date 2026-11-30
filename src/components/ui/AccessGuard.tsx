"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAccess, MODULE_LABELS, landingFor } from "@/lib/access";
import { useActorUser } from "@/lib/users/actor";
import type { AccessModule } from "@/lib/access";

/**
 * Route guard for dome's tabs. Hiding a nav link isn't enough, a user who
 * types the URL must be refused too, so every gated page wraps its body in this.
 */
export function AccessGuard({
  module,
  children,
}: {
  module: AccessModule;
  children: React.ReactNode;
}) {
  const { canView } = useAccess();
  const actor = useActorUser();
  const home = landingFor(actor);

  if (!canView(module)) {
    return (
      <main className="flex-1 flex items-center justify-center bg-zeno-bg">
        <div className="text-center max-w-sm px-6">
          <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <h2 className="font-semibold text-slate-700 mb-1">Access Denied</h2>
          <p className="text-sm text-slate-500">
            You don&apos;t have access to {MODULE_LABELS[module]}. Ask an admin in User Management if you need it.
          </p>
          {home && (
            <Link href={home.path} className="mt-3 inline-block text-sm font-semibold text-zeno-teal hover:underline">Go to {home.label}</Link>
          )}
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
