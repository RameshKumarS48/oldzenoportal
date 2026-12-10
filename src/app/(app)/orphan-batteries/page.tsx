"use client";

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
          <OrphanBatteryTable />
        </div>
      </main>
    </AccessGuard>
  );
}
