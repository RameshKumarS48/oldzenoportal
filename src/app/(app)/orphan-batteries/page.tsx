"use client";

import { BatteryWarning } from "lucide-react";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { Topbar } from "@/components/layout/Topbar";
import { OrphanBatteryTable } from "@/components/orphan-batteries/OrphanBatteryTable";

export default function OrphanBatteryPage() {
  return (
    <AccessGuard module="swap_info">
      <Topbar title="Orphan Battery" />
      <main className="flex flex-col flex-1 overflow-hidden">
        {/* Page controls */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <BatteryWarning className="w-5 h-5 text-[#FF3B06]" />
            <p className="text-xs text-slate-400 max-w-2xl">
              Batteries detected at a swap station with no swap that accounts for them. Approve a real
              orphan battery, reject a false positive, or investigate and keep notes.
            </p>
          </div>
        </div>

        {/* As on Swap Audit: the page doesn't scroll; the table card fills the rest and scrolls its own rows. */}
        <div className="flex flex-col flex-1 overflow-hidden bg-zeno-bg p-6">
          <OrphanBatteryTable />
        </div>
      </main>
    </AccessGuard>
  );
}
