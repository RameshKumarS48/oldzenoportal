"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { AccessGuard } from "@/components/ui/AccessGuard";
import { Tabs } from "@/components/ui/tabs";
import { ReceiveShipment } from "@/components/battery-provisioning/ReceiveShipment";
import { BringUpStorage, type BringUpSub } from "@/components/battery-provisioning/BringUpStorage";
import { RepairQuarantine, type RepairSub } from "@/components/battery-provisioning/RepairQuarantine";
import { Deployment } from "@/components/battery-provisioning/Deployment";

type Module = "shipment" | "bringup" | "deployment" | "repair";

/**
 * Battery Provisioning: the ops app's Battery Onboarding module in the Portal,
 * with serials typed in instead of scanned. Battery Lookup is Battery Tracking,
 * which shows every change made here.
 */
export default function BatteryProvisioningPage() {
  const [mod, setMod] = useState<Module>("bringup");
  const [bringSub, setBringSub] = useState<BringUpSub>("bringup");
  const [repairSub, setRepairSub] = useState<RepairSub>("repair");
  const [serial, setSerial] = useState<string | null>(null);

  const switchModule = (m: Module) => { setMod(m); setSerial(null); };

  return (
    <AccessGuard module="batteries">
      <Topbar
        title="Battery Provisioning"
        actions={
          <Link href="/battery-tracking" className="ml-4 inline-flex items-center gap-1 text-xs font-medium text-white/70 hover:text-white">
            Battery Lookup <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      />
      <main className="flex-1 space-y-4 overflow-y-auto bg-zeno-bg p-6">
        <Tabs
          className="mx-auto max-w-3xl"
          active={mod}
          onChange={(k) => switchModule(k as Module)}
          tabs={[
            { key: "shipment", label: "Receive Shipment" },
            { key: "bringup", label: "Bring-up & Storage" },
            { key: "deployment", label: "Deployment" },
            { key: "repair", label: "Repair & Quarantine" },
          ]}
        />
        {mod === "shipment" && <ReceiveShipment />}
        {mod === "bringup" && (
          <BringUpStorage sub={bringSub} onSub={setBringSub} serial={serial} onSerial={setSerial}
            onRetest={(s) => { setMod("repair"); setRepairSub("retest"); setSerial(s); }} />
        )}
        {mod === "deployment" && <Deployment />}
        {mod === "repair" && <RepairQuarantine sub={repairSub} onSub={setRepairSub} serial={serial} onSerial={setSerial} />}
      </main>
    </AccessGuard>
  );
}
