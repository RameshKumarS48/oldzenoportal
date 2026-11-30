"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useBatteryProvisioningStore } from "@/store/battery-provisioning";
import {
  MAINTENANCE_TYPES, QUARANTINE_REASONS, RETIRED_TYPES, STATUS_LABELS, returnsTo,
  type MaintenanceType, type QuarantineReason, type RetiredType,
} from "@/lib/mock/battery-provisioning";
import type { BatteryRecord } from "@/lib/mock/battery-tracking";
import {
  NOTES_MAX, QUARANTINE_CHECKLIST, REPAIR_CHECKLIST, RETIRE_WORD, checkMaintenance, checkNotes, checkReasons, checklistDone,
  completeQuarantine, completeRepair, quarantine, quarantineCheck, repairCheck, retestCheck, retire, retireCheck, retireConfirmed, sendForRepair,
  type RepairDone,
} from "@/lib/battery-provisioning/rules";
import { BatteryCard, Blocked, Checklist, MultiChoice, ReadOnlyNote, Section, SerialField, errCls, inputCls, labelCls, useActor, useBatteryBySerial, useCanAct } from "./shared";

export type RepairSub = "repair" | "quarantine" | "retest" | "retire";

/** Screen 4: Repair & Maintenance · Quarantine · Repair & Retest · Retire Battery. */
export function RepairQuarantine({ sub, onSub, serial, onSerial }: {
  sub: RepairSub; onSub: (s: RepairSub) => void; serial: string | null; onSerial: (s: string | null) => void;
}) {
  const go = (s: RepairSub, serialNo: string | null) => { onSub(s); onSerial(serialNo); };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Tabs active={sub} onChange={(k) => go(k as RepairSub, null)}
        tabs={[{ key: "repair", label: "Repair & Maintenance" }, { key: "quarantine", label: "Quarantine" }, { key: "retest", label: "Repair & Retest" }, { key: "retire", label: "Retire Battery" }]} />
      {!useCanAct() && <ReadOnlyNote />}
      {sub === "repair" && <Repair key={`r-${serial}`} serial={serial} onSerial={onSerial} go={go} />}
      {sub === "quarantine" && <Quarantine key={`q-${serial}`} serial={serial} onSerial={onSerial} />}
      {sub === "retest" && <Retest key={`t-${serial}`} serial={serial} onSerial={onSerial} />}
      {sub === "retire" && <Retire key={`x-${serial}`} serial={serial} onSerial={onSerial} />}
    </div>
  );
}

type Props = { serial: string | null; onSerial: (s: string | null) => void };

function Repair({ serial, onSerial, go }: Props & { go: (s: RepairSub, serial: string | null) => void }) {
  const canAct = useCanAct();
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const { battery } = useBatteryBySerial(serial);
  const [types, setTypes] = useState<MaintenanceType[]>([]);
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const check = serial ? repairCheck(battery) : null;
  const typesErr = checkMaintenance(types, notes);
  const notesErr = checkNotes(notes, { required: false });

  const submit = () => {
    setTried(true);
    if (!check?.ok || !battery || !canAct || typesErr || notesErr) return;
    save(sendForRepair(battery, types, notes, actor()));
    toast.success("Sent for repair", `${serial} is ${STATUS_LABELS[battery.status]} (Repair in progress).`);
    onSerial(null);
  };

  return (
    <Section title="Repair & Maintenance" hint="Short fixes. The battery keeps its status and shows Repair in progress until the repair is completed in Repair & Retest.">
      <SerialField id="rp-serial" initial={serial ?? ""} found={serial} onFind={(s) => { setTried(false); onSerial(s); }} onClear={() => onSerial(null)} />
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} />
          {!check.ok ? <Blocked message={check.message} action={check.shortcut === "retest" ? <Button size="sm" variant="teal" onClick={() => go("retest", serial)}>Repair & Retest</Button> : undefined} /> : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
              <MultiChoice legend="Maintenance type (one or more)" options={MAINTENANCE_TYPES} value={types} onChange={setTypes} disabled={!canAct} error={tried ? typesErr : null} />
              <div>
                <label htmlFor="rp-notes" className={labelCls}>Other / Notes {types.includes("Other") ? "(required for Other)" : <span className="font-normal text-slate-400">(optional)</span>}</label>
                <textarea id="rp-notes" rows={2} value={notes} disabled={!canAct} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
                <p className="mt-1 text-right text-[11px] text-slate-400">{notes.trim().length}/{NOTES_MAX}</p>
                {notesErr && <p className={errCls}>{notesErr}</p>}
              </div>
              <div className="flex justify-end"><Button type="submit" variant="primary" disabled={!canAct}>Send for repair</Button></div>
            </form>
          )}
        </>
      )}
    </Section>
  );
}

