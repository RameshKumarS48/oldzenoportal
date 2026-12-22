"use client";

import { Suspense } from "react";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { Topbar } from "@/components/layout/Topbar";
import { OrphanBatteryTable } from "@/components/orphan-batteries/OrphanBatteryTable";

export default function OrphanBatteryPage() {
  return (
    <AccessGuard module="orphan_battery">
      <Topbar title="Orphan Battery" />
      <main className="flex flex-col flex-1 overflow-hidden">
        {/* As on Swap Audit: the page doesn't scroll; the table card fills the rest and scrolls its own rows. */}
        <div className="flex flex-col flex-1 overflow-hidden bg-zeno-bg p-6">
          {/* The table reads its filters and page from the URL, which needs a Suspense boundary for the build. */}
          <Suspense fallback={null}>
            <OrphanBatteryTable />
          </Suspense>
        </div>
      </main>
    </AccessGuard>
  );
}
