"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccess } from "@/lib/access";
import { VehicleProvisioningPanel } from "@/components/vehicle-provisioning/VehicleProvisioningPanel";
import { BatteryProvisioningPanel } from "@/components/battery-provisioning/BatteryProvisioningPanel";

/**
 * The provisioning CTA in Vehicle / Battery Tracking's top bar (fixed, so it
 * stays in view while the list scrolls). Only roles that can write the module
 * see it (RBAC: Super Admin and Internal User); for everyone else there's no
 * button and no panel. It opens provisioning in a side panel over the list.
 */
export function ProvisionCta({ kind }: { kind: "vehicle" | "battery" }) {
  const { canWrite } = useAccess();
  const [open, setOpen] = useState(false);
  if (!canWrite(kind === "vehicle" ? "scanner" : "batteries")) return null;
  return (
    <>
      <Button size="sm" variant="primary" className="ml-4" onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> {kind === "vehicle" ? "Provision vehicle" : "Provision battery"}
      </Button>
      {kind === "vehicle"
        ? <VehicleProvisioningPanel open={open} onClose={() => setOpen(false)} />
        : <BatteryProvisioningPanel open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
