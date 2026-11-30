"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { SidePanel } from "@/components/ui/SidePanel";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Callout } from "@/components/ui/callout";
import { cn } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useAssetTrackingStore, type AssetVehicle } from "@/store/asset-tracking";
import { useVehicleProvisioningStore } from "@/store/vehicle-provisioning";
import { useBikeTenantOptions } from "@/lib/tenants";
import { STORE_CODE_OPTIONS } from "@/components/asset-tracking/filter-defs";
import {
  COMPONENTS, RETIRE_TYPES, RETIRE_WORD, STATUS_TEXT,
  assignBikeCheck, assignCustomerCheck, bringUpCheck, checkComponent, checkName, checkNotes, checkPhone, checkRfidTag, checkVin,
  customersFrom, dispatchCheck, newOtp, normPhone, normVin, onboardCheck, otpMatches, retireCheck, retireConfirmed, returnCheck,
  rfidCheck, tenantCheck, type Check, type ComponentKey, type RetireType, type VehicleEvent, type VehicleStatus,
} from "@/lib/vehicle-provisioning/rules";
import { Blocked, Section, SuccessModal, errCls, hintCls, inputCls, labelCls, useActor } from "@/components/battery-provisioning/shared";

type Module = "bringup" | "tenant" | "customer" | "return";
type TenantSub = "tenant" | "dispatch";
type CustomerSub = "onboard" | "assign" | "rfid";
type ReturnSub = "return" | "retire";

const STORES = STORE_CODE_OPTIONS.filter((s) => s !== "All");

/**
 * Vehicle provisioning, opened from Vehicle Tracking's "Provision vehicle" CTA.
 * Follows the Scanner App SOP: Bring-Up, Tenant & Store, Customer & Assignment
 * (reassigning a returned bike is the same assignment), Return & Retire. The
 * VIN and phone are typed in; the rules say what's allowed before any form opens.
 */
export function VehicleProvisioningPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mod, setMod] = useState<Module>("bringup");
  const [tenantSub, setTenantSub] = useState<TenantSub>("tenant");
  const [customerSub, setCustomerSub] = useState<CustomerSub>("onboard");
  const [returnSub, setReturnSub] = useState<ReturnSub>("return");
  const [vin, setVin] = useState<string | null>(null);

  const go = (m: Module, sub?: string, v?: string | null) => {
    setMod(m);
    if (m === "tenant" && sub) setTenantSub(sub as TenantSub);
    if (m === "customer" && sub) setCustomerSub(sub as CustomerSub);
    if (m === "return" && sub) setReturnSub(sub as ReturnSub);
    setVin(v ?? null);
  };

  return (
    <SidePanel open={open} onClose={onClose} title="Provision vehicle" subtitle="No scanning in the Portal: type the VIN and IDs printed on the bike.">
      <Tabs active={mod} onChange={(k) => go(k as Module)} tabs={[
        { key: "bringup", label: "Bring-Up" },
        { key: "tenant", label: "Tenant & Store" },
        { key: "customer", label: "Customer & Assignment" },
        { key: "return", label: "Return & Retire" },
      ]} />
      {mod === "bringup" && <BringUp key={`b-${vin}`} vin={vin} onVin={setVin} next={(v) => go("tenant", "tenant", v)} />}
      {mod === "tenant" && (
        <>
          <Tabs className="max-w-sm" active={tenantSub} onChange={(k) => { setTenantSub(k as TenantSub); setVin(null); }} tabs={[{ key: "tenant", label: "Tenant Assign" }, { key: "dispatch", label: "Dispatch" }]} />
          {tenantSub === "tenant" ? <TenantAssign key={`t-${vin}`} vin={vin} onVin={setVin} /> : <Dispatch key={`d-${vin}`} vin={vin} onVin={setVin} />}
        </>
      )}
      {mod === "customer" && (
        <>
          <Tabs className="max-w-md" active={customerSub} onChange={(k) => { setCustomerSub(k as CustomerSub); setVin(null); }} tabs={[{ key: "onboard", label: "Customer Onboarding" }, { key: "assign", label: "Bike Assignment" }, { key: "rfid", label: "RFID Assign" }]} />
          {customerSub === "onboard" && <Onboard next={() => { setCustomerSub("assign"); setVin(null); }} />}
          {customerSub === "assign" && <Assign key={`a-${vin}`} vin={vin} onVin={setVin} next={(v) => { setCustomerSub("rfid"); setVin(v); }} />}
          {customerSub === "rfid" && <Rfid key={`r-${vin}`} vin={vin} onVin={setVin} />}
        </>
      )}
      {mod === "return" && (
        <>
          <Tabs className="max-w-sm" active={returnSub} onChange={(k) => { setReturnSub(k as ReturnSub); setVin(null); }} tabs={[{ key: "return", label: "Bike Return" }, { key: "retire", label: "Retire" }]} />
          {returnSub === "return" ? <Return key={`x-${vin}`} vin={vin} onVin={setVin} /> : <Retire key={`y-${vin}`} vin={vin} onVin={setVin} />}
        </>
      )}
    </SidePanel>
  );
}

