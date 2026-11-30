"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useBatteryProvisioningStore } from "@/store/battery-provisioning";
import { useBatteries } from "@/components/battery-tracking/use-batteries";
import { STATIONS, VEHICLES } from "@/lib/mock/battery-tracking";
import { STATUS_LABELS, fmtDay } from "@/lib/mock/battery-provisioning";
import { BRINGUP_ONLY_STATIONS, detect, type Detection } from "@/lib/battery-provisioning/rules";
import { BatteryCard, Section, SerialField, errCls, inputCls, labelCls, useBatteryBySerial, useCanAct } from "./shared";

/**
 * Deployment is automatic (PRD): a Deployment-ready 2/2 battery turns Active the
 * first time the Zeno backend reports it in a bike or a swap station. There's
 * no deploy button. The Portal has no telemetry, so "Report a detection" stands
 * in for the backend's event and runs the same rule.
 */
export function Deployment() {
  const data = useBatteries();
  const ready = useMemo(() => (data?.rows ?? []).filter((b) => b.status === "ready_2"), [data]);
  const recent = useMemo(
    () => (data?.rows ?? []).filter((b) => b.status === "active" && b.firstDeployedAt).sort((a, b) => (b.firstDeployedAt ?? 0) - (a.firstDeployedAt ?? 0)).slice(0, 5),
    [data],
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Callout variant="info" title="How a battery becomes Active">
        No one deploys a battery by hand. When the Zeno backend reports a Deployment-ready 2/2 battery inside a bike or a swap station, it turns Active on its own, and its asset, location and first deployment date are saved. Bring-up benches don&apos;t count.
      </Callout>

      <Section title={`Ready to deploy · ${ready.length}`} hint="Deployment-ready 2/2: these can go out to the network today.">
        {ready.length === 0 ? <p className="text-sm text-slate-400">No batteries are ready to deploy right now.</p> : (
          <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
            {ready.map((b) => (
              <li key={b.serialNo} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <Link href={`/battery-tracking/${encodeURIComponent(b.serialNo)}`} className="font-mono font-semibold text-slate-800 hover:underline">{b.serialNo}</Link>
                <span className="text-xs text-slate-500">{b.shipment?.warehouse ?? "–"} · Bring-up 2/2 {b.bringUp2 ? fmtDay(b.bringUp2.at) : "–"}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <ReportDetection />

      {recent.length > 0 && (
        <Section title="Latest first deployments">
          <ul className="divide-y divide-slate-100 text-sm">
            {recent.map((b) => (
              <li key={b.serialNo} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/battery-tracking/${encodeURIComponent(b.serialNo)}`} className="font-mono text-slate-800 hover:underline">{b.serialNo}</Link>
                <span className="text-xs text-slate-500">
                  {b.asset ? (b.asset.type === "vehicle" ? `Vehicle ${b.asset.vin}` : `Station ${b.asset.code}`) : "–"} · {fmtDay(b.firstDeployedAt!)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function ReportDetection() {
  const canAct = useCanAct();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const data = useBatteries();
  const [serial, setSerial] = useState<string | null>(null);
  const { battery } = useBatteryBySerial(serial);
  const [kind, setKind] = useState<"vehicle" | "station">("vehicle");
  const [target, setTarget] = useState("");
  const [tried, setTried] = useState(false);

  // The next free slot (1–8) at a station, from where batteries are now.
  const freeSlot = (code: string) => {
    const used = new Set((data?.rows ?? []).filter((b) => b.asset?.type === "station" && b.asset.code === code).map((b) => (b.asset as { slot: number }).slot));
    for (let s = 1; s <= 8; s++) if (!used.has(s)) return s;
    return null;
  };
  const err = !target ? (kind === "vehicle" ? "Choose the vehicle." : "Choose the station.") : kind === "station" && freeSlot(target) === null ? "Every slot at this station is taken." : null;

  const report = () => {
    setTried(true);
    if (!battery || !canAct || err) return;
    const d: Detection = kind === "vehicle" ? { type: "vehicle", vin: target } : { type: "station", code: target, slot: freeSlot(target)! };
    const { record, outcome } = detect(battery, d, Date.now());
    save(record);
    if (outcome === "activated") toast.success("Battery is now Active", `${battery.serialNo}: first deployment saved.`);
    else if (outcome === "review") toast.info("Detection logged, status unchanged", `${battery.serialNo} is ${STATUS_LABELS[battery.status]}. Flagged in its log for a check.`);
    else toast.info("Detection logged", `${battery.serialNo} stays ${STATUS_LABELS[record.status]}.`);
    setSerial(null);
    setTarget("");
    setTried(false);
  };

  return (
    <Section title="Report a detection (prototype)" hint="Stands in for the Zeno backend, which reports where each battery is. Use it to see what the system does.">
      <SerialField id="dp-serial" initial={serial ?? ""} found={serial} onFind={setSerial} onClear={() => setSerial(null)} />
      {serial && (
        <>
          <BatteryCard serial={serial} battery={battery} />
          {!battery ? <p className={errCls}>Battery not found. Check the serial number — a battery is created at its first Bring-up 1/2.</p> : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); report(); }} className="space-y-4">
              <fieldset disabled={!canAct} className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className={labelCls}>Detected in</p>
                  <div className="flex gap-2">
                    {(["vehicle", "station"] as const).map((k) => (
                      <label key={k} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", kind === k ? "border-[#003B49] bg-[#003B49]/[0.04]" : "border-slate-200")}>
                        <input type="radio" name="dp-kind" checked={kind === k} onChange={() => { setKind(k); setTarget(""); }} /> {k === "vehicle" ? "A bike" : "A swap station"}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="dp-target" className={labelCls}>{kind === "vehicle" ? "Vehicle (VIN)" : "Station"}</label>
                  <select id="dp-target" value={target} onChange={(e) => setTarget(e.target.value)} className={cn(inputCls, tried && err && "border-red-300")}>
                    <option value="">Choose…</option>
                    {kind === "vehicle"
                      ? VEHICLES.map((v) => <option key={v.vin} value={v.vin}>{v.vin} · {v.plate}</option>)
                      : <>
                          <optgroup label="Network stations">{STATIONS.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.shortAddress}</option>)}</optgroup>
                          <optgroup label="Bring-up only (never activates)">{BRINGUP_ONLY_STATIONS.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</optgroup>
                        </>}
                  </select>
                  {tried && err && <p className={errCls}>{err}</p>}
                </div>
              </fieldset>
              <p className="text-xs text-slate-500">
                {battery.status === "ready_2"
                  ? "Deployment-ready 2/2: a bike or a network station makes it Active."
                  : `Status ${STATUS_LABELS[battery.status]}: the detection is logged and the status stays.`}
              </p>
              <div className="flex justify-end"><Button type="submit" variant="primary" disabled={!canAct}>Report detection</Button></div>
            </form>
          )}
        </>
      )}
    </Section>
  );
}