function Quarantine({ serial, onSerial }: Props) {
  const canAct = useCanAct();
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const { battery } = useBatteryBySerial(serial);
  const [reasons, setReasons] = useState<QuarantineReason[]>([]);
  const [other, setOther] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const check = serial ? quarantineCheck(battery, serial) : null;
  const reasonsErr = checkReasons(reasons, other);
  const notesErr = checkNotes(notes, { required: true, minWords: 5 });

  const submit = () => {
    setTried(true);
    if (!check?.ok || !battery || !canAct || reasonsErr || notesErr) return;
    save(quarantine(battery, reasons, other, notes, actor()));
    toast.success("Battery quarantined", battery.openRepair ? `${serial}: its open repair was closed.` : `${serial} is in Quarantine.`);
    onSerial(null);
  };

  return (
    <Section title="Quarantine" hint="Something is wrong: pull the battery out. Its status before quarantine decides where it goes after a successful repair.">
      <SerialField id="qt-serial" initial={serial ?? ""} found={serial} onFind={(s) => { setTried(false); onSerial(s); }} onClear={() => onSerial(null)} />
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} />
          {!check.ok ? <Blocked message={check.message} /> : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
              {battery?.openRepair && <p className="text-xs text-amber-700">This battery has an open repair. Quarantining it closes the repair automatically.</p>}
              <MultiChoice legend="Reason (one or more)" options={QUARANTINE_REASONS} value={reasons} onChange={setReasons} disabled={!canAct} error={tried ? reasonsErr : null} />
              {reasons.includes("Other") && (
                <div>
                  <label htmlFor="qt-other" className={labelCls}>Other reason</label>
                  <input id="qt-other" maxLength={200} value={other} disabled={!canAct} onChange={(e) => setOther(e.target.value)} className={inputCls} />
                </div>
              )}
              <div>
                <label htmlFor="qt-notes" className={labelCls}>Notes (required, at least 5 words)</label>
                <textarea id="qt-notes" rows={3} value={notes} disabled={!canAct} onChange={(e) => setNotes(e.target.value)} className={cn(inputCls, tried && notesErr && "border-red-300")} />
                {tried && notesErr && <p className={errCls}>{notesErr}</p>}
              </div>
              <div className="flex justify-end"><Button type="submit" variant="danger" disabled={!canAct}>Quarantine</Button></div>
            </form>
          )}
        </>
      )}
    </Section>
  );
}