// ── Shared pieces ────────────────────────────────────────────────────────────

function useVehicles() {
  return useAssetTrackingStore((s) => s.vehicles);
}

/** Saves a log entry for a bike, stamped with the signed-in user. */
function useLog() {
  const actor = useActor();
  const log = useVehicleProvisioningStore((s) => s.log);
  return (vin: string, e: Omit<VehicleEvent, "at" | "who">) => { const a = actor(); log(vin, { ...e, at: a.now, who: a.who }); };
}

function VinField({ id, vin, onVin }: { id: string; vin: string | null; onVin: (v: string | null) => void }) {
  const [value, setValue] = useState(vin ?? "");
  const [error, setError] = useState<string | null>(null);
  const find = () => { const err = checkVin(value); setError(err); if (!err) onVin(normVin(value)); };
  return (
    <div>
      <label htmlFor={id} className={labelCls}>VIN</label>
      <div className="flex gap-2">
        <input id={id} value={value} autoComplete="off" placeholder="17 characters, e.g. ME92ZPSBB1J000760"
          onChange={(e) => { setValue(e.target.value); if (vin) onVin(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); find(); } }}
          className={cn(inputCls, "font-mono", error && "border-red-300")} />
        <Button type="button" variant="teal" onClick={find}><Search className="h-4 w-4" /> Find</Button>
      </div>
      {error ? <p className={errCls}>{error}</p> : <p className={hintCls}>Typed in: the Portal has no scanner.</p>}
    </div>
  );
}

