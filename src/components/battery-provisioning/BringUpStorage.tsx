"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useBatteryProvisioningStore } from "@/store/battery-provisioning";
import { useBatteries, useShipments } from "@/components/battery-tracking/use-batteries";
import { CHARGE_DUE_DAYS, WAREHOUSES, fmtDay, type Warehouse } from "@/lib/mock/battery-provisioning";
import type { BatteryRecord } from "@/lib/mock/battery-tracking";
import {
  BRINGUP_CHECKLIST, NOTES_MAX, bringUpCheck, checkNotes, checkReceivedOn, checklistDone, completeBringUp, failBringUp,
  newBattery, recharge, registerStorage, storageCheck, storageDays,
} from "@/lib/battery-provisioning/rules";
import { BatteryCard, Blocked, Checklist, ReadOnlyNote, Section, SerialField, SuccessModal, errCls, hintCls, inputCls, labelCls, useActor, useBatteryBySerial, useCanAct } from "./shared";

export type BringUpSub = "bringup" | "storage";

/** Screen 2: Battery Bring Up and Register for Storage. */
export function BringUpStorage({ sub, onSub, serial, onSerial, onRetest }: {
  sub: BringUpSub; onSub: (s: BringUpSub) => void; serial: string | null; onSerial: (s: string | null) => void; onRetest: (serial: string) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Tabs className="max-w-md" active={sub} onChange={(k) => { onSub(k as BringUpSub); onSerial(null); }}
        tabs={[{ key: "bringup", label: "Battery Bring Up" }, { key: "storage", label: "Register for Storage" }]} />
      {!useCanAct() && <ReadOnlyNote />}
      {sub === "bringup"
        ? <BringUp key={`b-${serial}`} serial={serial} onSerial={onSerial} toStorage={(s) => { onSub("storage"); onSerial(s); }} onRetest={onRetest} />
        : <Storage key={`s-${serial}`} serial={serial} onSerial={onSerial} />}
    </div>
  );
}

function BringUp({ serial, onSerial, toStorage, onRetest }: { serial: string | null; onSerial: (s: string | null) => void; toStorage: (s: string) => void; onRetest: (s: string) => void }) {
  const canAct = useCanAct();
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const { battery } = useBatteryBySerial(serial);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [quarantining, setQuarantining] = useState(false);
  const [qNotes, setQNotes] = useState("");
  const [qTried, setQTried] = useState(false);
  const [done, setDone] = useState<{ serial: string; step: 1 | 2 } | null>(null);

  const data = useBatteries();
  // A serial the system has never seen gets its record, in Pre-bring-up, as soon as it's entered (Screen 2.1, AC-2.1).
  const find = (s: string) => {
    if (canAct && data && !data.rows.some((b) => b.serialNo === s)) {
      save(newBattery(s, actor()));
      toast.info("New battery created", `${s} is in Pre-bring-up. This is its Bring-up 1/2.`);
    }
    onSerial(s);
  };
  const check = serial ? bringUpCheck(battery) : null;
  const notesErr = checkNotes(notes, { required: false });
  const qErr = checkNotes(qNotes, { required: true, minWords: 5 });

  const current = (): BatteryRecord => battery ?? newBattery(serial!, actor());

  const complete = () => {
    if (!check?.ok || !canAct || !checklistDone(BRINGUP_CHECKLIST, ticked) || notesErr) return;
    save(completeBringUp(current(), check.value, notes, actor()));
    setDone({ serial: serial!, step: check.value });
  };
  const moveToQuarantine = () => {
    setQTried(true);
    if (!check?.ok || !canAct || qErr) return;
    save(failBringUp(current(), check.value, qNotes, actor()));
    toast.success("Moved to quarantine", `${serial} failed Bring-up ${check.value}/2.`);
    setQuarantining(false);
    onSerial(null);
  };

  return (
    <Section title="Battery Bring Up" hint="The step is decided by the battery: 1/2 the first time, 2/2 when it comes back from storage.">
      <SerialField id="bu-serial" initial={serial ?? ""} found={serial} onFind={find} onClear={() => onSerial(null)} />
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} step={check.ok ? `Bring-up ${check.value}/2` : undefined} />
          {!check.ok ? (
            <Blocked message={check.message} action={
              check.shortcut === "storage" ? <Button size="sm" variant="teal" onClick={() => toStorage(serial)}>Register for Storage</Button>
              : check.shortcut === "retest" ? <Button size="sm" variant="teal" onClick={() => onRetest(serial)}>Repair & Retest</Button>
              : undefined
            } />
          ) : (
            <>
              <Checklist items={BRINGUP_CHECKLIST} ticked={ticked} onChange={setTicked} disabled={!canAct} />
              <div>
                <label htmlFor="bu-notes" className={labelCls}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
                <textarea id="bu-notes" rows={2} maxLength={NOTES_MAX + 50} value={notes} disabled={!canAct} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
                {notesErr && <p className={errCls}>{notesErr}</p>}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!checklistDone(BRINGUP_CHECKLIST, ticked) && <p className="mr-auto text-xs text-slate-400">Tick every item to complete the bring-up.</p>}
                <Button variant="outline" disabled={!canAct} onClick={() => { setQTried(false); setQuarantining(true); }}>Move to Quarantine</Button>
                <Button variant="primary" disabled={!canAct || !checklistDone(BRINGUP_CHECKLIST, ticked) || !!notesErr} onClick={complete}>Complete Bring Up</Button>
              </div>
            </>
          )}
        </>
      )}

      <Modal open={quarantining} onClose={() => setQuarantining(false)} title="Move to Quarantine">
        <form noValidate onSubmit={(e) => { e.preventDefault(); moveToQuarantine(); }} className="space-y-4">
          <p className="text-sm text-slate-600">{serial} failed its bring-up and goes to Quarantine. Say what went wrong.</p>
          <div>
            <label htmlFor="bu-qnotes" className={labelCls}>Notes (at least 5 words)</label>
            <textarea id="bu-qnotes" rows={3} autoFocus value={qNotes} onChange={(e) => setQNotes(e.target.value)} className={cn(inputCls, qTried && qErr && "border-red-300")} />
            {qTried && qErr && <p className={errCls}>{qErr}</p>}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setQuarantining(false)}>Cancel</Button>
            <Button type="submit" variant="danger">Move to Quarantine</Button>
          </div>
        </form>
      </Modal>

      <SuccessModal
        open={!!done}
        title={done?.step === 1 ? "Bring-up 1/2 complete — register battery for storage" : "Battery Ready for Deployment"}
        onClose={() => { setDone(null); onSerial(null); }}
        actions={done?.step === 1 ? (
          <>
            <Button variant="ghost" onClick={() => { setDone(null); onSerial(null); }}>Later</Button>
            <Button variant="primary" onClick={() => { const s = done.serial; setDone(null); toStorage(s); }}>Register for Storage</Button>
          </>
        ) : undefined}
      >
        <p>
          <span className="font-mono">{done?.serial}</span> is now {done?.step === 1 ? "Deployment-ready 1/2. The next step is to register it for storage." : "Deployment-ready 2/2. It turns Active once it's detected in a bike or swap station."}
        </p>
      </SuccessModal>
    </Section>
  );
}

