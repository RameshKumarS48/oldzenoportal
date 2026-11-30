"use client";

import { useState } from "react";
import { SidePanel } from "@/components/ui/SidePanel";
import { Tabs } from "@/components/ui/tabs";
import { ReceiveShipment } from "./ReceiveShipment";
import { BringUpStorage, type BringUpSub } from "./BringUpStorage";
import { RepairQuarantine, type RepairSub } from "./RepairQuarantine";
import { Deployment } from "./Deployment";

type Module = "shipment" | "bringup" | "deployment" | "repair";

/**
 * Battery provisioning, opened from Battery Tracking's "Provision battery" CTA:
 * the ops app's Battery Onboarding module with serials typed in instead of
 * scanned. The list behind the panel shows every change as it's saved.
 */
export function BatteryProvisioningPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mod, setMod] = useState<Module>("bringup");
  const [bringSub, setBringSub] = useState<BringUpSub>("bringup");
  const [repairSub, setRepairSub] = useState<RepairSub>("repair");
  const [serial, setSerial] = useState<string | null>(null);

  return (
    <SidePanel open={open} onClose={onClose} title="Provision battery" subtitle="No scanning in the Portal: type the serial printed on the battery.">
      <Tabs
        active={mod}
        onChange={(k) => { setMod(k as Module); setSerial(null); }}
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
    </SidePanel>
  );
}
