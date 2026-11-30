"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, CheckCircle2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Modal } from "@/components/ui/modal";
import { useAuthStore } from "@/store/auth";
import { useAccess } from "@/lib/access";
import { useBatteries } from "@/components/battery-tracking/use-batteries";
import { statusText } from "@/lib/mock/battery-provisioning";
import type { BatteryRecord } from "@/lib/mock/battery-tracking";
import { checkSerial, normSerial, type Actor } from "@/lib/battery-provisioning/rules";

export const inputCls = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#003B49] focus:outline-none focus:ring-2 focus:ring-[#003B49]/20 disabled:bg-slate-50 disabled:text-slate-500";
export const labelCls = "mb-1 block text-xs font-semibold text-slate-600";
export const errCls = "mt-1 text-[11px] text-red-600";
export const hintCls = "mt-1 text-[11px] text-slate-400";

/** Who is acting and when: every action is logged with the signed-in user. */
export function useActor(): () => Actor {
  const name = useAuthStore((s) => s.user?.name ?? "Zeno");
  return () => ({ who: name, now: Date.now() });
}

/** Can this person carry out actions, or only look? */
export function useCanAct(): boolean {
  return useAccess().canWrite("batteries");
}

/** A battery by serial, with every Battery Provisioning change applied. Undefined = not in the system. */
export function useBatteryBySerial(serial: string | null): { battery: BatteryRecord | undefined; loading: boolean } {
  const data = useBatteries();
  if (!data || !serial) return { battery: undefined, loading: !data };
  return { battery: data.rows.find((b) => b.serialNo === serial), loading: false };
}

/**
 * The "Battery QR" field. The ops app scans it; the Portal takes it typed in.
 * Find checks the rules for this screen before anything else can be filled in.
 */
export function SerialField({ id, initial, onFind, onClear, found }: {
  id: string;
  initial?: string;
  onFind: (serial: string) => void;
  onClear: () => void;
  found: string | null;
}) {
  const [value, setValue] = useState(initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const err = checkSerial(value);
    setError(err);
    if (!err) onFind(normSerial(value));
  };
  return (
    <div>
      <label htmlFor={id} className={labelCls}>Battery serial number</label>
      <div className="flex gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => { setValue(e.target.value); if (found) onClear(); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }}
          placeholder="Type the serial, e.g. 2ME9YBSP1C002378"
          autoComplete="off"
          className={cn(inputCls, "font-mono", error && "border-red-300")}
        />
        <Button type="button" variant="teal" onClick={submit}>
          <Search className="h-4 w-4" /> Find
        </Button>
      </div>
      {error ? <p className={errCls}>{error}</p> : <p className={hintCls}>No scanning in the Portal: type the serial printed on the battery.</p>}
    </div>
  );
}

/** What the found battery is, before the form opens. */
export function BatteryCard({ serial, battery, step }: { serial: string; battery: BatteryRecord | undefined; step?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
      <div className="min-w-0">
        <p className="font-mono text-sm font-semibold text-slate-800">{serial}</p>
        <p className="text-xs text-slate-500">
          {battery ? <>Current status: <span className="font-medium text-slate-700">{statusText(battery)}</span></> : "Not in the system yet"}
        </p>
      </div>
      <div className="flex items-center gap-3">
        {step && <span className="rounded-full bg-[#003B49] px-2.5 py-1 text-[11px] font-semibold text-white">{step}</span>}
        {battery && (
          <Link href={`/battery-tracking/${encodeURIComponent(serial)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-zeno-teal hover:underline">
            Battery details <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** An action that isn't allowed for this battery: the reason, and where to go instead. */
export function Blocked({ message, action }: { message: string; action?: React.ReactNode }) {
  return <Callout variant="warning" role="alert" title="Not allowed for this battery" action={action}>{message}</Callout>;
}

export function ReadOnlyNote() {
  return <Callout variant="info">You can look up batteries and shipments, but only Super Admins and Internal Users can make changes.</Callout>;
}

/** A tick list: the CTA it guards stays disabled until every item is ticked. */
export function Checklist({ items, ticked, onChange, disabled }: {
  items: readonly string[]; ticked: Set<string>; onChange: (next: Set<string>) => void; disabled?: boolean;
}) {
  const toggle = (i: string) => { const n = new Set(ticked); if (n.has(i)) n.delete(i); else n.add(i); onChange(n); };
  return (
    <fieldset>
      <legend className={labelCls}>Checklist <span className="font-normal text-slate-400">({ticked.size} of {items.length})</span></legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {items.map((i) => (
          <label key={i} className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm", ticked.has(i) ? "border-emerald-200 bg-emerald-50/60 text-slate-800" : "border-slate-200 text-slate-600", disabled && "cursor-not-allowed opacity-60")}>
            <input type="checkbox" className="sr-only" checked={ticked.has(i)} disabled={disabled} onChange={() => toggle(i)} />
            <span aria-hidden className={cn("grid h-4 w-4 place-items-center rounded border", ticked.has(i) ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white")}>
              {ticked.has(i) && <Check className="h-3 w-3" />}
            </span>
            {i}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Pick one or more from a fixed list, as chips. */
export function MultiChoice<T extends string>({ legend, options, value, onChange, disabled, error }: {
  legend: string; options: readonly T[]; value: T[]; onChange: (v: T[]) => void; disabled?: boolean; error?: string | null;
}) {
  return (
    <fieldset>
      <legend className={labelCls}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button key={o} type="button" disabled={disabled} aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-medium transition-colors", on ? "border-[#003B49] bg-[#003B49] text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50", disabled && "cursor-not-allowed opacity-60")}>
              {o}
            </button>
          );
        })}
      </div>
      {error && <p className={errCls}>{error}</p>}
    </fieldset>
  );
}

/** The green popup after an action, with what happened and the next step. */
export function SuccessModal({ open, title, children, actions, onClose }: {
  open: boolean; title: string; children?: React.ReactNode; actions?: React.ReactNode; onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={<span className="inline-flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-emerald-600" />{title}</span>}>
      <div className="space-y-4 text-sm text-slate-600">
        {children}
        <div className="flex justify-end gap-2">{actions ?? <Button variant="primary" onClick={onClose}>Okay</Button>}</div>
      </div>
    </Modal>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-100 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </header>
      <div className="space-y-4 p-5">{children}</div>
    </section>
  );
}

export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