function Storage({ serial, onSerial }: { serial: string | null; onSerial: (s: string | null) => void }) {
  const canAct = useCanAct();
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const shipments = useShipments() ?? [];
  const { battery } = useBatteryBySerial(serial);
  const [shipNo, setShipNo] = useState("");
  const [warehouse, setWarehouse] = useState<Warehouse | "">("");
  const [received, setReceived] = useState("");
  const [charged, setCharged] = useState(false);
  const [tried, setTried] = useState(false);
  // "Today" for this form, read once when it opens (rendering mustn't read the clock).
  const [now] = useState(() => Date.now());

  const check = serial ? storageCheck(battery) : null;
  const shipment = shipments.find((s) => s.number.toLowerCase() === shipNo.trim().toLowerCase());
  const todayIso = new Date(now).toISOString().slice(0, 10);
  const days = battery ? storageDays(battery.storage, now) : null;

  const pickShipment = (n: string) => {
    setShipNo(n);
    const s = shipments.find((x) => x.number.toLowerCase() === n.trim().toLowerCase());
    if (s) {
      // Defaults from the shipment: its warehouse, and its registration day as Date Received.
      setWarehouse(s.warehouse);
      setReceived(new Date(Math.min(s.registeredAt, Date.now())).toISOString().slice(0, 10));
    }
  };

  const errors = check?.ok && check.value === "first" ? {
    shipment: !shipNo.trim() ? "Choose the shipment." : !shipment ? "No shipment has this number. Register it in Receive Shipment first." : null,
    warehouse: warehouse ? null : "Choose the warehouse.",
    received: checkReceivedOn(received, now),
  } : { shipment: null, warehouse: null, received: null };
  const bad = Object.values(errors).some(Boolean);

  const submit = () => {
    setTried(true);
    if (!check?.ok || !battery || !canAct) return;
    if (check.value === "recharge") {
      if (!charged) return;
      save(recharge(battery, actor()));
      toast.success("Storage charge logged", `${serial}: Days since last charge reset to 0.`);
    } else {
      if (bad || !shipment) return;
      save(registerStorage(battery, { shipment, warehouse: warehouse as Warehouse, receivedOn: Date.parse(`${received}T00:00:00Z`), charged }, actor()));
      toast.success("Registered for storage", `${serial} is now in Register for Storage/charging.`);
    }
    onSerial(null);
  };

  return (
    <Section title="Register for Storage" hint={`After Bring-up 1/2, and again each time a stored battery is recharged. A stored battery is Charge due after ${CHARGE_DUE_DAYS} days without a charge.`}>
      <SerialField id="st-serial" initial={serial ?? ""} found={serial} onFind={(s) => { setTried(false); setCharged(false); onSerial(s); }} onClear={() => onSerial(null)} />
      {!serial && <ChargeDueList onPick={(s) => { setTried(false); setCharged(false); onSerial(s); }} />}
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} step={check.ok ? (check.value === "first" ? "First registration" : "Recharge") : undefined} />
          {!check.ok ? <Blocked message={check.message} /> : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
              {check.value === "first" ? (
                <fieldset disabled={!canAct} className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="st-ship" className={labelCls}>Shipment</label>
                    <input id="st-ship" list="st-ship-list" value={shipNo} onChange={(e) => pickShipment(e.target.value)} placeholder="Search by shipment number" className={cn(inputCls, "font-mono", tried && errors.shipment && "border-red-300")} />
                    <datalist id="st-ship-list">{shipments.map((s) => <option key={s.id} value={s.number}>{`${s.warehouse} · ${s.batteries} batteries`}</option>)}</datalist>
                    {tried && errors.shipment && <p className={errCls}>{errors.shipment}</p>}
                  </div>
                  <div>
                    <label htmlFor="st-wh" className={labelCls}>Warehouse</label>
                    <select id="st-wh" value={warehouse} onChange={(e) => setWarehouse(e.target.value as Warehouse)} className={cn(inputCls, tried && errors.warehouse && "border-red-300")}>
                      <option value="">Select your warehouse</option>
                      {WAREHOUSES.map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                    {tried && errors.warehouse && <p className={errCls}>{errors.warehouse}</p>}
                  </div>
                  <div>
                    <label htmlFor="st-date" className={labelCls}>Date Received</label>
                    <input id="st-date" type="date" max={todayIso} value={received} onChange={(e) => setReceived(e.target.value)} className={cn(inputCls, tried && errors.received && "border-red-300")} />
                    {tried && errors.received ? <p className={errCls}>{errors.received}</p> : <p className={hintCls}>Defaults to the shipment&apos;s registration date.</p>}
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                    <input type="checkbox" checked={charged} onChange={(e) => setCharged(e.target.checked)} />
                    Charging for Storage <span className="text-xs text-slate-400">(tick if charged to 100%)</span>
                  </label>
                  <p className="text-xs text-slate-500 sm:col-span-2">Days in Storage: --</p>
                </fieldset>
              ) : (
                <div className="space-y-3">
                  <dl className="grid gap-3 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-3">
                    <div><dt className="text-[11px] text-slate-400">Shipment</dt><dd className="font-mono text-slate-700">{battery?.shipment?.number ?? "–"}</dd></div>
                    <div><dt className="text-[11px] text-slate-400">Warehouse</dt><dd className="text-slate-700">{battery?.shipment?.warehouse ?? "–"}</dd></div>
                    <div><dt className="text-[11px] text-slate-400">Date Received</dt><dd className="text-slate-700">{battery?.shipment ? fmtDay(battery.shipment.receivedOn) : "–"}</dd></div>
                    <div><dt className="text-[11px] text-slate-400">Days in Storage</dt><dd className="text-slate-700">{days?.inStorage ?? "--"}</dd></div>
                    <div><dt className="text-[11px] text-slate-400">Days since last charge</dt><dd className={cn("text-slate-700", days?.due && "font-semibold text-orange-600")}>{days?.sinceCharge ?? "--"}{days?.due ? " (Charge due)" : ""}</dd></div>
                  </dl>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={charged} disabled={!canAct} onChange={(e) => setCharged(e.target.checked)} />
                    Charging for Storage <span className="text-xs text-slate-400">(required: charged to 100%)</span>
                  </label>
                </div>
              )}
              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={!canAct || (check.value === "recharge" && !charged)}>Register for Storage</Button>
              </div>
            </form>
          )}
        </>
      )}
    </Section>
  );
}