function BikeCard({ vin, bike }: { vin: string; bike: AssetVehicle | undefined }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
      <div className="min-w-0">
        <p className="font-mono text-sm font-semibold text-slate-800">{vin}</p>
        {bike ? (
          <p className="text-xs text-slate-500">
            <span className="font-medium text-slate-700">{STATUS_TEXT[bike.status]}</span>
            {" · "}{bike.tenant || "no tenant"} · {bike.storeCode || "no store"}
            {bike.customerName && <> · {bike.customerName} ({bike.customerPhone})</>}
            {bike.rfidTag && <> · RFID {bike.rfidTag}</>}
          </p>
        ) : <p className="text-xs text-slate-500">Not in the system yet</p>}
      </div>
      {bike && (
        <Link href={`/vehicle-tracking/${encodeURIComponent(vin)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-zeno-teal hover:underline">
          Bike details <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

/** Find a bike, check the rule for this action, then show the form or the reason it's blocked. */
function Gate({ id, vin, onVin, check, children }: {
  id: string; vin: string | null; onVin: (v: string | null) => void;
  check: (bike: AssetVehicle | undefined) => Check<unknown>; children: (bike: AssetVehicle | undefined) => React.ReactNode;
}) {
  const vehicles = useVehicles();
  const bike = vin ? vehicles.find((v) => v.vin === vin) : undefined;
  const c = vin ? check(bike) : null;
  return (
    <>
      <VinField id={id} vin={vin} onVin={onVin} />
      {vin && c && (
        <>
          <BikeCard vin={vin} bike={bike} />
          {c.ok ? children(bike) : <Blocked message={c.message} />}
        </>
      )}
    </>
  );
}

function Notes({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const err = checkNotes(value);
  return (
    <div>
      <label htmlFor={id} className={labelCls}>Notes <span className="font-normal text-slate-400">(optional)</span></label>
      <textarea id={id} rows={2} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
      {err && <p className={errCls}>{err}</p>}
    </div>
  );
}
const noteText = (n: string) => (n.trim() ? ` Notes: ${n.trim()}` : "");

// ── Bring-Up ─────────────────────────────────────────────────────────────────

function BringUp({ vin, onVin, next }: { vin: string | null; onVin: (v: string | null) => void; next: (vin: string) => void }) {
  const vehicles = useVehicles();
  const bringUp = useAssetTrackingStore((s) => s.bringUp);
  const log = useLog();
  const [v, setV] = useState<Record<ComponentKey, string>>({ chassisId: "", imei: "", vcuIccid: "", evccId: "", motorId: "", plate: "" });
  const [store, setStore] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const errors = Object.fromEntries(COMPONENTS.map((c) => [c.key, checkComponent(c.key, v[c.key], vehicles)])) as Record<ComponentKey, string | null>;
  const storeErr = store ? null : "Choose the store.";
  const bad = Object.values(errors).some(Boolean) || !!storeErr || !!checkNotes(notes);

  const save = () => {
    setTried(true);
    if (!vin || bad) return;
    const up = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
    bringUp({ vin, chassisId: up(v.chassisId), imei: up(v.imei), vcuIccid: up(v.vcuIccid), evccId: up(v.evccId), motorId: up(v.motorId), plate: up(v.plate), storeCode: store });
    log(vin, { type: "bring_up", to: "new", text: `Brought up at ${store}. Chassis ${up(v.chassisId)} · IMEI ${up(v.imei)} · ICCID ${up(v.vcuIccid)} · EVCC ${up(v.evccId)} · Motor ${up(v.motorId)} · Plate ${up(v.plate)}.${noteText(notes)}` });
    setDone(vin);
  };

  return (
    <Section title="Bike Bring-Up" hint="First time a bike enters the system: link its five components and its plate.">
      <Gate id="vb-vin" vin={vin} onVin={(x) => { setTried(false); onVin(x); }} check={bringUpCheck}>
        {() => (
          <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {COMPONENTS.map((c) => (
                <div key={c.key}>
                  <label htmlFor={`vb-${c.key}`} className={labelCls}>{c.label}</label>
                  <input id={`vb-${c.key}`} value={v[c.key]} autoComplete="off" onChange={(e) => setV((s) => ({ ...s, [c.key]: e.target.value }))} className={cn(inputCls, "font-mono", tried && errors[c.key] && "border-red-300")} />
                  {tried && errors[c.key] ? <p className={errCls}>{errors[c.key]}</p> : <p className={hintCls}>{c.hint}</p>}
                </div>
              ))}
              <div>
                <label htmlFor="vb-store" className={labelCls}>Store</label>
                <select id="vb-store" value={store} onChange={(e) => setStore(e.target.value)} className={cn(inputCls, tried && storeErr && "border-red-300")}>
                  <option value="">Choose the store</option>
                  {STORES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {tried && storeErr && <p className={errCls}>{storeErr}</p>}
              </div>
            </div>
            <Notes id="vb-notes" value={notes} onChange={setNotes} />
            <div className="flex justify-end"><Button type="submit" variant="primary">Complete Bring-Up</Button></div>
          </form>
        )}
      </Gate>
      <SuccessModal open={!!done} title="Bike brought up — assign a tenant next" onClose={() => { setDone(null); onVin(null); }}
        actions={<><Button variant="ghost" onClick={() => { setDone(null); onVin(null); }}>Later</Button><Button variant="primary" onClick={() => { const x = done!; setDone(null); next(x); }}>Assign tenant</Button></>}>
        <p><span className="font-mono">{done}</span> is in the system as New. It needs a tenant before it can be assigned to a customer.</p>
      </SuccessModal>
    </Section>
  );
}

// ── Tenant & Store ───────────────────────────────────────────────────────────

function TenantAssign({ vin, onVin }: { vin: string | null; onVin: (v: string | null) => void }) {
  const setTenant = useAssetTrackingStore((s) => s.setTenant);
  const tenants = useBikeTenantOptions();
  const log = useLog();
  const [tenant, setT] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <Section title="Tenant Assign" hint="Pre-assign the bike to a fleet partner, a retail partner or Zeno's own tenant.">
      <Gate id="vt-vin" vin={vin} onVin={onVin} check={tenantCheck}>
        {(bike) => (
          <form noValidate onSubmit={(e) => {
            e.preventDefault(); setTried(true);
            if (!tenant || tenant === bike!.tenant || checkNotes(notes)) return;
            setTenant(bike!.vin, tenant);
            log(bike!.vin, { type: "tenant", text: `Tenant ${bike!.tenant || "–"} → ${tenant}.${noteText(notes)}` });
            toast.success("Tenant assigned", `${bike!.vin} → ${tenant}`);
            onVin(null);
          }} className="space-y-4">
            <div>
              <label htmlFor="vt-tenant" className={labelCls}>Tenant</label>
              <select id="vt-tenant" value={tenant} onChange={(e) => setT(e.target.value)} className={cn(inputCls, tried && (!tenant || tenant === bike!.tenant) && "border-red-300")}>
                <option value="">Choose the tenant</option>
                {tenants.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              {tried && !tenant && <p className={errCls}>Choose the tenant.</p>}
              {tried && tenant && tenant === bike!.tenant && <p className={errCls}>The bike is already on this tenant.</p>}
            </div>
            <Notes id="vt-notes" value={notes} onChange={setNotes} />
            <div className="flex justify-end"><Button type="submit" variant="primary">Assign tenant</Button></div>
          </form>
        )}
      </Gate>
    </Section>
  );
}

function Dispatch({ vin, onVin }: { vin: string | null; onVin: (v: string | null) => void }) {
  const setStoreCode = useAssetTrackingStore((s) => s.setStoreCode);
  const log = useLog();
  const [store, setStore] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <Section title="Dispatch" hint="Move the bike to another store.">
      <Gate id="vd-vin" vin={vin} onVin={onVin} check={dispatchCheck}>
        {(bike) => (
          <form noValidate onSubmit={(e) => {
            e.preventDefault(); setTried(true);
            if (!store || store === bike!.storeCode || checkNotes(notes)) return;
            setStoreCode(bike!.vin, store);
            log(bike!.vin, { type: "dispatch", text: `Dispatched ${bike!.storeCode || "–"} → ${store}.${noteText(notes)}` });
            toast.success("Bike dispatched", `${bike!.vin} → ${store}`);
            onVin(null);
          }} className="space-y-4">
            <div>
              <label htmlFor="vd-store" className={labelCls}>To store</label>
              <select id="vd-store" value={store} onChange={(e) => setStore(e.target.value)} className={cn(inputCls, tried && (!store || store === bike!.storeCode) && "border-red-300")}>
                <option value="">Choose the store</option>
                {STORES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              {tried && !store && <p className={errCls}>Choose the store.</p>}
              {tried && store && store === bike!.storeCode && <p className={errCls}>The bike is already at this store.</p>}
            </div>
            <Notes id="vd-notes" value={notes} onChange={setNotes} />
            <div className="flex justify-end"><Button type="submit" variant="primary">Dispatch</Button></div>
          </form>
        )}
      </Gate>
    </Section>
  );
}

// ── Customer & Assignment ────────────────────────────────────────────────────

function useCustomers() {
  const vehicles = useVehicles();
  const onboarded = useVehicleProvisioningStore((s) => s.customers);
  const deactivated = useVehicleProvisioningStore((s) => s.deactivated);
  return useMemo(() => customersFrom(vehicles, onboarded, deactivated), [vehicles, onboarded, deactivated]);
}

function Onboard({ next }: { next: () => void }) {
  const customers = useCustomers();
  const addCustomer = useVehicleProvisioningStore((s) => s.addCustomer);
  const actor = useActor();
  const [phone, setPhone] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [licence, setLicence] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const phoneErr = checkPhone(phone);
  const gate = checked ? onboardCheck(checked, customers) : null;
  const nameErr = checkName(name);
  const licenceErr = licence.trim().length > 30 ? "Keep it to 30 characters." : null;

  return (
    <Section title="Customer Onboarding" hint="Register a customer by phone number. The phone is their unique ID.">
      <div>
        <label htmlFor="vo-phone" className={labelCls}>Phone number</label>
        <div className="flex gap-2">
          <input id="vo-phone" inputMode="tel" value={phone} placeholder="254712345678" onChange={(e) => { setPhone(e.target.value); setChecked(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!phoneErr) setChecked(normPhone(phone)); } }}
            className={cn(inputCls, "font-mono")} />
          <Button type="button" variant="teal" onClick={() => { setTried(false); if (!checkPhone(phone)) setChecked(normPhone(phone)); else setTried(true); }}><Search className="h-4 w-4" /> Check</Button>
        </div>
        {tried && !checked && phoneErr && <p className={errCls}>{phoneErr}</p>}
      </div>
      {checked && gate && (!gate.ok ? <Blocked message={gate.message} /> : (
        <form noValidate onSubmit={(e) => {
          e.preventDefault(); setTried(true);
          if (nameErr || licenceErr) return;
          const a = actor();
          addCustomer({ phone: checked, name: name.trim(), licence: licence.trim(), at: a.now, by: a.who });
          setDone(name.trim());
        }} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="vo-name" className={labelCls}>Customer name</label>
              <input id="vo-name" value={name} onChange={(e) => setName(e.target.value)} className={cn(inputCls, tried && nameErr && "border-red-300")} />
              {tried && nameErr && <p className={errCls}>{nameErr}</p>}
            </div>
            <div>
              <label htmlFor="vo-dl" className={labelCls}>Driving licence <span className="font-normal text-slate-400">(optional)</span></label>
              <input id="vo-dl" value={licence} onChange={(e) => setLicence(e.target.value)} className={cn(inputCls, "font-mono")} />
              {licenceErr && <p className={errCls}>{licenceErr}</p>}
            </div>
          </div>
          <div className="flex justify-end"><Button type="submit" variant="primary">Onboard customer</Button></div>
        </form>
      ))}
      <SuccessModal open={!!done} title="Customer onboarded" onClose={() => { setDone(null); setPhone(""); setChecked(null); setName(""); setLicence(""); }}
        actions={<><Button variant="ghost" onClick={() => { setDone(null); setPhone(""); setChecked(null); setName(""); setLicence(""); }}>Later</Button><Button variant="primary" onClick={() => { setDone(null); next(); }}>Assign a bike</Button></>}>
        <p>{done} ({checked}) can now be assigned a bike.</p>
      </SuccessModal>
    </Section>
  );
}

function Assign({ vin, onVin, next }: { vin: string | null; onVin: (v: string | null) => void; next: (vin: string) => void }) {
  const vehicles = useVehicles();
  const customers = useCustomers();
  const assignCustomer = useAssetTrackingStore((s) => s.assignCustomer);
  const log = useLog();
  const [phone, setPhone] = useState("");
  const [checked, setChecked] = useState<string | null>(null);
  const [otp, setOtp] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [signed, setSigned] = useState(false);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const cust = checked ? assignCustomerCheck(checked, customers, vehicles) : null;

  return (
    <Section title="Bike Assignment" hint="Hand a New or returned (Used) bike to an onboarded customer: VIN + phone + OTP + signed handover.">
      <Gate id="va-vin" vin={vin} onVin={(x) => { setChecked(null); setOtp(null); onVin(x); }} check={assignBikeCheck}>
        {(bike) => (
          <div className="space-y-4">
            <div>
              <label htmlFor="va-phone" className={labelCls}>Customer phone</label>
              <div className="flex gap-2">
                <input id="va-phone" inputMode="tel" value={phone} placeholder="254712345678" onChange={(e) => { setPhone(e.target.value); setChecked(null); setOtp(null); }} className={cn(inputCls, "font-mono")} />
                <Button type="button" variant="teal" onClick={() => { setTried(true); if (!checkPhone(phone)) { setChecked(normPhone(phone)); setTried(false); } }}><Search className="h-4 w-4" /> Check</Button>
              </div>
              {tried && !checked && checkPhone(phone) && <p className={errCls}>{checkPhone(phone)}</p>}
            </div>
            {cust && !cust.ok && <Blocked message={cust.message} />}
            {cust?.ok && (
              <form noValidate onSubmit={(e) => {
                e.preventDefault(); setTried(true);
                if (!otp || !otpMatches(typed, otp) || !signed) return;
                const today = new Date().toUTCString().split(" ").slice(1, 4).join(" ");
                assignCustomer(bike!.vin, cust.value, checked!, today);
                log(bike!.vin, { type: "assign", from: bike!.status as VehicleStatus, to: "active", text: `${bike!.status === "used" ? "Reassigned" : "Assigned"} to ${cust.value} (${checked}). OTP verified, handover signed.` });
                setDone(bike!.vin);
              }} className="space-y-4">
                <p className="text-sm text-slate-700">Customer: <span className="font-semibold">{cust.value}</span></p>
                {!otp ? (
                  <Button type="button" variant="outline" onClick={() => setOtp(newOtp(Date.now()))}>Send OTP to {checked}</Button>
                ) : (
                  <>
                    <Callout variant="info">Prototype: no text is sent. The customer&apos;s code is <span className="font-mono font-semibold">{otp}</span>.</Callout>
                    <div className="max-w-xs">
                      <label htmlFor="va-otp" className={labelCls}>OTP from the customer</label>
                      <input id="va-otp" inputMode="numeric" maxLength={6} value={typed} onChange={(e) => setTyped(e.target.value)} className={cn(inputCls, "font-mono tracking-widest", tried && !otpMatches(typed, otp) && "border-red-300")} />
                      {tried && !otpMatches(typed, otp) && <p className={errCls}>That code doesn&apos;t match.</p>}
                    </div>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} /> Handover signature captured
                    </label>
                    {tried && !signed && <p className={errCls}>The customer has to sign the handover.</p>}
                    <div className="flex justify-end"><Button type="submit" variant="primary">Assign bike</Button></div>
                  </>
                )}
              </form>
            )}
          </div>
        )}
      </Gate>
      <SuccessModal open={!!done} title="Bike assigned — map its RFID next" onClose={() => { setDone(null); onVin(null); }}
        actions={<><Button variant="ghost" onClick={() => { setDone(null); onVin(null); }}>Later</Button><Button variant="primary" onClick={() => { const x = done!; setDone(null); next(x); }}>Assign RFID</Button></>}>
        <p><span className="font-mono">{done}</span> is now Active with its customer.</p>
      </SuccessModal>
    </Section>
  );
}

function Rfid({ vin, onVin }: { vin: string | null; onVin: (v: string | null) => void }) {
  const vehicles = useVehicles();
  const setRfid = useAssetTrackingStore((s) => s.setRfid);
  const log = useLog();
  const [tag, setTag] = useState("");
  const [tried, setTried] = useState(false);
  const err = checkRfidTag(tag, vehicles);
  return (
    <Section title="RFID Assign" hint="Map the customer's RFID tag to the bike. One RFID per bike.">
      <Gate id="vr-vin" vin={vin} onVin={onVin} check={rfidCheck}>
        {(bike) => (
          <form noValidate onSubmit={(e) => {
            e.preventDefault(); setTried(true);
            if (err) return;
            const t = tag.trim().toUpperCase();
            setRfid(bike!.vin, t);
            log(bike!.vin, { type: "rfid", text: `RFID ${t} mapped to the bike.` });
            toast.success("RFID assigned", `${bike!.vin} · ${t}`);
            onVin(null);
          }} className="space-y-4">
            <div className="max-w-sm">
              <label htmlFor="vr-tag" className={labelCls}>RFID tag</label>
              <input id="vr-tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. 04A1B2C3D4" className={cn(inputCls, "font-mono", tried && err && "border-red-300")} />
              {tried && err && <p className={errCls}>{err}</p>}
            </div>
            <div className="flex justify-end"><Button type="submit" variant="primary">Assign RFID</Button></div>
          </form>
        )}
      </Gate>
    </Section>
  );
}

// ── Return & Retire ──────────────────────────────────────────────────────────

function Return({ vin, onVin }: { vin: string | null; onVin: (v: string | null) => void }) {
  const returnBike = useAssetTrackingStore((s) => s.returnBike);
  const log = useLog();
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  return (
    <Section title="Bike Return" hint="De-link the customer. The bike becomes Used and can be assigned to someone else.">
      <Gate id="vx-vin" vin={vin} onVin={onVin} check={returnCheck}>
        {(bike) => (
          <div className="space-y-4">
            <Notes id="vx-notes" value={notes} onChange={setNotes} />
            <div className="flex justify-end"><Button variant="primary" disabled={!!checkNotes(notes)} onClick={() => setConfirming(true)}>Return bike</Button></div>
            <ConfirmModal open={confirming} title="Return this bike?" tone="neutral" confirmLabel="Return bike" onClose={() => setConfirming(false)} onConfirm={() => {
              returnBike(bike!.vin);
              log(bike!.vin, { type: "return", from: "active", to: "used", text: `Returned by ${bike!.customerName} (${bike!.customerPhone}). RFID ${bike!.rfidTag || "–"} cleared.${noteText(notes)}` });
              toast.success("Bike returned", `${bike!.vin} is Used and can be resold.`);
              setConfirming(false);
              onVin(null);
            }}>
              {bike!.customerName} is unlinked from {bike!.vin}{bike!.rfidTag ? ` and RFID ${bike!.rfidTag} is cleared` : ""}. The bike becomes Used.
            </ConfirmModal>
          </div>
        )}
      </Gate>
    </Section>
  );
}

function Retire({ vin, onVin }: { vin: string | null; onVin: (v: string | null) => void }) {
  const retire = useAssetTrackingStore((s) => s.retire);
  const log = useLog();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<RetireType | "">("");
  const [notes, setNotes] = useState("");
  const [typed, setTyped] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <Section title="Retire" hint="End of life. Retired is final: the bike can't be assigned again.">
      <Gate id="vy-vin" vin={vin} onVin={onVin} check={retireCheck}>
        {(bike) => (
          <>
            <div className="flex justify-end"><Button variant="danger" onClick={() => setOpen(true)}>Retire bike</Button></div>
            <Modal open={open} onClose={() => setOpen(false)} title={`Retire ${bike!.vin}`}>
              <form noValidate onSubmit={(e) => {
                e.preventDefault(); setTried(true);
                if (!type || checkNotes(notes) || !retireConfirmed(typed)) return;
                retire(bike!.vin);
                log(bike!.vin, { type: "retire", from: bike!.status as VehicleStatus, to: "retired", text: `Retired · ${type}.${noteText(notes)}` });
                toast.success("Bike retired", `${bike!.vin} is Retired.`);
                setOpen(false);
                onVin(null);
              }} className="space-y-4">
                <fieldset>
                  <legend className={labelCls}>Reason</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {RETIRE_TYPES.map((t) => (
                      <label key={t} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", type === t ? "border-[#003B49] bg-[#003B49]/[0.04]" : "border-slate-200")}>
                        <input type="radio" name="vy-type" checked={type === t} onChange={() => setType(t)} /> {t}
                      </label>
                    ))}
                  </div>
                  {tried && !type && <p className={errCls}>Choose the reason.</p>}
                </fieldset>
                <Notes id="vy-notes" value={notes} onChange={setNotes} />
                <div className="rounded-lg bg-red-50 p-3">
                  <label htmlFor="vy-confirm" className="mb-1 block text-xs font-semibold text-red-800">Are you sure you want to retire this bike? Type {RETIRE_WORD} to confirm.</label>
                  <input id="vy-confirm" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} className={cn(inputCls, "font-mono")} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="danger" disabled={!retireConfirmed(typed)}>Confirm</Button>
                </div>
              </form>
            </Modal>
          </>
        )}
      </Gate>
    </Section>
  );
}