function RepairCompleteFields({ done, setDone, items, ticked, setTicked, tried, disabled }: {
  done: RepairDone; setDone: (d: RepairDone) => void; items: readonly string[]; ticked: Set<string>; setTicked: (s: Set<string>) => void; tried: boolean; disabled: boolean;
}) {
  const perfErr = !done.performed.trim() ? "Say what was repaired." : null;
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="rc-perf" className={labelCls}>Repair performed</label>
        <input id="rc-perf" value={done.performed} disabled={disabled} onChange={(e) => setDone({ ...done, performed: e.target.value })} className={cn(inputCls, tried && perfErr && "border-red-300")} />
        {tried && perfErr && <p className={errCls}>{perfErr}</p>}
      </div>
      <div>
        <label htmlFor="rc-parts" className={labelCls}>Parts Replaced <span className="font-normal text-slate-400">(optional)</span></label>
        <input id="rc-parts" value={done.parts} disabled={disabled} onChange={(e) => setDone({ ...done, parts: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label htmlFor="rc-notes" className={labelCls}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
        <textarea id="rc-notes" rows={2} value={done.notes} disabled={disabled} onChange={(e) => setDone({ ...done, notes: e.target.value })} className={inputCls} />
      </div>
      <Checklist items={items} ticked={ticked} onChange={setTicked} disabled={disabled} />
    </div>
  );
}

function Retest({ serial, onSerial }: Props) {
  const canAct = useCanAct();
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const { battery } = useBatteryBySerial(serial);
  const [stage, setStage] = useState<1 | 2>(1);
  const [addTypes, setAddTypes] = useState<MaintenanceType[]>([]);
  const [addNotes, setAddNotes] = useState("");
  const [done, setDone] = useState<RepairDone>({ performed: "", parts: "", notes: "" });
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [tried, setTried] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const check = serial ? retestCheck(battery) : null;
  const path = check?.ok ? check.value : null;
  const items = path === "repair" ? REPAIR_CHECKLIST : QUARANTINE_CHECKLIST;
  const ready = checklistDone(items, ticked) && !!done.performed.trim();

  const finish = () => {
    setTried(true);
    if (!battery || !path || !canAct || !ready) return;
    if (path === "repair") {
      save(completeRepair(battery, addTypes, addNotes, done, actor()));
      toast.success("Repair complete", `${serial}: Repair in progress cleared, status unchanged.`);
    } else {
      const to = returnsTo(battery.quarantine?.statusBefore ?? "ready_2");
      save(completeQuarantine(battery, done, actor()));
      toast.success("Quarantine repair complete", `${serial} is back to ${STATUS_LABELS[to]}.`);
    }
    onSerial(null);
  };

  return (
    <Section title="Repair & Retest" hint="Opens the right path for the battery: its open repair, or its quarantine.">
      <SerialField id="rt-serial" initial={serial ?? ""} found={serial} onFind={(s) => { setStage(1); setTried(false); setTicked(new Set()); onSerial(s); }} onClear={() => onSerial(null)} />
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} step={path === "repair" ? "Repair path" : path === "quarantine" ? "Quarantine path" : undefined} />
          {!check.ok ? <Blocked message={check.message} /> : stage === 1 ? (
            <div className="space-y-4">
              {path === "repair" && battery?.openRepair && (
                <>
                  <Recorded rows={[["Maintenance types", battery.openRepair.types.join(", ")], ["Notes", battery.openRepair.notes || "–"], ["Sent by", battery.openRepair.by]]} />
                  <MultiChoice legend="Add maintenance types (optional)" options={MAINTENANCE_TYPES.filter((t) => !battery.openRepair!.types.includes(t))} value={addTypes} onChange={setAddTypes} disabled={!canAct} />
                  <div>
                    <label htmlFor="rt-add" className={labelCls}>Add notes <span className="font-normal text-slate-400">(optional)</span></label>
                    <textarea id="rt-add" rows={2} value={addNotes} disabled={!canAct} onChange={(e) => setAddNotes(e.target.value)} className={inputCls} />
                  </div>
                  <div className="flex justify-end"><Button variant="primary" disabled={!canAct} onClick={() => setStage(2)}>Complete the repair</Button></div>
                </>
              )}
              {path === "quarantine" && battery?.quarantine && (
                <>
                  <Recorded rows={[
                    ["Reasons", battery.quarantine.reasons.join(", ") || "Failed bring-up"],
                    ["Notes", battery.quarantine.notes || "–"],
                    ["Status before quarantine", STATUS_LABELS[battery.quarantine.statusBefore]],
                    ["After a successful repair", STATUS_LABELS[returnsTo(battery.quarantine.statusBefore)]],
                  ]} />
                  <div className="flex justify-end"><Button variant="primary" disabled={!canAct} onClick={() => setStage(2)}>Complete Quarantine</Button></div>
                </>
              )}
            </div>
          ) : (
            <form noValidate onSubmit={(e) => { e.preventDefault(); finish(); }} className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-800">{path === "repair" ? "Repair Complete" : "Quarantine Complete"}</h3>
              <RepairCompleteFields done={done} setDone={setDone} items={items} ticked={ticked} setTicked={setTicked} tried={tried} disabled={!canAct} />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="ghost" className="mr-auto" onClick={() => setStage(1)}>Back</Button>
                {path === "quarantine" && <Button type="button" variant="outline" disabled={!canAct} onClick={() => setRetiring(true)}>Retire Battery</Button>}
                <Button type="submit" variant="primary" disabled={!canAct || !checklistDone(items, ticked)}>Repair Complete</Button>
              </div>
              <p className="text-xs text-slate-400">If the battery fails the retest, {path === "repair" ? "move it to Quarantine instead." : "leave it in Quarantine (nothing is saved) or retire it."}</p>
            </form>
          )}
        </>
      )}
      {retiring && battery && <RetireDialog battery={battery} onClose={() => setRetiring(false)} onDone={() => { setRetiring(false); onSerial(null); }} />}
    </Section>
  );
}