/** Screen 2.3: stored batteries past the charge limit, oldest charge first. A pick opens the recharge. */
function ChargeDueList({ onPick }: { onPick: (serial: string) => void }) {
  const canAct = useCanAct();
  const data = useBatteries();
  const due = (data?.rows ?? [])
    .filter((b) => b.status === "storage" && b.chargeDue)
    .sort((a, b) => (b.storage?.daysSinceCharge ?? 0) - (a.storage?.daysSinceCharge ?? 0));
  if (!data) return null;
  return (
    <div className="rounded-lg border border-orange-200 bg-orange-50/50">
      <div className="flex items-center justify-between gap-3 border-b border-orange-100 px-4 py-2.5">
        <p className="text-sm font-semibold text-orange-800">Charge due · {due.length}</p>
        <Link href="/battery-tracking?status=storage&flag=charge" className="text-xs font-semibold text-zeno-teal hover:underline">See in Battery Tracking</Link>
      </div>
      {due.length === 0 ? <p className="px-4 py-3 text-sm text-slate-500">Every stored battery has been charged in the last {CHARGE_DUE_DAYS} days.</p> : (
        <ul className="max-h-60 divide-y divide-orange-100 overflow-auto">
          {due.map((b) => (
            <li key={b.serialNo} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span>
                <span className="font-mono font-semibold text-slate-800">{b.serialNo}</span>
                <span className="ml-2 text-xs text-slate-500">{b.storage?.daysSinceCharge} days since last charge · {b.shipment?.warehouse ?? "–"}</span>
              </span>
              <Button size="sm" variant="outline" disabled={!canAct} onClick={() => onPick(b.serialNo)}>Recharge</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
