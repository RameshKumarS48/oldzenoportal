"use client";

import { History } from "lucide-react";
import { useVehicleProvisioningStore } from "@/store/vehicle-provisioning";
import { EVENT_LABELS, STATUS_TEXT } from "@/lib/vehicle-provisioning/rules";
import type { AssetVehicle } from "@/store/asset-tracking";

const fmt = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** The bike's provisioning history, newest first, plus the components linked at Bring-Up. */
export function BikeLog({ vehicle }: { vehicle: AssetVehicle }) {
  const events = useVehicleProvisioningStore((s) => s.logs[vehicle.vin]) ?? [];
  const parts = [
    ["Chassis", vehicle.chassisId], ["VCU ICCID", vehicle.vcuIccid], ["EVCC", vehicle.evccId], ["Motor", vehicle.motorId],
  ].filter(([, v]) => v) as [string, string][];
  return (
    <div className="bg-white border border-slate-200 rounded-xl">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
        <History className="h-4 w-4 text-slate-400" aria-hidden />
        <h2 className="text-sm font-semibold text-slate-800">Bike log</h2>
        <span className="ml-auto text-xs text-slate-400">{STATUS_TEXT[vehicle.status]}</span>
      </div>
      {parts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-slate-100 px-5 py-3 text-xs">
          {parts.map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd className="font-mono text-slate-700 [overflow-wrap:anywhere]">{v}</dd></div>
          ))}
        </dl>
      )}
      {events.length === 0 ? (
        <p className="px-5 py-4 text-xs text-slate-400">Nothing provisioned in the Portal yet. Actions from the Provision vehicle panel show here.</p>
      ) : (
        <ol className="max-h-80 divide-y divide-slate-100 overflow-auto">
          {events.map((e, i) => (
            <li key={i} className="px-5 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">{EVENT_LABELS[e.type]}{e.to ? ` · ${e.from ? `${STATUS_TEXT[e.from]} → ` : ""}${STATUS_TEXT[e.to]}` : ""}</span>
                <span className="shrink-0 text-slate-400">{fmt(e.at)}</span>
              </div>
              <p className="mt-0.5 text-slate-600 [overflow-wrap:anywhere]">{e.text}</p>
              <p className="mt-0.5 text-slate-400">{e.who}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