function Recorded({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-[auto,1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-xs text-slate-400">{k}</dt>
          <dd className="text-slate-700">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Retire({ serial, onSerial }: Props) {
  const canAct = useCanAct();
  const { battery } = useBatteryBySerial(serial);
  const [open, setOpen] = useState(false);
  const check = serial ? retireCheck(battery) : null;
  return (
    <Section title="Retire a battery" hint="Only quarantined batteries can be retired. Retired is final.">
      <SerialField id="rr-serial" initial={serial ?? ""} found={serial} onFind={onSerial} onClear={() => onSerial(null)} />
      {serial && check && (
        <>
          <BatteryCard serial={serial} battery={battery} />
          {!check.ok ? <Blocked message={check.message} /> : (
            <div className="flex justify-end"><Button variant="danger" disabled={!canAct} onClick={() => setOpen(true)}>Retire Battery</Button></div>
          )}
        </>
      )}
      {open && battery && <RetireDialog battery={battery} onClose={() => setOpen(false)} onDone={() => { setOpen(false); onSerial(null); }} />}
    </Section>
  );
}

/** Screen 4.4: retired type, notes, then type RETIRE to confirm. */
function RetireDialog({ battery, onClose, onDone }: { battery: BatteryRecord; onClose: () => void; onDone: () => void }) {
  const actor = useActor();
  const save = useBatteryProvisioningStore((s) => s.saveBattery);
  const [type, setType] = useState<RetiredType | "">("");
  const [notes, setNotes] = useState("");
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  const notesErr = checkNotes(notes, { required: false });
  const typeErr = type ? null : "Choose the retired type.";

  const confirm = () => {
    setTried(true);
    if (typeErr || notesErr || !retireConfirmed(typed)) return;
    save(retire(battery, type as RetiredType, notes, actor()));
    toast.success("Battery retired", `${battery.serialNo} is Retired. No further actions.`);
    onDone();
  };

  return (
    <Modal open onClose={onClose} title={`Retire ${battery.serialNo}`}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); confirm(); }} className="space-y-4">
        <fieldset>
          <legend className={labelCls}>Retired type</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {RETIRED_TYPES.map((t) => (
              <label key={t} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", type === t ? "border-[#003B49] bg-[#003B49]/[0.04]" : "border-slate-200")}>
                <input type="radio" name="retired-type" checked={type === t} onChange={() => setType(t)} /> {t}
              </label>
            ))}
          </div>
          {tried && typeErr && <p className={errCls}>{typeErr}</p>}
        </fieldset>
        <div>
          <label htmlFor="rr-notes" className={labelCls}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
          <textarea id="rr-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
          {notesErr && <p className={errCls}>{notesErr}</p>}
        </div>
        <div className="rounded-lg bg-red-50 p-3">
          <label htmlFor="rr-confirm" className="mb-1 block text-xs font-semibold text-red-800">Are you sure you want to retire this battery? Type {RETIRE_WORD} to confirm.</label>
          <input id="rr-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={cn(inputCls, "font-mono")} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={!retireConfirmed(typed)}>Confirm</Button>
        </div>
      </form>
    </Modal>
  );
}
